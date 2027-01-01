'use strict';
module.exports = function monitor(update,geometry){
 if(process.platform!=='win32')return ()=>{};
 const file=require('node:path').join(__dirname,'pet-focus.exe').replace(/app\.asar\\/,'app.asar.unpacked\\');
 const proc=require('node:child_process').spawn(file,[],{windowsHide:true,stdio:['pipe','pipe','ignore']});
 let previous=false, pending=false, queued, closed=false;
 stop.query=(key,point)=>{
   if(closed||!proc.stdin.writable)return false;
   if(pending){queued={key,point};return true;}
   pending=true;
   proc.stdin.write((point?'find '+key+' '+point.x+' '+point.y+' '+point.tol+' '+point.exclude:'track '+key)+'\n');
   return true;
 };
 const timer=setInterval(()=>{if(proc.stdin.writable)proc.stdin.write('check\n');},1500);
 timer.unref();
 const lines=require('node:readline').createInterface({input:proc.stdout});
 lines.on('line',v=>{if(v.includes(' ')){
   pending=false;
   const [key,x,y,r,b]=v.split(' ').map(Number);
   const next=queued;queued=null;
   if(next)stop.query(next.key,next.point);
   geometry(key,Number.isFinite(x)?{x,y,width:r-x,height:b-y}:null);
   return;
  }
  if(previous!==(v==='1'))update(previous=v==='1');});
 function stop(){
  if(closed)return;
  closed=true;clearInterval(timer);lines.close();proc.stdin.end();
  geometry(null,null);
 }
 proc.stdin.on('error',stop);
 proc.once('error',stop);
 proc.once('close',()=>{stop();if(previous)update(false);});
 return stop;
};
