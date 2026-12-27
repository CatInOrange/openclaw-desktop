'use strict';
(() => {
const video=document.querySelector('video'),card=document.querySelector('#card');
const canvas=document.querySelector('canvas'),ctx=canvas.getContext('2d',{willReadFrequently:true});
let action='',drag=null,opened=false,confirmedIdle=false,lastState=null,playError='',interacting=false,walk=null,walkFrame=null,walkEpoch=0,walkPending=false;
const idlePool=['idle','idle-cube','idle-juggle','idle-swing'];
// Pick at clip boundaries so music and time changes never restart a playing clip.
function companionStep(previous,hour,music,roll){
 const night=hour>=23||hour<7, midday=hour>=12&&hour<15;
 if(previous==='idle-swing'||previous==='idle-juggle'||previous==='idle-cube')return 'idle';
 if(music&&roll<.55)return 'idle-swing';
 if(music)roll=(roll-.55)/.45;
 if(previous==='idle'&&roll<(night?.03:midday?.10:.22))return 'idle-walk';
 if(!music&&roll<(night?.84:midday?.46:0))return 'idle';
 if(roll>.89)return 'idle-swing';
 return roll<.68?'idle-cube':'idle-juggle';
}
const clickPool=['click-happy','click-shy','click-tickle','click-wave'];
video.muted=true;video.playsInline=true;
function play(name){action=name;const playing=name;video.src='../assets/pet/'+name+'.webm';video.loop=!interacting&&!confirmedIdle;video.play().catch(err=>{if(action!==playing||err.name==='AbortError')return;playError='动画播放失败，可点击角色重试，右键查看状态';if(lastState)render(lastState);});}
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
 if(!confirmedIdle)return;
 if(lastState.enabled===false||opened||drag||lastState.settingsOpen){play('idle');return;}
 const choice=companionStep(action,new Date().getHours(),lastState.musicPlaying,Math.random());
 if(choice==='idle-walk'&&lastState.roaming!==false){
  const generation=walkEpoch;walkPending=true;
  const plan=await window.pet.command('walk-plan',{direction:Math.random()<.5?-1:1}).catch(()=>null);
  if(generation!==walkEpoch)return;walkPending=false;
  if(plan){walk={...plan,size:lastState.size||462};video.style.scale=plan.direction===1?'-1 1':'1 1';play('idle-walk');return;}
 }
 play(choice==='idle-walk'?'idle-cube':choice);
 if(choice==='idle-swing'&&lastState.musicPlaying)showSpark('♫');
};
video.onloadedmetadata=video.onplaying=()=>{if(walk&&walkFrame===null)walkFrame=requestAnimationFrame(driveWalk);};
video.onerror=()=>{stopWalk();playError='动画加载失败（'+(video.error?.code||'未知')+'）';document.querySelector('#connection').textContent=playError;};
const statuses={waiting:'等待批准',working:'执行工具',thinking:'正在响应',result:'整理结果',idle:'空闲'};
function expand(value){opened=value;card.hidden=!value;window.pet.command('expand',value);}
document.querySelector('#dismiss').onclick=()=>expand(false);
for(const name of ['smaller','bigger','hide'])document.getElementById(name).onclick=()=>window.pet.command(name);
document.querySelector('#top').onchange=e=>window.pet.command('top',e.target.checked);
function render(s){
 if(flight!==null&&(s.enabled===false||s.roaming===false||s.settingsOpen||s.expanded))cancelFlight();
 if(lastState&&s.heartSerial>lastState.heartSerial&&s.enabled!==false&&!s.expanded)showSpark('♥');
 lastState=s;confirmedIdle=s.action==='idle'&&s.connected&&s.complete;
 document.documentElement.style.setProperty('--pet-size',(s.size||462)+'px');
 document.querySelector('#top').checked=s.top!==false;
 if(typeof s.expanded==='boolean'){opened=s.expanded;card.hidden=!opened;}
 const next=['idle','thinking','working','result','waiting','success','error'].includes(s.action)?s.action:'idle';
 if((walk||walkPending)&&(!confirmedIdle||s.roaming===false||s.enabled===false||s.settingsOpen||opened||(walk&&walk.size!==(s.size||462)))){stopWalk();action='';}
 if(!interacting&&next!==action&&!(confirmedIdle&&(idlePool.includes(action)||walk)))play(next);
 video.loop=!interacting&&!confirmedIdle;
 const statusText=!s.connected?'连接中断':!s.complete?'状态待确认':s.waitingCount?`${s.waitingCount} 项待处理`:s.activeAgents?`${s.activeAgents} 个 Agent 工作中`:s.errorCount?`${s.errorCount} 项异常`:'空闲';
 document.querySelector('#connection').textContent=statusText+(s.notice?' · '+s.notice:'')+(playError?' · '+playError:'');
 const list=document.querySelector('#sessions');list.replaceChildren();
 for(const row of (s.sessions||[]).filter(row=>row.active||row.waiting||row.error).slice(0,60)){const b=document.createElement('button');b.className='row';b.textContent=(row.waiting?'待批准':row.error&&!row.active?'运行异常':statuses[row.action]||'状态未知')+' · '+(row.agentId||'Agent')+' · '+(row.title||row.sessionKey||row.key||'会话');b.onclick=()=>window.pet.command('open',row.sessionKey||row.key);list.append(b);}
}
const pet=document.querySelector('#pet');
let strokes=null, lastPat=-Infinity, taps=[], flight=null;
window.pet.onState(render);
function react(clip,symbol){
 stopWalk();interacting=true;playError='';play(clip);
 video.classList.remove('squash');void video.offsetWidth;video.classList.add('squash');
 if(symbol)showSpark(symbol);
}
function showSpark(symbol){
  const spark=document.querySelector('#spark');
  spark.textContent=symbol;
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
 if(strokes.count>=3){lastPat=t;strokes=null;taps=[];react('click-happy','♥');}
}
function cancelFlight(){
 if(flight!==null){cancelAnimationFrame(flight);flight=null;restore();}
}
function toss(d,t){
 const first=d.samples[0],dt=Math.max(16,t-first.t);
 const vx=(d.x-first.x)/dt,vy=(d.y-first.y)/dt;
 if(opened||lastState?.settingsOpen||lastState?.enabled===false||lastState?.roaming===false||t-d.t>65||Math.hypot(vx,vy)<1.1){restore();return;}
 const distance=Math.max(-540,Math.min(540,vx*250));
 // Work in display-relative DIPs, including monitors with negative origins.
 const area=window.screen;
 const left=area?area.availLeft-window.screenX:-Infinity;
 const right=area?left+area.availWidth-window.outerWidth:Infinity;
 const up=area?Math.max(0,window.screenY-area.availTop):Infinity;
 const height=Math.min(up,250,65+Math.max(0,-vy)*85);
 const wall=distance<0?Math.min(0,left):Math.max(0,right);
 let x=0,y=0,start;
 function step(now){
  start??=now;
  const p=Math.min(1,(now-start)/540);
  const travel=distance*p*(2-p);
  const bounced=Math.abs(travel)>Math.abs(wall);
  const nx=Math.round(Math.max(left,Math.min(right,bounced?wall-(travel-wall)*.42:travel)));
  // Land at release height; a small second hop dissipates the impact.
  const phase=p<.75?p/.75:(p-.75)/.25;
  const ny=Math.round(-4*height*phase*(1-phase)*(p<.75?1:.115));
  if(nx!==x||ny!==y)window.pet.command('move',{x:nx-x,y:ny-y});
  x=nx;y=ny;
  if(p<1)flight=requestAnimationFrame(step);
  else {flight=null;react('click-shy','✦');}
 }
 flight=requestAnimationFrame(step);
}
pet.onpointerdown=e=>{
 if(e.button!==0||drag)return;
 cancelFlight();strokes=null;
 if(walk||walkPending)restore();
 const sample={x:e.screenX,y:e.screenY,t:e.timeStamp};
 drag={...sample,samples:[sample],moved:false};
 e.currentTarget.setPointerCapture(e.pointerId);
};
pet.onpointermove=e=>{
 if(!drag)return;
 const x=e.screenX,y=e.screenY,t=e.timeStamp;
 if(!drag.moved){
  if(Math.hypot(x-drag.x,y-drag.y)<5)return;
  taps=[];drag.moved=true;react('click-tickle','!');
  pet.classList.add('lifted');
 }
 window.pet.command('move',{x:x-drag.x,y:y-drag.y});
 Object.assign(drag,{x,y,t});
 drag.samples.push({x,y,t});
 while(drag.samples.length>1&&t-drag.samples[0].t>100)drag.samples.shift();
};
pet.onpointerup=e=>{
 if(!drag)return;
 const d=drag;drag=null;pet.classList.remove('lifted');
 if(pet.hasPointerCapture(e.pointerId))pet.releasePointerCapture(e.pointerId);
 if(d.moved){toss(d,e.timeStamp);return;}
 taps=taps.filter(t=>e.timeStamp-t<1500);taps.push(e.timeStamp);
 if(taps.length===2)react('click-tickle','?');
 else if(taps.length>=4)react('click-angry','!!');
 else react(clickPool[Math.floor(Math.random()*clickPool.length)]);
};
pet.onpointercancel=pet.onlostpointercapture=()=>{
 if(!drag)return;
 const held=drag.moved;drag=null;pet.classList.remove('lifted');if(held)restore();
};
// Sample the actual video alpha: empty pixels pass clicks to windows underneath.
document.addEventListener('pointermove',e=>{
 let hit=opened||!!drag;
 if(!hit&&video.readyState>=2){try{const r=video.getBoundingClientRect(),w=Math.ceil(r.width),h=Math.ceil(r.height);if(canvas.width!==w)canvas.width=w;if(canvas.height!==h)canvas.height=h;ctx.clearRect(0,0,w,h);const scale=Math.min(w/video.videoWidth,h/video.videoHeight),vw=video.videoWidth*scale,vh=video.videoHeight*scale;ctx.drawImage(video,(w-vw)/2,(h-vh)/2,vw,vh);const x=Math.floor(e.clientX-r.left),y=Math.floor(e.clientY-r.top);hit=x>=0&&x<w&&y>=0&&y<h&&ctx.getImageData(video.style.scale==='-1 1'?w-1-x:x,y,1,1).data[3]>24;}catch{hit=true;}}
 if(hit&&!drag)stroke(e);else strokes=null;
 window.pet.command('hit',hit);
});
document.addEventListener('pointerleave',()=>{if(!drag&&!opened)window.pet.command('hit',false);});

})();
