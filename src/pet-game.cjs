'use strict';
const path=require('node:path');
const {bounce,clamp,foot}=require('./pet-world.cjs');
module.exports=function game({BrowserWindow,ipcMain,screen,win,done,signal}){
 const b=win.getBounds(),a=screen.getDisplayMatching(b).workArea;
 const w=a.width-40,h=a.height-40;
 const p={x:clamp(b.x-a.x+b.width*.75,0,w),y:clamp(b.y-a.y+b.height*.5,0,h),vx:0,vy:0};
 const ball=new BrowserWindow({width:40,height:40,frame:false,transparent:true,show:false,alwaysOnTop:true,skipTaskbar:true,resizable:false,webPreferences:{sandbox:true,contextIsolation:true,preload:path.join(__dirname,'ball-preload.cjs')}});
 let paused=false,loaded=false;
 let mode='ready',last=Date.now(),since=last,origin,from;
 function place(){ball.setPosition(a.x+Math.round(p.x),a.y+Math.round(p.y));}
 function stop(){
  if(mode==='done')return;
  mode='done';clearInterval(timer);ipcMain.removeListener('pet:ball',input);
  if(!ball.isDestroyed())ball.destroy();
  done();
 }
 stop.pause=busy=>{
  if(paused===busy||mode==='done')return;
  paused=busy;
  if(busy){
   ball.hide();mode='ready';ball.setIgnoreMouseEvents(false);signal('break');
  }else{
   last=since=Date.now();
   const pet=win.getBounds();
   p.x=clamp(pet.x-a.x+b.width*.75,0,w);p.y=clamp(pet.y-a.y+b.height*.5,0,h);
   place();if(loaded)ball.showInactive();signal('resume');
  }
 };
 function input(e,name){
  if(paused)return;
  if(e.sender!==ball.webContents||e.senderFrame!==ball.webContents.mainFrame)return;
  if(name==='end')return stop();
  const now=Date.now();
  if(name==='hold'){
   mode='held';p.vx=p.vy=0;signal('reset');
  }else if(mode!=='held')return;
  if(name==='throw'){
   if(now-last>90)p.vx=p.vy=0;
   origin={x:p.x,y:p.y};mode='chase';ball.setIgnoreMouseEvents(true);signal('chase');
  }else{
   const c=screen.getCursorScreenPoint(),dt=Math.max(8,now-last)/1000;
   const x=clamp(c.x-a.x-20,0,w),y=clamp(c.y-a.y-20,0,h);
   p.vx=clamp((x-p.x)/dt,-1600,1600);p.vy=clamp((y-p.y)/dt,-1400,1200);
   Object.assign(p,{x,y});place();
  }
  since=last=now;
 }
 function tick(){
  if(paused)return;
  const now=Date.now(),dt=Math.min(.05,(now-last)/1000);
  if(now-since>30000)return stop();
  if(mode==='ready'||mode==='held')return;
  last=now;
  if(mode==='return'){
   const u=Math.min(1,(now-since)/800);
   p.x=from.x+(origin.x-from.x)*u;
   p.y=Math.max(0,from.y+(origin.y-from.y)*u-480*u*(1-u));
   if(u===1){mode='ready';ball.setIgnoreMouseEvents(false);}
  }else{
   bounce(p,w,h,dt);
   // Roll the ball back into reach if the transparent frame hits a screen edge.
   if(p.y>h-12&&Math.abs(p.vx)<220){
    const inset=Math.min(w/2,b.width*.36);
    if(p.x<inset)p.vx=210;
    else if(p.x>w-inset)p.vx=-210;
   }
   const pet=win.getBounds(),dx=clamp(a.x+p.x+20-b.width/2,a.x,a.x+a.width-b.width)-pet.x;
   const dy=a.y+a.height-foot(b.height)-pet.y;
   const speed=Math.max(1,Math.hypot(dx,dy)/(640*dt||1));
   win.setPosition(Math.round(pet.x+dx/speed),Math.round(pet.y+dy/speed));
   if(now-since>420&&Math.abs(a.x+p.x+20-pet.x-pet.width/2)<b.width*.17&&Math.abs(dy)<30&&p.y>h-b.height*.5){
    from={...p};mode='return';since=now;signal('catch');
   }else if(now-since>5500){signal('miss');return stop();}
  }
  place();
 }
 const timer=setInterval(tick,25);
 ipcMain.on('pet:ball',input);
 ball.on('closed',stop);
 ball.loadFile(path.join(__dirname,'ball.html')).then(()=>{loaded=true;if(mode!=='done'&&!paused){place();ball.showInactive();}},stop);
 return stop;
};
