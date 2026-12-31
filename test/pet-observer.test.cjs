'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const {installPetObserver} = require('../src/pet-observer.cjs');
const flush = async () => { for (let i = 0; i < 8; i++) await new Promise(resolve => setImmediate(resolve)); };
function harness(handler, initiallyActive = true, app = null, quickChat = false) {
  const intervals = [], requests = [];
  let clock = Date.now();
  class Socket {
    constructor() { this.readyState = 1; this.listeners = {}; }
    addEventListener(name, cb) { (this.listeners[name] ||= []).push(cb); }
    emit(name, message) { for (const cb of this.listeners[name] || []) cb(name === 'message' ? {data: JSON.stringify(message)} : {}); }
    send(raw) {
      const req = JSON.parse(raw); requests.push(req);
      const value = handler(req);
      if (value !== undefined) queueMicrotask(() => this.emit('message', {type: 'res', id: req.id, ok: !value.error, payload: value, error: value.error}));
    }
  }
  const window = {WebSocket: Socket};
  const context = {window, document: {querySelector: () => app, querySelectorAll: () => app?.panes || []}, Date: {now: () => clock}, setInterval: cb => {intervals.push(cb); return cb;}, clearInterval() {}, setTimeout, clearTimeout};
  vm.runInNewContext(`(${installPetObserver.toString()})({initiallyActive:${initiallyActive},quickChat:${quickChat}})`, context);
  const socket = new window.WebSocket('ws://test');
  socket.emit('message', {type: 'res', id: 'ui-connect', ok: true, payload: {type: 'hello-ok', features: {methods: app ? ['desktopPet.exchange'] : []}}});
  return {window, socket, requests, intervals, advance: ms => {clock += ms; intervals[0]();}, drain: options => JSON.parse(JSON.stringify(window.__ocPetObserver.drain(options))), stop: () => window.__ocPetObserver.stop()};
}

test('authenticated socket reads paginated roster, subscribes idle approvals, and maps structured tool/terminal events', async () => {
  const h = harness(req => {
    if (req.method === 'sessions.subscribe') return {subscribed: true};
    if (req.method === 'sessions.list') return req.params.offset === 0 ? {sessions: [{key: 'agent:a:one', agentId: 'a', hasActiveRun: true, activeRunIds: ['r1']}], hasMore: true, nextOffset: 1} : {sessions: [{key: 'agent:b:idle', agentId: 'b', hasActiveRun: false}], hasMore: false};
    if (req.method === 'sessions.messages.subscribe') return {approvalReplay: {sessionKey: req.params.key, approvals: req.params.agentId === 'b' ? [{id: 'p1', status: 'pending', expiresAtMs: Date.now() + 60000}] : [], truncated: false}};
    return {};
  });
  await flush();
  const initial = h.drain();
  assert.equal(initial.find(e => e.type === 'snapshot').complete, true);
  assert.equal(initial.find(e => e.type === 'snapshot').sessions.length, 2);
  assert.ok(initial.some(e => e.type === 'approval' && e.approvalId === 'p1' && e.phase === 'pending'));
  assert.equal(h.requests.filter(r => r.method === 'sessions.messages.subscribe').length, 2);
  h.socket.emit('message', {type: 'event', event: 'agent', payload: {sessionKey: 'agent:a:one', runId: 'r1', stream: 'tool', data: {phase: 'start', toolCallId: 't1', args: {secret: 'not exported'}}}});
  h.socket.emit('message', {type: 'event', event: 'chat', payload: {sessionKey: 'agent:a:one', runId: 'r1', state: 'final', message: 'not exported'}});
  h.socket.emit('message', {type: 'event', event: 'session.approval', payload: {sessionKey: 'agent:b:idle', phase: 'terminal', approval: {id: 'p1', status: 'approved'}}});
  assert.deepEqual(h.drain().map(e => [e.type, e.phase]), [['tool', 'start'], ['run', 'end'], ['approval', 'resolved']]);
  h.stop();
});

test('permission denied or truncated approval replay preserves activity truth but reports incomplete approval coverage', async () => {
  for (const denied of [true, false]) {
    const h = harness(req => {
      if (req.method === 'sessions.list') return {sessions: [{key: 'agent:a:idle', agentId: 'a', hasActiveRun: false}], hasMore: false};
      if (req.method === 'sessions.messages.subscribe') return denied ? {error: {code: 'FORBIDDEN'}} : {approvalReplay: {sessionKey: req.params.key, approvals: [], truncated: true}};
      return {};
    });
    await flush();
    const events = h.drain();
    assert.equal(events.find(e => e.type === 'snapshot').complete, true);
    assert.equal(events.find(e => e.type === 'snapshot').approvalsComplete, false);
    assert.ok(events.find(e => e.type === 'notice').message);
    h.stop();
  }
});

test('disconnect invalidates an in-flight roster response', async () => {
  let withheld;
  const h = harness(req => {
    if (req.method === 'sessions.list') { withheld = req; return undefined; }
    return {};
  });
  await flush();
  h.drain();
  h.socket.emit('close');
  h.socket.emit('message', {type: 'res', id: withheld.id, ok: true, payload: {sessions: [], hasMore: false}});
  await flush();
  const events = h.drain();
  assert.ok(events.some(e => e.type === 'connection' && e.connected === false));
  assert.ok(!events.some(e => e.type === 'snapshot' && e.complete));
  h.stop();
});


test('periodic authoritative approval replay clears missed terminal notifications', async () => {
  let pending = true;
  const h = harness(req => {
    if (req.method === 'sessions.list') return {sessions: [{key: 'agent:a:idle', agentId: 'a', hasActiveRun: false}], hasMore: false};
    if (req.method === 'sessions.messages.subscribe') return {approvalReplay: {sessionKey: req.params.key, approvals: pending ? [{id: 'p1'}] : [], truncated: false}};
    return {};
  });
  await flush();
  assert.ok(h.drain().some(e => e.type === 'approval' && e.phase === 'pending'));
  pending = false;
  h.advance(31000);
  await flush();
  assert.ok(h.drain().some(e => e.type === 'approval' && e.approvalId === 'p1' && e.phase === 'resolved'));
  h.stop();
});

test('live approval arriving during stale replay is not cleared', async () => {
  let replayRequest;
  const h = harness(req => {
    if (req.method === 'sessions.list') return {sessions: [{key: 'agent:a:idle', agentId: 'a', hasActiveRun: false}], hasMore: false};
    if (req.method === 'sessions.messages.subscribe') { replayRequest = req; return undefined; }
    return {};
  });
  await flush();
  h.drain();
  h.socket.emit('message', {type: 'event', event: 'session.approval', payload: {sessionKey: 'agent:a:idle', phase: 'pending', approval: {id: 'live'}}});
  h.socket.emit('message', {type: 'res', id: replayRequest.id, ok: true, payload: {approvalReplay: {sessionKey: 'agent:a:idle', approvals: [], truncated: false}}});
  await flush();
  const events = h.drain();
  assert.ok(events.some(e => e.type === 'approval' && e.approvalId === 'live' && e.phase === 'pending'));
  assert.ok(!events.some(e => e.type === 'approval' && e.approvalId === 'live' && e.phase === 'resolved'));
  assert.equal(events.find(e => e.type === 'snapshot').approvalsComplete, false);
  h.stop();
});


test('mobile default-off performs no roster RPC; enabling reuses socket and suspension retires subscriptions', async () => {
 const h=harness(req => {
   if(req.method==='sessions.list')return {sessions:[{key:'agent:a:main',agentId:'a',hasActiveRun:false}],hasMore:false};
   if(req.method==='sessions.messages.subscribe')return {approvalReplay:{sessionKey:req.params.key,approvals:[],truncated:false}};
   return {};
 },false);
 await flush();h.advance(16000);await flush();assert.equal(h.requests.length,0);
 h.window.__ocPetObserver.setActive(true);await flush();
 assert.ok(h.drain().some(e=>e.type==='snapshot'&&e.complete));
 h.window.__ocPetObserver.setActive(false);await flush();
 assert.ok(h.requests.some(r=>r.method==='sessions.messages.unsubscribe'));
 const count=h.requests.length;h.advance(16000);await flush();assert.equal(h.requests.length,count);
 h.window.__ocPetObserver.setActive(true);await flush();assert.ok(h.drain().some(e=>e.type==='snapshot'&&e.complete));h.stop();
});

test('shared bridge sends foreground and opt-in counts, ACKs once drained, never replays or crosses sessions', async () => {
  for (const platform of ['android','windows']) {
    const app = {sessionKey:'agent:a:main'};
    const options = {deviceId:'9180cdd0-7664-448b-a0c5-a017db10f1d8', platform, active:true, enabled:true};
    const requests = [];
    let expression = {sessionKey:app.sessionKey,id:'first',until:Date.now()+20000};
    const h = harness(req => {
      if (req.method !== 'desktopPet.exchange') return {sessions:[]};
      requests.push(req.params);
      return {expression};
    }, true, app);
    await flush();
    h.drain(options); await flush();
    assert.deepEqual(requests[0], {sessionKey:app.sessionKey,deviceId:options.deviceId,platform,active:true});
    const expressions = () => h.drain(options).filter(e=>e.type==='expression');
    assert.equal(expressions()[0].value.id,'first');
    if (platform === 'android') {
      h.advance(1600); h.drain(options); await flush();
      assert.equal(requests.pop().ack, undefined);
      assert.equal(expressions()[0].value.id,'first');
      Object.assign(options, {session:app.sessionKey,played:'first'});
    }
    h.advance(1600);h.drain({...options,share:true,counts:{pat:2,poke:-1}});await flush();
    assert.equal(requests[1].ack,'first');assert.deepEqual(requests[1].counts,{pat:2});
    assert.equal(expressions().length,0);
    expression={...expression,id:'late'};
    h.advance(1600);h.drain({...options,counts:{pat:2}});await flush();
    assert.equal(requests[2].counts, undefined);
    app.sessionKey='agent:b:main';
    assert.equal(expressions().length,0);await flush();
    assert.equal(requests[3].ack,undefined);
    assert.equal(requests[3].sessionKey,app.sessionKey);
    assert.equal(expressions().length,0);
    expression={...expression,id:'expired',sessionKey:app.sessionKey,until:1};
    h.advance(1600);h.drain(options);await flush();
    assert.equal(expressions().length,0);
    h.stop();
  }
});

test('Solid UI: poll only a visible unambiguous chat pane and follow session switches', async () => {
  const pane = key => ({getClientRects:()=>[1], closest:()=>null, contains:()=>false, getAttribute:()=>key});
  const app = {panes:[pane('agent:a:main')]};
  const h = harness(() => ({sessions:[]}), true, app);
  await flush();
  const poll = () => h.drain({enabled:true, platform:'android',deviceId:'test'});
  const calls = () => h.requests.filter(r=>r.method==='desktopPet.exchange');
  poll(); await flush();
  assert.equal(calls()[0].params.sessionKey,'agent:a:main');
  app.panes.push(pane('agent:b:main'));
  h.advance(2000); poll(); await flush();
  assert.equal(calls().length,1);
  app.panes[0].getClientRects=()=>[];
  poll(); await flush();
  assert.equal(calls()[1].params.sessionKey,'agent:b:main');
  h.stop();
});

test('Android quick chat matches run and session and never previews unmarked text', async () => {
  const h = harness(req => req.method==='chat.send'?{runId:req.params.idempotencyKey}:{sessions:[]}, true, null, true);
  await flush();
  const api=h.window.__ocPetObserver;
  const q={id:'a'.repeat(36),key:'agent:main:main',text:'你好'};
  api.quick(q); api.quick(q);
  await flush();
  assert.equal(h.requests.filter(r=>r.method==='chat.send').length,1);
  const final=(key,id,content)=>h.socket.emit('message',{type:'event',event:'chat',payload:{state:'final',runId:id,sessionKey:key,message:{content}}});
  final('agent:lisuxin:main',q.id,'桌宠：错了');
  final(q.key,'wrong','桌宠：错了');
  assert.equal(api.quickStatus().state,'sent');
  final(q.key,q.id,[{type:'text',text:'正文\n桌宠：晚上好'}]);
  assert.equal(api.quickStatus().state,'done');
  assert.equal(api.quickStatus().line,undefined);
  assert.equal(h.requests.find(r=>r.method==='chat.send').params.message,q.text);
  q.id='b'.repeat(36); api.quick(q); await flush();
  final(q.key,q.id,'正文');
  assert.equal(api.quickStatus().line,undefined);
  h.stop();
});

test('Android retrieves bounded inline avatars with bounded retry and gates handoff', async () => {
  const h = harness(req => req.method==='agent.identity.get' ? {avatar:req.params.agentId==='main'?'data:image/webp;base64,AAAA':'https://example.org/img'}:{sessions:[]}, true, null, true);
  const api=h.window.__ocPetObserver;
  assert.equal(api.quickHealth().quickReady,true);
  await flush();
  const data=api.quickHealth().portraits;
  assert.equal(data.main,'data:image/webp;base64,AAAA');
  assert.equal(data.lisuxin,'');
  h.advance(30001); api.quickHealth(); await flush();
  assert.equal(api.quickHealth().portraits.main,data.main);
  assert.equal(h.requests.filter(r=>r.method==='agent.identity.get').length,6);
  h.socket.emit('close');
  assert.equal(api.quickHealth().quickReady,false);
  h.stop();
});

test('quick chat borrows only the selected main session and does not forward interaction counts', async () => {
  const key = 'agent:main:main', original = 'agent:yulinglong:main';
  const h = harness(r => r.method === 'desktopPet.exchange' ?
    {expression:{id:'wave',sessionKey:key,until:Date.now()+20000}} : {sessions:[]}, true,{sessionKey:original},true);
  await flush();
  const o={platform:'android',enabled:true,deviceId:'phone',quickKey:key,share:true,counts:{pat:3}};
  h.drain(o); await flush();
  const polls=()=>h.requests.filter(r=>r.method==='desktopPet.exchange').map(r=>r.params);
  assert.equal(polls()[0].sessionKey,key);
  assert.equal(polls()[0].counts,undefined);
  assert.ok(h.drain(o).some(e=>e.type==='expression'));
  h.drain({...o,quickKey:null});
  assert.equal(polls().at(-1).sessionKey,original);
  h.stop();
});

test('Windows receives parallel main feeds once, without sending chats or sharing background interactions',async()=>{
 const current='agent:yulinglong:main', other='agent:main:main';
 const h=harness(({method,params})=>method==='desktopPet.exchange'?
 {expression:{id:params.sessionKey,sessionKey:params.sessionKey,until:Date.now()+20000}}:
 method==='agent.identity.get'?{avatar:'data:image/png;base64,AAAA'}:{sessions:[]},true,{sessionKey:current});
 try{
  const o={platform:'windows',enabled:true,active:true,deviceId:'pc',follow:[current,other],share:true,counts:{pat:1}};
  await flush();h.drain(o);await flush();
  const rows=h.drain(o).filter(x=>x.type==='expression');
  assert.deepEqual(rows.map(x=>x.value.id).sort(),[current,other].sort());
  assert.ok(rows.every(x=>x.value.avatar));
  h.advance(2000);h.drain(o);await flush();
  assert.equal(h.drain(o).filter(x=>x.type==='expression').length,0);
  const requests=h.requests.filter(r=>r.method==='desktopPet.exchange');
  assert.equal(requests.length,4);
  assert.ok(requests.slice(2).every(r=>r.params.ack===r.params.sessionKey));
  assert.ok(requests.filter(r=>r.params.sessionKey===other).every(r=>!r.params.active&&!r.params.counts));
  assert.ok(!h.requests.some(r=>r.method==='chat.send'));
 } finally{h.stop();}
});
