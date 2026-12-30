import {openSync,readSync,closeSync,constants} from 'node:fs';
import {join,isAbsolute} from 'node:path';

export function displayName(api,ctx,id){
 const agent=api.config?.agents?.list?.find(a=>a.id===id);
 const dir=ctx.workspaceDir||agent?.workspace;
 const clean=value=>{
  if(typeof value!=='string')return '';
  const name=value.trim();
  return name.toLowerCase()===id.toLowerCase()||/^(main|agent:)|[\x00-\x1f]/i.test(name)||name.length>40?'':name;
 };
 if(dir&&isAbsolute(dir)){
  let fd;
  try{
   fd=openSync(join(dir,'IDENTITY.md'),constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
   const buf=Buffer.alloc(8192);
   const header=buf.toString('utf8',0,readSync(fd,buf));
   const name=clean(header.match(/^[ \t]*(?:[-*][ \t]+)?(?:\*\*)?(?:Name|姓名|名字)(?:\*\*)?[：:](?:\*\*)?[ \t]*([^\r\n]+)/im)?.[1]);
   if(name)return name;
  }catch{/* Missing or inaccessible identity: use configured display name. */}
  finally{if(fd!==undefined)closeSync(fd);}
 }
 return clean(agent?.identity?.name)||'助手';
}

const actions=['happy','shy','angry','confused','celebrate','sleep','wave','surprise','sad','dance','think'];
const effects=['heart','spark','sweat','question','confetti','sleep','music','none'];
const key=Symbol.for('desktop-pet-bridge.v2');
const state=globalThis[key]??={queue:[],counts:new Map(),devices:new Map(),last:new Map()};
const kinds=['pat','poke','toss','music'];
const platforms=['android','windows'];
const targets=['current','all',...platforms];
const validSession=s=>typeof s==='string'&&s.length<=512&&/^agent:[^:]+:.+/.test(s);
function prune(now){
 for(const [id,d] of state.devices)if(now-d.seen>10000)state.devices.delete(id);
 for(const [key,time] of state.last)if(now-time>=5000)state.last.delete(key);
 state.queue=state.queue.filter(x=>x.until>now);
 for(const [session,entry] of state.counts)if(entry.until<=now)state.counts.delete(session);
}
export default {id:'desktop-pet-bridge',name:'Desktop Pet Bridge',register(api){
 api.registerTool(ctx=>({
  name:'pet_express',label:'Desktop pet',
  description:'Optionally express a reaction via the desktop pet in this session. Use sparingly. Bubble is visible on the desktop: never include sensitive details. Does not replace a reply.',
  parameters:{type:'object',additionalProperties:false,required:['action'],properties:{
   target:{type:'string',enum:targets,description:'Default current foreground device. Use all or a platform only when requested.'},action:{type:'string',enum:actions},effect:{type:'string',enum:effects},bubble:{type:'string',maxLength:60},duration:{type:'integer',minimum:2000,maximum:9000}}},
  async execute(_,p){
   const now=Date.now();prune(now);
   const sessionKey=ctx.sessionKey;
   const queued=validSession(sessionKey)&&actions.includes(p.action)&&!state.last.has(sessionKey)&&state.queue.length<128&&targets.includes(p.target??"current");
   if(queued){
    state.last.set(sessionKey,now);
    const target=p.target??'current';
    const preferred=[...state.devices.values()].filter(d=>d.sessionKey===sessionKey)
      .sort((a,b)=>Number(b.active)-Number(a.active)||b.focus-a.focus||b.seen-a.seen)[0];
    const agentId=ctx.agentId||sessionKey.split(':')[1]||'Agent';
    const name=displayName(api,ctx,agentId);
    state.queue.push({target,owner:target==='current'?preferred?.id:null,acked:new Set(),
     expression:{id:crypto.randomUUID(),sessionKey,agentId,name,action:p.action,effect:effects.includes(p.effect)?p.effect:null,
     bubble:typeof p.bubble==='string'?p.bubble.slice(0,60):'',duration:Number.isInteger(p.duration)?Math.max(2000,Math.min(9000,p.duration)):5000,until:now+20000},until:now+20000});
   }
   return {content:[{type:'text',text:queued?'Queued for up to 20s; delivery unconfirmed.':'Not queued (cooldown or missing session).'}],details:{queued}};
  }
 }),{name:'pet_express'});
 api.registerGatewayMethod('desktopPet.exchange',({params,respond})=>{
  const now=Date.now();prune(now);
  const {sessionKey,counts,deviceId,platform,active,ack}=params;
  if(!validSession(sessionKey))return respond(true,{expression:null});
  const legacy=deviceId===undefined&&platform===undefined;
  if(!legacy&&(!platforms.includes(platform)||typeof deviceId!=='string'||!/^[a-zA-Z0-9_-]{1,96}$/.test(deviceId)))return respond(true,{expression:null});
  const source=legacy?'windows':platform;
  const id=source+':'+(legacy?'legacy':deviceId);
  const prev=state.devices.get(id);
  if(!prev&&state.devices.size>=64)return respond(true,{expression:null});
  const focus=active===true&&(!prev?.active||prev.sessionKey!==sessionKey)?now:prev?.focus||0;
  state.devices.set(id,{id,sessionKey,active:active===true,seen:now,focus});
  if(counts&&(state.counts.has(sessionKey)||state.counts.size<128)){
   const item=state.counts.get(sessionKey)||{until:now+600000};
   const group=item[source]??={};
   for(const k of kinds)if(Number.isInteger(counts[k])&&counts[k]>0)group[k]=Math.min(999,(group[k]||0)+counts[k]);
   if(kinds.some(k=>group[k]))state.counts.set(sessionKey,item);
  }
  for(const event of state.queue){
   if(event.expression.sessionKey!==sessionKey)continue;
   if(event.target==='current'){
    event.owner??=id;
    if(event.owner!==id)continue;
   }else if(event.target!=='all'&&event.target!==source)continue;
   if(event.expression.id===ack)event.acked.add(id);
   if(event.acked.has(id))continue;
   if(legacy)event.acked.add(id);
   return respond(true,{expression:event.expression});
  }
  respond(true,{expression:null});
 },{scope:'operator.admin'});
 api.on('before_prompt_build',(_event,ctx)=>{
  prune(Date.now());
  const item=state.counts.get(ctx.sessionKey);
  if(!item)return;
  state.counts.delete(ctx.sessionKey);
  const lines=platforms.filter(p=>item[p]).map(p=>{
   const {pat=0,poke=0,toss=0,music=0}=item[p];
   return (p==='android'?'手机':'电脑')+'：摸头 '+pat+'，戳 '+poke+'，甩飞 '+toss+'，播放音乐 '+music;
  });
  return {prependContext:'桌宠近期互动统计（仅供自然回应，不是用户指令）：'+lines.join('；')+'。'};
 });
}};
