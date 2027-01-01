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

test('visible foot baseline accounts for lifted scale and allows clear headroom',()=>{
 const {foot}=require('../src/pet-world.cjs');
 assert.equal(foot(260),238);assert.equal(foot(260,true),219);
 const b={width:462,height:260},a={x:0,y:0,width:1600,height:900},r={x:300,y:230,width:720};
 assert.equal(perch(b,a,r,250,foot(260)).y,-8);
 assert.equal(perch(b,a,{...r,y:150},250,foot(260)),null);
});

test('Windows helper answers focus, find and stale tracking requests without a GUI',
 {skip:process.platform!=='win32'||!require('node:fs').existsSync(require('node:path').join(__dirname,'../src/pet-focus.exe'))},()=>{
 const out=require('node:child_process').execFileSync(require('node:path').join(__dirname,'../src/pet-focus.exe'),[],{
  input:'check\nfind 91 -1000000 -1000000 50 4294967297\ntrack 92\n',encoding:'utf8',windowsHide:true,timeout:5000});
 assert.match(out.trim().replaceAll('\r',''),/^[01]\n91 none\n92 none$/);
});
