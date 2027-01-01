'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const {readFileSync}=require('node:fs'),path=require('node:path');
function harness(t){
 const queries=[],sent=[],area={x:0,y:0,width:1600,height:900};
 let receive,command,win,menu;
 const focus=(_update,geometry)=>{
  receive=geometry;
  return Object.assign(()=>{},{query:(key,point)=>queries.push({key,point})});
 };
 const file=path.join(__dirname,'../src/pet-window.cjs');
 const mod={exports:{}},load=require('node:module').createRequire(file);
 new Function('module','require','__dirname',readFileSync(file,'utf8'))(mod,id=>id==='./pet-focus.cjs'?focus:load(id),path.dirname(file));
 class Window extends EventEmitter{
  constructor(opts){
   super();win=this;this.bounds=opts;
   this.webContents=Object.assign(new EventEmitter(),{mainFrame:{},setWindowOpenHandler(){},send:(...a)=>sent.push(a)});
  }
  getNativeWindowHandle(){return Buffer.from([42,0,0,0,0,0,0,0]);}
  loadURL(url){this.webContents.mainFrame.url=url;return Promise.resolve();}
  getBounds(){return this.bounds;}
  setPosition(x,y){Object.assign(this.bounds,{x,y});}
  isDestroyed(){return false;}
  showInactive(){}destroy(){}setIgnoreMouseEvents(){}
 }
 const screen={getPrimaryDisplay:()=>({workArea:area}),getDisplayMatching:()=>({workArea:area,scaleFactor:1.5}),
  dipToScreenPoint:p=>({x:p.x*1.5,y:Math.round(p.y*1.5)}),screenToDipRect:(_,r)=>({x:r.x/1.5,y:r.y/1.5,width:r.width/1.5,height:r.height/1.5})};
 const pet=mod.exports.createPetWindow({BrowserWindow:Window,screen,Menu:{buildFromTemplate:m=>{menu=m;return {popup(){}};}},
  ipcMain:{handle(k,fn){if(k==='pet:command')command=fn;},removeHandler(){}},config:{pet:{x:240,y:100}},save(){}});
 t.after(()=>pet.stop());
 const cmd=(k,v)=>command({sender:win.webContents,senderFrame:win.webContents.mainFrame},k,v);
 win.webContents.emit('context-menu');
 return {cmd,queries,receive,sent,win,menu,pet};
}
test('1.5x scale: preview, release, reject stale probe, follow and detach on drag',t=>{
 const {cmd,queries,receive,sent,win}=harness(t);
 cmd('move',{x:1,y:1,held:true});cmd('probe');
 const r={x:150,y:480,width:1200,height:600};
 const probe=queries.at(-1);
 assert.equal(probe.point.exclude,'42');assert.equal(probe.point.y,480);
 receive(probe.key,r);assert.deepEqual(sent.at(-1),['pet:motion','ledge',219]);
 assert.equal(win.bounds.y,101);
 cmd('dock');const key=queries.at(-1).key;
 receive(key,r);assert.equal(win.bounds.y,82);
 receive(probe.key,{...r,y:600});assert.equal(win.bounds.y,82);
 receive(key,{...r,x:180,y:600});assert.equal(win.bounds.x,261);assert.equal(win.bounds.y,162);
 cmd('move',{x:1,y:1,held:true});receive(key,r);assert.equal(win.bounds.y,163);
});
test('quiet mode stops pulse delivery and mouse preferences are independent',t=>{
 const {menu,sent,pet}=harness(t);
 const mouse=menu.find(i=>i.label==='鼠标互动').submenu;
 mouse[1].click({checked:false});assert.equal(sent.at(-1)[1].hover,false);assert.equal(sent.at(-1)[1].startle,true);
 pet.music(true,false);pet.beat(.6);assert.equal(sent.at(-1)[1],'beat');
 menu.find(i=>i.label==='免打扰一小时').click();const n=sent.length;
 pet.beat(.6);assert.equal(sent.length,n);
});
