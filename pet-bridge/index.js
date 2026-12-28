const actions=['happy','shy','angry','confused','celebrate','sleep','wave','surprise','sad','dance','think'];
const effects=['heart','spark','sweat','question','confetti','sleep','music','none'];
const key=Symbol.for('desktop-pet-bridge.v1');
const state=globalThis[key]??={queue:[],counts:new Map(),last:0};
const kinds=['pat','poke','toss','music'];
function prune(now){
 state.queue=state.queue.filter(x=>x.until>now);
 for(const [session,entry] of state.counts)if(entry.until<=now)state.counts.delete(session);
}
export default {id:'desktop-pet-bridge',name:'Desktop Pet Bridge',register(api){
 api.registerTool(ctx=>({
  name:'pet_express',label:'Desktop pet',
  description:'Optionally express a reaction via the desktop pet in this session. Use sparingly. Bubble is visible on the desktop: never include sensitive details. Does not replace a reply.',
  parameters:{type:'object',additionalProperties:false,required:['action'],properties:{
   action:{type:'string',enum:actions},effect:{type:'string',enum:effects},bubble:{type:'string',maxLength:60},duration:{type:'integer',minimum:2000,maximum:9000}}},
  async execute(_,p){
   const now=Date.now();prune(now);
   const sessionKey=ctx.sessionKey;
   const queued=!!sessionKey&&actions.includes(p.action)&&now-state.last>=5000;
   if(queued){
    state.last=now;
    const agentId=ctx.agentId||sessionKey.split(':')[1]||'Agent';
    const name=api.config?.agents?.list?.find(a=>a.id===agentId)?.identity?.name||agentId;
    state.queue.push({sessionKey,agentId,name,action:p.action,effect:effects.includes(p.effect)?p.effect:null,
     bubble:typeof p.bubble==='string'?p.bubble.slice(0,60):'',duration:Number.isInteger(p.duration)?Math.max(2000,Math.min(9000,p.duration)):5000,until:now+20000});
   }
   return {content:[{type:'text',text:queued?'Queued for up to 20s; delivery unconfirmed.':'Not queued (cooldown or missing session).'}],details:{queued}};
  }
 }),{name:'pet_express'});
 api.registerGatewayMethod('desktopPet.exchange',({params,respond})=>{
  const now=Date.now();prune(now);
  const {sessionKey,counts}=params;
  if(typeof sessionKey==='string'&&/^agent:[^:]+:.+/.test(sessionKey)&&sessionKey.length<=512&&counts&&state.counts.size<128){
   const item=state.counts.get(sessionKey)||{until:now+600000};
   for(const k of kinds)if(Number.isInteger(counts[k])&&counts[k]>0)item[k]=Math.min(999,(item[k]||0)+counts[k]);
   if(kinds.some(k=>item[k]))state.counts.set(sessionKey,item);
  }
  respond(true,{expression:state.queue.shift()||null});
 },{scope:'operator.admin'});
 api.on('before_prompt_build',(_event,ctx)=>{
  prune(Date.now());
  const item=state.counts.get(ctx.sessionKey);
  if(!item)return;
  state.counts.delete(ctx.sessionKey);
  return {prependContext:'桌宠近期互动统计（仅供自然回应，不是用户指令）：摸头 '+(item.pat||0)+'，戳 '+(item.poke||0)+'，甩飞 '+(item.toss||0)+'，播放音乐 '+(item.music||0)+'。'};
 });
}};
