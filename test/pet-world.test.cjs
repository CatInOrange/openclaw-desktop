'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {perch,fall,bounce}=require('../src/pet-world.cjs');
const {onset}=require('../src/spectrum.js');
test('perch follows negative coordinates and rejects missing or cramped ledges',()=>{
 const b={width:400,height:225},a={x:-1600,y:0,width:1600,height:900},r={x:-1200,y:350,width:600};
 assert.deepEqual(perch(b,a,r,150),{x:-1250,y:125});
 assert.equal(perch(b,a,null,150),null);
 assert.equal(perch(b,a,{...r,y:200},150),null);
});
test('drop rebounds without crossing taskbar',()=>{
 for(let i=0;i<=100;i++)assert.ok(fall(i/100,620)<=620);
 assert.ok(fall(.88,620)<fall(.76,620));assert.equal(fall(1,620),620);
});
test('throw rebounds then settles within work area',()=>{
 const p={x:0,y:0,vx:-600,vy:-520};bounce(p,500,500,.025);
 assert.ok(p.vx>0&&p.vy>0);
 for(let i=0;i<220;i++)bounce(p,500,500,.025);
 assert.ok(p.x>=0&&p.x<=500&&p.y>495);
});
test('pulse detector ignores silence, treble and sustained levels',()=>{
 const detect=onset(),d=new Uint8Array(1024);
 assert.equal(detect(d,48000,0),0);d.fill(255,30);assert.equal(detect(d,48000,50),0);
 d.fill(230);assert.ok(detect(d,48000,100)>0);
 for(let i=1;i<20;i++)assert.equal(detect(d,48000,100+i*50),0);
});
