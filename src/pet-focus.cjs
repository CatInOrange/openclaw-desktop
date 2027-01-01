'use strict';
module.exports = function monitor(update,geometry){
 if(process.platform!=='win32')return ()=>{};
 const file=require('node:path').join(__dirname,'pet-focus.exe').replace(/app\.asar\\/,'app.asar.unpacked\\');
 const proc=require('node:child_process').spawn(file,[],{windowsHide:true,stdio:['pipe','pipe','ignore']});
 let previous=false, pending=false;
 stop.query=(key,point)=>{
   if(pending||!proc.stdin.writable)return false;
   pending=true;
   proc.stdin.write((point?'find '+key+' '+point.x+' '+point.y+' '+point.tol+' '+process.pid:'track '+key)+'\n');
   return true;
 };
 const timer=setInterval(()=>{if(proc.stdin.writable)proc.stdin.write('check\n');},1500);
 timer.unref();
 const lines=require('node:readline').createInterface({input:proc.stdout});
 lines.on('line',v=>{if(v.includes(' ')){
   pending=false;
   const [key,x,y,r,b]=v.split(' ').map(Number);
   geometry(key,Number.isFinite(x)?{x,y,width:r-x,height:b-y}:null);
   return;
  }
  if(previous!==(v==='1'))update(previous=v==='1');});
 function stop(){clearInterval(timer);lines.close();proc.stdin.end();}
 proc.stdin.on('error',stop);
 proc.once('error',stop);
 proc.once('close',()=>{stop();if(previous)update(false);});
 return stop;
};
