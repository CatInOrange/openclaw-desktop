'use strict';
globalThis.createRoutine = function(catalog, storage) {
 const recent=[], hourMs=3600000;
 const id=n=>catalog[n].id;
 let until={};
 try {until=JSON.parse(storage.getItem('pet.cooldowns'))||{};}catch{}
 const music=catalog.filter(c=>c.group==='音乐').map(c=>c.id);
 const chain=new Map([[48,90],[90,91],[92,109],[77,86],[12,104],[88,93],[69,2],[78,76]].map(([a,b])=>[id(a),id(b)]));
 function festivals(date){
  const key=(date.getMonth()+1)*100+date.getDate();
  const solar={101:[73],404:[42],405:[42],1031:[108],1224:[107],1225:[107],1231:[73]};
  try {
   const parts=new Intl.DateTimeFormat('en-u-ca-chinese',{month:'numeric',day:'numeric'}).formatToParts(date);
   const field=k=>Number(parts.find(p=>p.type===k)?.value);
   const lunar=field('month')*100+field('day');
   return solar[key]||({101:[14,31,45,70,98],102:[70,98],115:[34,71],505:[36],707:[97],715:[72],815:[3],909:[40,67],1208:[38]})[lunar]||[];
  } catch{return solar[key]||[];}
 }
 function next(prev,date,playing,r=Math.random()){
  const h=date.getHours(), now=+date, night=h>=23||h<6, nap=h>=13&&h<15;
  function pick(numbers,hours=0,key=''){
   const options=numbers.map(id).filter(x=>!recent.includes(x)&&!(until[key||x]>now));
   if(!options.length){recent.shift();return "idle";}
   const clip=options[Math.floor(Math.random()*options.length)];
   recent.unshift(clip);recent.length=Math.min(6,recent.length);
   if(hours){
    until[key||clip]=now+hours*hourMs;
    try{storage.setItem('pet.cooldowns',JSON.stringify(until));}catch{}
   }
   return clip;
  }
  if(prev===id(91))return !playing&&((h<6&&r<.995)||(night&&r<.94)||(nap&&r<.8))?id(91):id(92);
  if(playing&&[id(48),id(90)].includes(prev))return id(92);
  if(chain.has(prev))return chain.get(prev);
  if(prev!=='idle'&&prev!=='idle-walk')return 'idle';
  if(playing&&r<.55)return pick([111,4,26,47,53,62]);
  if(!playing&&(night||nap))return r<(night?.65:.18)?id(48):r<.84?'idle':id(18);
  if(prev==='idle'&&r<.16)return 'idle-walk';
  if(r<.3){
   const special=festivals(date);
   if(special.length&&r<.21)return pick(special,1);
   if(h>=6&&h<9&&r<.24)return pick([77],16);
   const meal=h>=6&&h<9?32:h>=11&&h<13?29:h>=18&&h<20?33:null;
   if(meal)return pick([meal],6);
  }
  if(r<.5)return pick([61,2,93,94,95,86,68,21]);
  if(r<.8)return pick([17,0,1,23,65,69,88,110,74,46]);
  if(r<.95)return pick([99,113,87,12,28,30,35,37,39,41,43,44,50,76,78,79,105,51, interestingSeason(date)],.5);
  if(r<.99)return pick([15,16,52,63,66,75,102,114],4);
  return pick([25,100,101],48,'surprise');
 }
 function interestingSeason(date){return [11,0,1].includes(date.getMonth())?49:74;}
 return {next,music,chain,id};
};
