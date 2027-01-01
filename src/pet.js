'use strict';
(() => {
const video=document.querySelector('video'),card=document.querySelector('#card');
const canvas=document.querySelector('canvas'),ctx=canvas.getContext('2d',{willReadFrequently:true});
let action='',drag=null,opened=false,confirmedIdle=false,lastState=null,playError='',interacting=false,walk=null,walkFrame=null,walkEpoch=0,walkPending=false;
const routine=createRoutine(petCatalog,window.localStorage);
const {id}=routine;
let autonomous=false;
const alternate={working:id(112),thinking:id(80)};
const buffer=document.createElement?.('video');
function discover(){
 try{localStorage.setItem('pet.seen.'+action,'1');}catch{}
}
const clickPool=['click-happy','click-shy','click-tickle','click-wave'];
video.muted=true;video.playsInline=true;
function failed(){
 stopWalk();
 playError='动画播放失败：'+action;
 document.querySelector('#connection').textContent=playError;
 if(action!=='idle'){interacting=false;play('idle');}
}
function play(name,free=false){
 if(paused)return;
 autonomous=free;action=name;
 video.src='../assets/pet/'+name+'.webm';
 video.loop=false;
 video.play().catch(err=>{if(action===name&&err.name!=='AbortError')failed();});
 const follow=routine.chain.get(name);
 if(buffer&&follow){buffer.preload='auto';buffer.src='../assets/pet/'+follow+'.webm';}
}
function stopWalk(){const hadWalk=walk||walkPending;walkEpoch++;walkPending=false;if(walkFrame!==null)cancelAnimationFrame(walkFrame);walkFrame=null;if(hadWalk)window.pet.command('walk-stop');walk=null;}
function restore(){interacting=false;stopWalk();action='';if(lastState)render(lastState);}
function driveWalk(){
 if(!walk||!confirmedIdle||opened||drag||lastState?.roaming===false||lastState?.settingsOpen||lastState?.enabled===false)return;
 const duration=Number.isFinite(video.duration)&&video.duration>0?video.duration:10.09;
 const span=Math.max(.1,duration-walk.leadSec-walk.tailSec);
 const progress=Math.max(0,Math.min(1,((video.currentTime||0)-walk.leadSec)/span));
 const pixel=Math.round(walk.startX+(walk.targetX-walk.startX)*progress);
 if(walk.pixel!==pixel){walk.pixel=pixel;window.pet.command('walk-step',{id:walk.id,progress});}
 if(progress<1)walkFrame=requestAnimationFrame(driveWalk);else walkFrame=null;
}
video.onended=async()=>{
 if(drag?.moved||flight!==null){video.play().catch(()=>{});return;}
 if(interacting){restore();return;}
 if(walk)window.pet.command('walk-step',{id:walk.id,progress:1});
 stopWalk();
 if(!confirmedIdle){
  const base=lastState?.action;
  if(lastState?.editing)video.play().catch(()=>{});else if(alternate[base])play(action===base?alternate[base]:base);
  else video.play().catch(()=>{});
  return;
 }
 if(lastState.enabled===false||opened||drag||lastState.settingsOpen){play('idle');return;}
 const choice=routine.next(action,new Date(),lastState.musicPlaying);
 if(choice==='idle-walk'&&lastState.roaming!==false){
  const generation=walkEpoch;walkPending=true;
  const plan=await window.pet.command('walk-plan',{direction:Math.random()<.5?-1:1}).catch(()=>null);
  if(generation!==walkEpoch)return;walkPending=false;
  if(plan){walk={...plan,size:lastState.size||462};video.style.scale=plan.direction===1?'-1 1':'1 1';play('idle-walk',true);return;}
 }
 play(choice==='idle-walk'?'idle-cube':choice,true);
 if(routine.music.includes(choice)&&lastState.musicPlaying)showSpark('♫');
};
video.onloadedmetadata=()=>{if(walk&&walkFrame===null)walkFrame=requestAnimationFrame(driveWalk);};
video.onplaying=()=>{discover();video.onloadedmetadata();};
video.onerror=failed;
const statuses={waiting:'等待批准',working:'执行工具',thinking:'正在响应',result:'整理结果',idle:'空闲'};
function expand(value){opened=value;card.hidden=!value;window.pet.command('expand',value);}
document.querySelector('#dismiss').onclick=()=>expand(false);
for(const name of ['smaller','bigger','hide'])document.getElementById(name).onclick=()=>window.pet.command(name);
document.querySelector('#top').onchange=e=>window.pet.command('top',e.target.checked);
var paused=false;
function render(s){
 if(s.paused){if(paused)return;paused=true;dismissExpression();video.pause();return;}
 if(paused){paused=false;video.play().catch(()=>{});}

 if(s.quiet)document.querySelector('#song').hidden=true;
 const previous=lastState;
 if(flight!==null&&(s.enabled===false||s.roaming===false||s.settingsOpen||s.expanded))cancelFlight();
 if(lastState&&s.heartSerial>lastState.heartSerial&&s.enabled!==false&&!s.expanded)showSpark('♥');
 lastState=s;confirmedIdle=s.action==='idle'&&s.connected&&s.complete;
 if((s.allowExpression===false||previous?.bridgeSession!==s.bridgeSession)&&expressionClip)dismissExpression();
 document.documentElement.style.setProperty('--pet-size',(s.size||462)+'px');
 document.querySelector('#top').checked=s.top!==false;
 if(typeof s.expanded==='boolean'){opened=s.expanded;card.hidden=!opened;}
 if(confirmedIdle&&!interacting&&!opened&&!expressionClip&&!walk&&previous&&s.greeting>previous.greeting)react(id(82),'✦');
 const next=s.away&&confirmedIdle?id(91):s.editing&&s.action==='working'?id(13):['idle','thinking','working','result','waiting','success','error'].includes(s.action)?s.action:'idle';
 if((walk||walkPending)&&(!confirmedIdle||s.roaming===false||s.enabled===false||s.settingsOpen||opened||(walk&&walk.size!==(s.size||462)))){stopWalk();action='';}
 if(!interacting&&next!==action&&alternate[next]!==action&&!(confirmedIdle&&autonomous)){
  if(autonomous&&[id(90),id(91),id(18)].includes(action)&&alternate[next])showSpark('!');
  play(next);
 }
 video.loop=false;
 if(!interacting&&s.waitingCount&&!previous?.waitingCount)showSpark('?');
 if(!interacting&&s.activeAgents>1&&!(previous?.activeAgents>1))showSpark('!!');
 if(!interacting&&s.action==='success'&&previous?.action!=='success')showSpark('✦');
 const statusText=!s.connected?'连接中断':!s.complete?'状态待确认':s.waitingCount?`${s.waitingCount} 项待处理`:s.activeAgents?`${s.activeAgents} 个 Agent 工作中`:s.errorCount?`${s.errorCount} 项异常`:'空闲';
 document.querySelector('#connection').textContent=statusText+(s.bridgeInfo?' · '+s.bridgeInfo:'')+(s.notice?' · '+s.notice:'')+(playError?' · '+playError:'');
 const list=document.querySelector('#sessions');list.replaceChildren();
 for(const row of (s.sessions||[]).filter(row=>row.active||row.waiting||row.error).slice(0,60)){const b=document.createElement('button');b.className='row';b.textContent=(row.waiting?'待批准':row.error&&!row.active?'运行异常':statuses[row.action]||'状态未知')+' · '+(row.agentId||'Agent')+' · '+(row.title||row.sessionKey||row.key||'会话');b.onclick=()=>window.pet.command('open',row.sessionKey||row.key);list.append(b);}
}
const pet=document.querySelector('#pet');
let nearLedge=false,songTimer,pats=0,hoverTimer,hoverAt=-Infinity,previousPointer;
let strokes=null, lastPat=-Infinity, taps=[], flight=null;
const bubble=document.querySelector('#bubble');
let expiry,expressionClip;
function dismissExpression(){
 bubble.hidden=true;
 if(expressionClip&&action===expressionClip&&!drag&&flight===null){expressionClip=null;restore();}
 expressionClip=null;
}
window.pet.onExpression?.(x=>{
 const clips={happy:84,shy:83,angry:81,confused:2,celebrate:59,sleep:91,wave:82,surprise:104,sad:55,dance:26,think:80};
 if(!lastState?.allowExpression||!Object.hasOwn(clips,x.action)||opened||drag||flight!==null)return;
 clearTimeout(expiry);dismissExpression();
 const effects={heart:'♥',spark:'✦',sweat:'◢',question:'?',confetti:'✧',sleep:'Zz',music:'♫',none:''};
 const fx=Object.hasOwn(effects,x.effect)?x.effect:({happy:'heart',shy:'heart',celebrate:'confetti',sleep:'sleep',dance:'music',confused:'question',sad:'sweat'}[x.action]||'spark');
 expressionClip=id(clips[x.action]);react(expressionClip,effects[fx]);
 document.querySelector('#spark').setAttribute('data-fx',fx);
 if(typeof x.bubble==='string'&&x.bubble){
  const badge=document.querySelector('#bubble i');badge.hidden=false;badge.textContent=Array.from(String(x.name||x.agentId||'A'))[0];
  if(typeof x.avatar==='string'&&x.avatar.length<=131072&&/^data:image\/(webp|png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(x.avatar)){
   const img=document.createElement('img');img.src=x.avatar;img.alt='';badge.replaceChildren(img);
  }
  document.querySelector('#bubble strong').textContent=String(x.name||x.agentId||'Agent').slice(0,20);
  document.querySelector('#bubble span').textContent=x.bubble.slice(0,60);
  bubble.hidden=false;
  bubble.onclick=()=>{dismissExpression();window.pet.command('open',x.sessionKey);};
 }
 expiry=setTimeout(dismissExpression,Math.min(9000,Math.max(2000,Number(x.duration)||5000)));
});
window.pet.onMotion?.((name,v)=>{
 if(name==='ledge'){
  if(!drag?.moved)return;
  nearLedge=v!==false;
  pet.classList.toggle('near-ledge',nearLedge);
  if(nearLedge)pet.style.setProperty('--ledge',v+'px');
  return;
 }
 if(name==='reset'){if(action===id(60))restore();return;}
 if(name==='break'){if(action===id(60))restore();showSpark('Ⅱ');return;}
 if(name==='resume'){showSpark('▶');return;}
 if(paused||opened||drag||expressionClip)return;
 if(name==='song'&&confirmedIdle){
  const label=document.querySelector('#song');
  label.textContent='♫ '+v;label.hidden=false;
  clearTimeout(songTimer);songTimer=setTimeout(()=>{label.hidden=true;},3200);
 }else if(name==='beat'){
  if(confirmedIdle&&!interacting&&!walk&&!lastState.away){
   pet.animate([{translate:'0 0'},{translate:'0 -'+(1+v*2)+'%',offset:.32},{translate:'0 0'}],{duration:240,easing:'ease-out'});
  }
 }else if(name==='chase')react(id(60),'!');
 else if(name==='catch')react('click-happy','♥');
 else if(name==='miss')react(id(55),'…');
 else if(name==='land'||name==='perch'){
  video.classList.remove('squash');void video.offsetWidth;video.classList.add('squash');
  if(name==='land')showSpark('!');
 }
});
window.pet.onState(render);
function react(clip,symbol){
 stopWalk();interacting=true;playError='';play(clip);
 video.classList.remove('squash');void video.offsetWidth;video.classList.add('squash');
 if(symbol)showSpark(symbol);
}
function showSpark(symbol){
  const spark=document.querySelector('#spark');
  spark.removeAttribute?.("data-fx");spark.textContent=symbol;
  spark.classList.remove('rise');void spark.offsetWidth;spark.classList.add('rise');
}
function stroke(e){
 const r=video.getBoundingClientRect(),x=e.clientX,t=e.timeStamp;
 if(opened||flight!==null||e.buttons||e.clientY>r.top+r.height*.46||t-lastPat<2000){strokes=null;return;}
 if(!strokes||t-strokes.start>1200){strokes={start:t,x,dir:0,count:0};return;}
 if(Math.abs(x-strokes.x)<Math.max(8,r.height*.08))return;
 const dir=Math.sign(x-strokes.x);
 if(dir!==strokes.dir)strokes.count++;
 strokes.dir=dir;strokes.x=x;
 if(strokes.count>=3){window.pet.command("interaction","pat");pats=t-lastPat<8500?pats+1:1;lastPat=t;strokes=null;taps=[];react(pats>=3?'click-shy':'click-happy','♥');}
}
function cancelFlight(){
 if(flight!==null){pet.style.setProperty("--lift","0");cancelAnimationFrame(flight);flight=null;restore();}
}
function toss(d,t){
 const first=d.samples[0],dt=Math.max(16,t-first.t);
 const vx=(d.x-first.x)/dt,vy=(d.y-first.y)/dt;
 if(opened||lastState?.settingsOpen||lastState?.enabled===false||lastState?.roaming===false||t-d.t>65||Math.hypot(vx,vy)<1.1){restore();window.pet.command("dock");return;}
 window.pet.command('cancel-dock');
 window.pet.command("interaction","toss");const distance=Math.max(-540,Math.min(540,vx*250));
 // Work in display-relative DIPs, including monitors with negative origins.
 const area=window.screen;
 const left=area?area.availLeft-window.screenX:-Infinity;
 const right=area?left+area.availWidth-window.outerWidth:Infinity;
 const up=area?Math.max(0,window.screenY-area.availTop):Infinity;
 const floor=Number.isFinite(area?.availHeight)&&window.outerHeight?
  Math.max(0,area.availTop+area.availHeight-window.screenY-Math.round(window.outerHeight*330/360)):0;
 const height=Math.min(up,250,65+Math.max(0,-vy)*85);
 const wall=distance<0?Math.min(0,left):Math.max(0,right);
 let x=0,y=0,start;
 function step(now){
  start??=now;
  const p=Math.min(1,(now-start)/(540+Math.sqrt(floor)*13));
  pet.style.setProperty("--lift",String(Math.sin(p*Math.PI)));
  const travel=distance*p*(2-p);
  const bounced=Math.abs(travel)>Math.abs(wall);
  const nx=Math.round(Math.max(left,Math.min(right,bounced?wall-(travel-wall)*.42:travel)));
  // Accelerate down to the work area floor, then dissipate the rebound.
  const phase=p<.75?p/.75:(p-.75)/.25;
  const ny=Math.round(p<.75?floor*phase*phase-4*height*phase*(1-phase)
    :floor-4*phase*(1-phase)*Math.min(48,height*.115+floor*.06));
  if(nx!==x||ny!==y)window.pet.command('move',{x:nx-x,y:ny-y});
  x=nx;y=ny;
  if(p<1)flight=requestAnimationFrame(step);
  else {flight=null;react(bounced?id(96):id(24),'✦');}
 }
 flight=requestAnimationFrame(step);
}
pet.onpointerdown=e=>{
 if(e.button!==0||drag)return;
 cancelFlight();strokes=null;
 if(walk||walkPending)restore();
 const sample={x:e.screenX,y:e.screenY,t:e.timeStamp};
 nearLedge=false;drag={...sample,samples:[sample],moved:false};
 e.currentTarget.setPointerCapture(e.pointerId);
};
pet.onpointermove=e=>{
 if(!drag)return;
 const x=e.screenX,y=e.screenY,t=e.timeStamp;
 if(!drag.moved){
  if(Math.hypot(x-drag.x,y-drag.y)<5)return;
  taps=[];drag.moved=true;react(id(106),'!');
  pet.classList.add('lifted');
 }
 window.pet.command('move',{x:x-drag.x,y:y-drag.y,held:true});
 window.pet.command('probe');
 Object.assign(drag,{x,y,t});
 drag.samples.push({x,y,t});
 while(drag.samples.length>1&&t-drag.samples[0].t>100)drag.samples.shift();
};
pet.onpointerup=e=>{
 if(!drag)return;
 const d=drag;drag=null;pet.classList.remove('lifted','near-ledge');
 if(pet.hasPointerCapture(e.pointerId))pet.releasePointerCapture(e.pointerId);
 if(d.moved){if(nearLedge){restore();window.pet.command('dock');}else toss(d,e.timeStamp);return;}
 window.pet.command("interaction","poke");taps=taps.filter(t=>e.timeStamp-t<1500);taps.push(e.timeStamp);
 if(taps.length===2)react('click-tickle','?');
 else if(taps.length>=7)react(id(89),'!!');
 else if(taps.length>=4)react('click-angry','!!');
 else if(action===id(91)||action===id(18))react(id(64),'!');
 else react(clickPool[Math.floor(Math.random()*clickPool.length)]);
};
pet.onpointercancel=pet.onlostpointercapture=()=>{
 if(!drag)return;
 const held=drag.moved;drag=null;pet.classList.remove('lifted','near-ledge');if(held){window.pet.command('cancel-dock');restore();}
};
// Sample the actual video alpha: empty pixels pass clicks to windows underneath.
document.addEventListener('pointermove',e=>{
 let hit=(!bubble.hidden&&bubble.contains(e.target))||opened||!!drag;
 if(!hit&&video.readyState>=2){try{const r=video.getBoundingClientRect(),w=Math.ceil(r.width),h=Math.ceil(r.height);if(canvas.width!==w)canvas.width=w;if(canvas.height!==h)canvas.height=h;ctx.clearRect(0,0,w,h);const scale=Math.min(w/video.videoWidth,h/video.videoHeight),vw=video.videoWidth*scale,vh=video.videoHeight*scale;ctx.drawImage(video,(w-vw)/2,(h-vh)/2,vw,vh);const x=Math.floor(e.clientX-r.left),y=Math.floor(e.clientY-r.top);hit=x>=0&&x<w&&y>=0&&y<h&&ctx.getImageData(video.style.scale==='-1 1'?w-1-x:x,y,1,1).data[3]>24;}catch{hit=true;}}
 clearTimeout(hoverTimer);
 const canSense=()=>confirmedIdle&&!opened&&!drag&&!interacting&&!expressionClip&&!paused&&!walk&&lastState?.enabled!==false;
 if(hit&&!drag){
  stroke(e);
  if(canSense()&&e.timeStamp-hoverAt>18000&&!e.buttons){
   const prior=previousPointer;
   if(lastState?.startle!==false&&prior&&e.timeStamp-prior.t<65&&Math.hypot(e.screenX-prior.x,e.screenY-prior.y)>85){
    hoverAt=e.timeStamp;react(id(104),'!');
   }else if(lastState?.hover!==false)hoverTimer=setTimeout(()=>{if(canSense()&&lastState?.hover!==false){hoverAt=performance.now();react('click-shy','♡');}},1800);
  }
 }else strokes=null;
 previousPointer={x:e.screenX,y:e.screenY,t:e.timeStamp};
 window.pet.command('hit',hit);
});
document.addEventListener('pointerleave',()=>{clearTimeout(hoverTimer);if(!drag&&!opened)window.pet.command('hit',false);});

})();
