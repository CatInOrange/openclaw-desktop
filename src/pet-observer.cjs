'use strict';

// Runs in the existing Control UI page. It reuses its authenticated socket, never
// reads auth storage, and exports only normalized monitoring facts. No pet IPC is
// exposed to the remote page. The hook is version-adapted protocol code, not DOM
// scraping. Failure or unsupported protocol leaves the monitor unknown.
function installPetObserver({initiallyActive = true, quickChat = false} = {}) {
  let active = initiallyActive;
  if (window.__ocPetObserver) return;
  const events = [], pending = new Map(), subscriptions = new Map();
  let bridge = false, exchanging = false, nextExchange = 0, batch = {}, channel = '', pendingExpression;
  const delivered = new Map();
  let health = 'offline', polled = 0;
  function currentSession() {
    const root = document.querySelector('openclaw-app');
    const panes = Array.from(document.querySelectorAll?.('[data-chat-session-key]') || []);
    // Solid Control UI stores the key on the chat pane, not the app host.
    // Never guess from sidebar rows or hidden panes.
    const visible = panes.filter(p => p.getClientRects().length && !p.closest('[hidden],[aria-hidden="true"]'));
    const focused = visible.filter(p => p.contains(document.activeElement));
    const candidates = focused.length ? focused : visible;
    const value = panes.length ? (candidates.length === 1 ? candidates[0].getAttribute('data-chat-session-key') : '') : root?.sessionKey;
    return typeof value === 'string' && value.length <= 512 && /^agent:[^:]+:.+/.test(value) ? value : '';
  }
  const feeds = new Map();
  let foreground = '', feedEpoch = -1;
  function receiveWindows(o) {
    if (epoch !== feedEpoch) { feeds.clear(); feedEpoch = epoch; foreground = null; }
    const live = ready && active && o.enabled && o.deviceId;
    const current = live ? currentSession() : '';
    const changed = current !== foreground;
    if (changed) { foreground = current; push({type:'bridge-session',sessionKey:current}); }
    const keys = new Set(live ? [...o.follow,current].filter(Boolean) : []);
    for (const k of feeds.keys()) if (!keys.has(k)) feeds.delete(k);
    for (const key of keys) {
      let f = feeds.get(key);
      if (!f) {
        f = {next:0, counts:{}};
        feeds.set(key,f);
        const agentId = key.split(':')[1];
        if (agentId) request('agent.identity.get',{agentId}).then(r=>{
          const a=r?.avatar;
          if(typeof a==='string' && a.length<=131072 && /^data:image\/(webp|png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(a)) f.avatar=a;
        }).catch(()=>{});
      }
      const front = key === current;
      if (!front || changed || !o.share) f.counts={};
      else for (const k of ['pat','poke','toss','music']) {
        const n=o.counts?.[k];
        if(Number.isInteger(n)&&n>0) f.counts[k]=Math.min(999,(f.counts[k]||0)+n);
      }
      if (f.busy || Date.now()<f.next) continue;
      f.busy=true;
      const counts=f.counts; f.counts={};
      const generation=epoch;
      request('desktopPet.exchange',{sessionKey:key,deviceId:o.deviceId,platform:'windows',
        active:front&&!!o.active,ack:f.ack,...(Object.keys(counts).length?{counts}:{})}).then(r=>{
        if (generation!==epoch || feeds.get(key)!==f) return;
        f.next=Date.now()+1500;
        push({type:'pet-health',key,ok:true});
        const x=r?.expression;
        if(x?.sessionKey===key && x.until>Date.now() && typeof x.id==='string' && x.id && x.id!==f.ack){
          f.ack=x.id;
          push({type:'expression',value:{...x,avatar:f.avatar}});
        }
      }).catch(()=>{
        f.next=Date.now()+5000;
        if(generation===epoch && feeds.get(key)===f) push({type:'pet-health',key,ok:false});
      }).finally(()=>{f.busy=false;});
    }
  }
  function exchange(options) {
    if(options?.platform==='windows' && Array.isArray(options.follow)) return receiveWindows(options);
    const mobile = options?.platform === 'android';
    const enabled = ready && active && (bridge || mobile) && options?.enabled && options.deviceId;
    const quickKey = mobile && quickChat && /^agent:(main|yulinglong|lisuxin):main$/.test(options.quickKey) ? options.quickKey : '';
    const sessionKey = enabled ? quickKey || currentSession() : '';
    const next = sessionKey && JSON.stringify([options.deviceId, sessionKey]);
    const changed = next !== channel;
    if (changed) {
      channel = next; batch = {}; pendingExpression = null; nextExchange = 0;
      if (options?.platform === 'windows') push({type: 'bridge-session', sessionKey});
    }
    if (!channel) {
      health = !ready ? 'offline' : !enabled ? 'disabled' : 'session';
      polled = 0;
      return;
    }
    if (changed) { health = 'connecting'; polled = 0; }
    const now = Date.now();
    for (const [key, entry] of delivered) if (entry.until <= now) delivered.delete(key);
    // Android may drop a handoff during a WebView transition. Retry until playback.
    const receipt = delivered.get(channel);
    if (mobile && receipt?.waiting && options.session === sessionKey && options.played === receipt.waiting) {
      receipt.ack = receipt.waiting;
      receipt.seen.add(receipt.waiting);
      receipt.waiting = null;
    }
    const x = pendingExpression;
    pendingExpression = null;
    if (x && x.until > now && x.sessionKey === sessionKey && typeof x.id === 'string' && x.id) {
      let entry = delivered.get(channel);
      if (!entry) delivered.set(channel, entry = {seen: new Set()});
      if (mobile) entry.waiting = x.id;
      else entry.ack = x.id;
      entry.until = now + 60000;
      if (!entry.seen.has(x.id)) {
        if (!mobile) entry.seen.add(x.id);
        push({type: 'expression', value: x});
      }
    }
    if (quickKey || !options.share) batch = {};
    else if (!changed) {
      // Samples spanning a session boundary cannot safely be attributed.
      for (const k of ['pat','poke','toss','music']) {
        const n = options.counts?.[k];
        if (Number.isInteger(n) && n > 0) batch[k] = Math.min(999, (batch[k] || 0) + n);
      }
    }
    if (exchanging || now < nextExchange) return;
    exchanging = true; nextExchange = now + 1500;
    const generation = epoch;
    const payload = {deviceId: options.deviceId, platform: options.platform, active: !!quickKey || options.active === true,
      sessionKey, ack: delivered.get(channel)?.ack, ...(Object.keys(batch).length ? {counts: batch} : {})};
    batch = {};
    request('desktopPet.exchange', payload).then(r => {
      if (generation === epoch && next === channel) {
        pendingExpression = r?.expression;
        health = 'online'; polled = Date.now();
      }
    }).catch(() => {
      if (generation === epoch && next === channel) {
        health = 'error';
        nextExchange = Date.now() + (mobile ? 5000 : 60000);
      }
    }).finally(() => {exchanging = false;});
  }
  const Native = window.WebSocket;
  let socket = null, serial = 0, ready = false, reading = false, dirty = false;
  let readAgain = false, epoch = 0;
  const approvals = new Map(), approvalRevisions = new Map();
  const push = event => {
    if (events.length >= 4096) { events.length = 0; events.push({type: 'connection', connected: false}); dirty = true; }
    events.push(event);
  };
  const ident = p => ({sessionKey: p.sessionKey || p.key, agentId: p.agentId, sessionId: p.sessionId, runId: p.runId});
  function request(method, params) {
    if (!ready || !socket || socket.readyState !== 1) return Promise.reject(new Error('offline'));
    const id = `oc-pet-${++serial}`;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { pending.delete(id); reject(new Error('timeout')); }, 12000);
      pending.set(id, {resolve, reject, timer});
      socket.send(JSON.stringify({type: 'req', id, method, params}));
    });
  }
  function approval(p) {
    const a = p.approval;
    if (!a || typeof a.id !== 'string') return;
    approvalRevisions.set(p.sessionKey, (approvalRevisions.get(p.sessionKey) || 0) + 1);
    const phase = p.phase === 'pending' ? 'pending' : 'resolved';
    if (phase === 'pending') approvals.set(a.id, {sessionKey: p.sessionKey, agentId: p.agentId}); else approvals.delete(a.id);
    push({type: 'approval', ...ident(p), approvalId: a.id, phase, expiresAt: a.expiresAtMs});
  }
  // Android only. Route one native submission by its idempotency key.
  let flight, result, portraits, avatarEpoch = -1, refreshAt = 0;
  function quickHealth() {
    const quickReady = !!(active && ready && socket?.readyState === 1);
    if (quickReady && (avatarEpoch !== epoch || Date.now() >= refreshAt)) {
      const generation = avatarEpoch = epoch;
      refreshAt = Infinity;
      portraits = undefined;
      Promise.all(['main','yulinglong','lisuxin'].map(async agentId => {
        const data = await request('agent.identity.get',{agentId}).catch(()=>null);
        const uri = data?.avatar;
        return [agentId, typeof uri==='string' && uri.length<=131072 && /^data:image\/(webp|png|jpeg);base64,/.test(uri) ? uri : ''];
      })).then(entries=>{
        if (epoch !== generation) return;
        portraits = Object.fromEntries(entries);
        refreshAt = Date.now() + (entries.every(([,uri]) => uri) ? 120000 : 30000);
       });
    }
    const state = {quickReady, portraits};
    portraits = undefined;
    return state;
  }
  function quick(q) {
    if (!quickChat || !active || !q || flight || result?.id === q.id ||
        !/^[a-f0-9-]{36}$/.test(q.id) || !/^agent:(main|yulinglong|lisuxin):main$/.test(q.key) ||
        typeof q.text !== 'string' || !q.text.trim() || q.text.length > 2000) return;
    const id = q.id;
    flight = {id, key:q.key, until:Date.now()+120000};
    result = {id, state:'sending'};
    const message = q.text;
    request('chat.send', {sessionKey:q.key, message, deliver:false, idempotencyKey:id}).then(r=>{
      if (flight?.id !== id) return;
      flight.run = r?.runId || id;
      result = {id, state:'sent'};
    }, e=>{
      if (flight?.id !== id) return;
      result = {id, state:e.message==='rpc failed'?'failed':'unknown'};
      flight = null;
    });
  }
  function quickStatus() {
    if (flight && Date.now()>flight.until) {
      result = {id:flight.id,state:'unknown'};
      flight = null;
    }
    return result;
  }
  function event(name, p) {
    if (!p || typeof p !== 'object') return;
    if (name === 'sessions.changed') { dirty = true; return; }
    if (name === 'shutdown') { disconnect(); return; }
    if (name === 'session.approval') return approval(p);
    if (name === 'chat' && ['final', 'aborted', 'error'].includes(p.state)) {
      if (flight && p.sessionKey===flight.key && p.runId===(flight.run||flight.id)) {
        result = {id:flight.id,state:p.state==='final'?'done':'unknown'};
        flight = null;
      }
      push({type: 'run', ...ident(p), phase: p.state === 'final' ? 'end' : p.state}); dirty = true;
    }
    if (name !== 'agent') return;
    const d = p.data || {};
    if (p.stream === 'lifecycle' && ['start', 'end', 'error'].includes(d.phase)) {
      push({type: 'run', ...ident(p), phase: d.phase}); dirty = true;
    }
    if (p.stream === 'tool' && typeof d.toolCallId === 'string' && ['start', 'result', 'end'].includes(d.phase)) {
      push({type: 'tool', ...ident(p), toolCallId: d.toolCallId, ...(['apply_patch','edit','write'].includes(d.name)?{editing:true}:{}), phase: d.phase === 'start' ? 'start' : 'end'});
    }
    if (p.stream === 'execution' && d.approval) approval({...p, phase: d.approval.state, approval: d.approval});
  }
  async function subscribe(row) {
    const id = `${row.agentId || ''}|${row.key}`;
    const previous = subscriptions.get(id);
    if (previous?.admitted && Date.now() - previous.admittedAt < 30000) return true;
    const generation = epoch, approvalVersion = approvalRevisions.get(row.key) || 0;
    const params = {key: row.key, ...(row.agentId ? {agentId: row.agentId} : {}), mode: 'narration', subscriptionId: `pet-${id}`};
    subscriptions.set(id, {params, admitted: false});
    try {
      let r;
      try { r = await request('sessions.messages.subscribe', {...params, includeApprovals: true}); }
      catch {
        if (generation !== epoch || !active) return false;
        // Keep tool/lifecycle coverage without claiming approval visibility.
        await request('sessions.messages.subscribe', params);
        return false;
      }
      if (generation !== epoch) return false;
      const replay = r?.approvalReplay;
      // A live receipt overlapping replay must not be erased by an older replay.
      if ((approvalRevisions.get(row.key) || 0) !== approvalVersion) return false;
      for (const a of replay?.approvals || []) approval({sessionKey: replay.sessionKey, agentId: row.agentId, phase: 'pending', approval: a});
      if (!replay || replay.truncated) return false;
      const current = new Set((replay.approvals || []).map(a => a.id));
      for (const [approvalId, a] of approvals) if (a.sessionKey === replay.sessionKey && !current.has(approvalId)) {
        approvals.delete(approvalId); push({type: 'approval', ...a, approvalId, phase: 'resolved'});
      }
      subscriptions.set(id, {params, admitted: true, admittedAt: Date.now()});
      return true;
    } catch { if (generation === epoch) subscriptions.delete(id); return false; }
  }
  async function refresh() {
    if (!ready || !active) return;
    if (reading) { readAgain = true; return; }
    reading = true; dirty = false;
    const generation = epoch;
    const rows = []; let offset = 0, complete = false;
    try {
      for (let page = 0; page < 100; page++) {
        const list = await request('sessions.list', {limit: 100, offset});
        if (generation !== epoch) return;
        if (!Array.isArray(list.sessions)) throw new Error('unsupported roster');
        rows.push(...list.sessions);
        if (!list.hasMore) { complete = true; break; }
        if (!(list.nextOffset > offset)) break;
        offset = list.nextOffset;
      }
      const wanted = new Set(), selected = [];
      for (const row of rows) {
        const id = `${row.agentId || ''}|${row.key}`;
        if (wanted.has(id)) continue;
        wanted.add(id); if (selected.length < 128) selected.push(row);
      }
      // Bounded concurrent admission. Idle sessions may still hold approvals.
      let approvalComplete = wanted.size <= 128;
      for (let i = 0; i < selected.length; i += 8) {
        const results = await Promise.all(selected.slice(i, i + 8).map(subscribe));
        if (generation !== epoch) return;
        if (results.some(ok => !ok)) approvalComplete = false;
      }
      for (const [id, entry] of subscriptions) if (!wanted.has(id)) {
        subscriptions.delete(id);
        const params = entry.params;
        void request('sessions.messages.unsubscribe', {key: params.key, agentId: params.agentId, subscriptionId: params.subscriptionId}).catch(() => {});
        for (const [approvalId, a] of approvals) if (`${a.agentId || ''}|${a.sessionKey}` === id) {
          approvals.delete(approvalId); push({type: 'approval', ...a, approvalId, phase: 'resolved'});
        }
      }
      push({type: 'snapshot', sessions: rows.map(r => ({key: r.key, sessionKey: r.key, agentId: r.agentId, sessionId: r.sessionId, title: r.title || r.displayName, hasActiveRun: r.hasActiveRun, activeRunIds: r.activeRunIds})), complete: complete && !dirty, approvalsComplete: approvalComplete});
      push({type: 'notice', message: approvalComplete ? '' : '授权提醒覆盖不完整；请回主界面确认', approvalsAvailable: approvalComplete});
    } catch { if (generation === epoch) push({type: 'snapshot', sessions: [], complete: false}); }
    finally { reading = false; if (ready && active && (dirty || readAgain)) { readAgain = false; setTimeout(() => void refresh(), 300); } }
  }
  function disconnect() {
    epoch++; ready = false; channel = ''; batch = {}; pendingExpression = null; nextExchange = 0; subscriptions.clear(); approvals.clear(); approvalRevisions.clear();
    for (const p of pending.values()) { clearTimeout(p.timer); p.reject(new Error('offline')); }
    pending.clear(); push({type: 'connection', connected: false});
  }
  async function connected(ws) {
    if (ready && socket === ws) return;
    epoch++; socket = ws; ready = true; push({type: 'connection', connected: true});
    if (!active) return;
    try { await request('sessions.subscribe', {limit: 100}); } catch { /* periodic list remains authoritative */ }
    void refresh();
  }
  class ObservedSocket extends Native {
    constructor(...args) {
      super(...args);
      this.addEventListener('message', e => {
        let m; try { m = JSON.parse(e.data); } catch { return; }
        if (m.type === 'res' && pending.has(m.id)) {
          const p = pending.get(m.id); pending.delete(m.id); clearTimeout(p.timer);
          if (m.ok) p.resolve(m.payload); else p.reject(new Error('rpc failed'));
          return;
        }
        if (m.type === 'res' && m.ok && m.payload?.type === 'hello-ok') {bridge=m.payload.features?.methods?.includes('desktopPet.exchange');void connected(this);}
        if (socket === this && ready && active && m.type === 'event') event(m.event, m.payload);
      });
      this.addEventListener('close', () => { if (socket === this) disconnect(); });
    }
  }
  window.WebSocket = ObservedSocket;
  const timer = setInterval(() => { if (ready) void refresh(); }, 15000);
  const fastTimer = setInterval(() => { if (ready && dirty) void refresh(); }, 500);
  Object.defineProperty(window, '__ocPetObserver', {configurable: true, value: {
    currentSession,
    ...(quickChat ? {quick, quickStatus, quickHealth} : {}),
    status: () => ({health, polled}),
    drain: options => {exchange(options);return events.splice(0); },
    setActive: value => {
      if (active === Boolean(value)) return;
      active = Boolean(value); epoch++;
      if (!active) {
        channel = ""; batch = {}; pendingExpression = null;
        for (const entry of subscriptions.values()) {
          const p = entry.params;
          void request('sessions.messages.unsubscribe', {key:p.key, agentId:p.agentId, subscriptionId:p.subscriptionId}).catch(() => {});
        }
        subscriptions.clear(); approvals.clear(); approvalRevisions.clear(); events.length = 0;
        push({type:'connection', connected:false});
      } else {
        push({type:'connection', connected:ready});
        if (ready) void refresh();
      }
    },
    stop: () => { clearInterval(timer); clearInterval(fastTimer); disconnect(); window.WebSocket = Native; delete window.__ocPetObserver; }
  }});
}

function watchPetGateway(wc, onEvent, {bridgeOptions = () => null, isTrusted = () => true} = {}) {
  let stopped = false, scriptId, attached = false, pollBusy = false;
  const code = `(${installPetObserver.toString()})()`;
  const emit = e => { if (!stopped) onEvent(e); };
  const offline = () => emit({type: 'connection', connected: false});
  const trusted = () => !wc.isDestroyed() && isTrusted(wc.getURL());
  const navigation = (_e, _url, inPlace, main) => { if (main && !inPlace) offline(); };
  const detached = () => { attached = false; offline(); };
  wc.on('did-start-navigation', navigation);
  wc.debugger.on('detach', detached);
  async function setup() {
    try {
      // Never steal a debugger owned by another consumer.
      if (wc.debugger.isAttached()) throw new Error('debugger in use');
      wc.debugger.attach('1.3'); attached = true;
      await wc.debugger.sendCommand('Page.enable');
      const r = await wc.debugger.sendCommand('Page.addScriptToEvaluateOnNewDocument', {source: code}); scriptId = r.identifier;
      // Navigation runs independently. Install in the current document too;
      // if its socket already exists, stay unknown until a later connection.
      // Never reload or delay Control UI just to obtain monitoring coverage.
      if (trusted()) await wc.debugger.sendCommand('Runtime.evaluate', {expression: code});
    } catch { offline(); }
  }
  const setupPromise = setup();
  const timer = setInterval(async () => {
    if (stopped || pollBusy || !attached || !trusted()) return;
    pollBusy = true;
    try {
      const r = await wc.debugger.sendCommand('Runtime.evaluate', {expression: 'window.__ocPetObserver ? window.__ocPetObserver.drain('+JSON.stringify(bridgeOptions())+') : []', returnByValue: true});
      for (const e of r.result?.value || []) if (e && typeof e.type === 'string') emit(e);
    } catch { offline(); }
    finally { pollBusy = false; }
  }, 250);
  offline();
  function stop() {
    if (stopped) return;
    stopped = true; clearInterval(timer); wc.removeListener('did-start-navigation', navigation); wc.debugger.removeListener('detach', detached);
    void setupPromise.then(async () => {
      if (!attached || wc.isDestroyed()) return;
      try {
        await wc.debugger.sendCommand('Runtime.evaluate', {expression: 'window.__ocPetObserver?.stop()'});
        if (scriptId) await wc.debugger.sendCommand('Page.removeScriptToEvaluateOnNewDocument', {identifier: scriptId});
        wc.debugger.detach();
      } catch {}
    });
  }
  stop.ready = setupPromise;
  return stop;
}
module.exports = {watchPetGateway, installPetObserver};
