'use strict';
module.exports = function monitor(update){
 if(process.platform!=='win32')return ()=>{};
 const file=require('node:path').join(__dirname,'pet-focus.exe').replace(/app\.asar\\/,'app.asar.unpacked\\');
 const proc=require('node:child_process').spawn(file,[],{windowsHide:true,stdio:['pipe','pipe','ignore']});
 let previous=false;
 const timer=setInterval(()=>{if(proc.stdin.writable)proc.stdin.write('check\n');},1500);
 timer.unref();
 const lines=require('node:readline').createInterface({input:proc.stdout});
 lines.on('line',v=>{if(previous!==(v==='1'))update(previous=v==='1');});
 function stop(){clearInterval(timer);lines.close();proc.stdin.end();}
 proc.stdin.on('error',stop);
 proc.once('error',stop);
 proc.once('close',()=>{stop();if(previous)update(false);});
 return stop;
};
