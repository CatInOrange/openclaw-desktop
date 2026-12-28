'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
test('pet renderer initializes with the immutable preload bridge and plays idle without a Gateway',async()=>{
 const elements=new Map();let express,receive,plays=0;const commands=[];let frame;
 const get=key=>{
  if(!elements.has(key))elements.set(key,{setAttribute(){},style:{setProperty(){}},classList:{toggle(){},remove(){},add(){}},getContext:()=>({}),play:()=>{plays++;return Promise.resolve();},replaceChildren(){},append(){},setPointerCapture(){},hasPointerCapture(){return false;}});
  return elements.get(key);
 };
 const context=vm.createContext({setTimeout:()=>1,clearTimeout(){},document:{querySelector:get,getElementById:id=>get('#'+id),documentElement:get('html'),addEventListener(){}},console,requestAnimationFrame:fn=>{frame=fn;return 1;},cancelAnimationFrame:()=>{frame=null;}});
 // Electron contextBridge exposes an immutable own property on the global.
 const bridge={onExpression:f=>express=f,command:(...args)=>{commands.push(args);return Promise.resolve(args[0]==='walk-plan'?{id:1,startX:500,targetX:400,y:300,direction:-1,leadSec:2,tailSec:2}:undefined);},onState:fn=>{receive=fn;}};
 Object.defineProperty(context,'pet',{value:bridge,writable:false,configurable:false});
 context.window=context;
 for(const file of ['pet-catalog.js','pet-routine.js'])vm.runInContext(fs.readFileSync(path.join(__dirname,'../src',file),'utf8'),context);
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../src/pet.js'),'utf8'),context);
 assert.equal(typeof receive,'function');
 receive({action:'offline',connected:false,complete:false,sessions:[]});
 assert.equal(get('video').src,'../assets/pet/idle.webm');
 assert.equal(plays,1);
 assert.equal(get('#connection').textContent,'连接中断');
 receive({action:'working',connected:true,complete:true,activeAgents:2,sessions:[]});
 assert.equal(get('video').src,'../assets/pet/working.webm');
 assert.equal(get('#connection').textContent,'2 个 Agent 工作中');
 receive({action:'idle',connected:true,complete:true,sessions:[]});
 context.Date=class {getHours(){return 10;}};
 context.Math=Object.create(Math);context.Math.random=()=>.5;
 get('video').onended();
 assert.match(get('video').src,/pet-069\.webm$/);
 for(const hour of [1,13]){context.Date=class {getHours(){return hour;}};context.Math.random=()=>.3;await get("video").onended();assert.match(get("video").src,hour===1?/pet-002/:/idle.webm$/);}
 context.Date=class {getHours(){return 10;}};context.Math.random=()=>.5;
 const music={action:'idle',connected:true,complete:true,musicPlaying:true,heartSerial:0,sessions:[]};
 receive(music);
 await get('video').onended();
 assert.match(get('video').src,/pet-047/);
 assert.equal(get('#spark').textContent,'♫');
 receive({...music,heartSerial:1});
 assert.equal(get('#spark').textContent,'♥');
 const idleSource=get('video').src;
 receive({action:'idle',connected:true,complete:true,sessions:[]});
 assert.equal(get('video').src,idleSource);
 receive({action:'working',connected:true,complete:true,sessions:[]});
 assert.equal(get('video').src,'../assets/pet/working.webm');
 const pet=get('#pet');pet.onpointerdown({button:0,screenX:10,screenY:10,currentTarget:pet,pointerId:1});pet.onpointerup({pointerId:1});
 assert.match(get('video').src,/click-.*\.webm$/);
 receive({action:'working',connected:true,complete:true,sessions:[]});assert.match(get('video').src,/click-.*\.webm$/);
 get('video').onended();assert.equal(get('video').src,'../assets/pet/working.webm');
 assert.ok(!commands.some(c=>c[0]==='expand'));
 receive({action:'idle',connected:true,complete:true,roaming:true,size:462,sessions:[]});
 context.Math.random=()=>0;await get('video').onended();assert.equal(get('video').src,'../assets/pet/idle-walk.webm');
 get('video').duration=8;get('video').currentTime=4;get('video').onloadedmetadata();frame?.();
 assert.ok(commands.some(c=>c[0]==='walk-step'&&c[1].progress===.5));
 receive({action:'working',connected:true,complete:true,sessions:[]});
 const before=commands.length;frame?.();assert.equal(commands.length,before);assert.equal(frame,null);
 const down=timeStamp=>pet.onpointerdown({button:0,screenX:10,screenY:10,currentTarget:pet,pointerId:1,timeStamp});
 for(const timeStamp of [100,200,300,400]){
  down(timeStamp);pet.onpointerup({pointerId:1,timeStamp});
 }
 assert.match(get('video').src,/click-angry/);
 Object.assign(context,{screen:{availLeft:-1000,availTop:0,availWidth:1000},screenX:-220,screenY:35,outerWidth:200});
 const startMove=commands.length;
 down(500);pet.onpointermove({screenX:110,screenY:10,timeStamp:540});
 pet.onpointerup({pointerId:1,timeStamp:545});
 frame(0);frame(200);frame(405);frame(470);frame(540);
 const moves=commands.slice(startMove+1).filter(([name])=>name==='move').map(([,delta])=>delta);
 let dx=0,dy=0;
 for(const move of moves){
  dx+=move.x;dy+=move.y;
  assert.ok(dx<=20&&dx>=-780&&dy>=-35&&dy<=0);
 }
 assert.ok(dx<0);assert.equal(dy,0);
 assert.ok(moves.at(-1).y>0);

 assert.match(get('video').src,/pet-096/);
 get('video').onended();assert.match(get('video').src,/working/);
 down(700);pet.onpointermove({screenX:110,screenY:10,timeStamp:740});
 pet.onpointerup({pointerId:1,timeStamp:940});
 assert.match(get('video').src,/working/);
 receive({allowExpression:true,action:"idle",connected:true,complete:true,sessions:[]});
 express({action:"wave",name:"Agent",sessionKey:"agent:a:main",bubble:"<hello>"});
 assert.equal(get("#bubble span").textContent,"<hello>");get("#bubble").onclick();
 assert.deepEqual(commands.at(-1),["open","agent:a:main"]);
});
