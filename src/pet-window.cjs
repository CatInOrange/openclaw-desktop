'use strict';
const path=require('node:path');
const {randomUUID}=require('node:crypto');
const {pathToFileURL}=require('node:url');
const {planWalk,walkPosition}=require('./pet-motion.cjs');
const {createPetState,applyPetEvent,summarizePetState}=require('./pet-state.cjs');
function createPetWindow({BrowserWindow,ipcMain,Menu,screen,powerMonitor,config,save,onRhythm,openMusic,openSession}){
 let gallery;
 function openGallery(){
  if(gallery&&!gallery.isDestroyed()){gallery.show();gallery.focus();return;}
  gallery=new BrowserWindow({width:820,height:620,minWidth:600,minHeight:450,autoHideMenuBar:true,backgroundColor:'#121923',webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false}});
  gallery.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  gallery.webContents.on('will-navigate',e=>e.preventDefault());
  gallery.loadFile(path.join(__dirname,'pet-gallery.html'));
 }
 const url=pathToFileURL(path.join(__dirname,'pet.html')).href;
 const settingsUrl=pathToFileURL(path.join(__dirname,'pet-settings.html')).href;
 const state=createPetState();let musicPlaying=false,heartSerial=0;let settingsWin,walkPlan,walkSerial=0;let win,expanded=false,timer,stopped=false,notice='';
 const pref=config.pet&&typeof config.pet==='object'?config.pet:{};config.pet=pref;
 if(!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(pref.deviceId)){pref.deviceId=randomUUID();save();}
 // Migrate only the previous default; preserve explicitly resized pets.
 if(pref.sense===false){pref.hover??=false;pref.startle??=false;}
 if(!pref.layoutVersion){if(!pref.size||pref.size===190)pref.size=462;pref.layoutVersion=2;}
 let size=Math.max(160,Math.min(720,Number(pref.size)||462));
 function dimensions(){return expanded?{width:Math.max(360,size),height:Math.round(size*9/16)+330}:{width:size,height:Math.round(size*9/16)};}
 function persist(){if(!win||win.isDestroyed())return;const b=win.getBounds();Object.assign(pref,{x:b.x+b.width-size,y:b.y+b.height-Math.round(size*9/16),size});save();}
 function settings(){return {size,enabled:pref.enabled!==false,top:pref.top!==false,roaming:pref.roaming!==false};}
 let preview=false,lastProbe=-Infinity,probeTimer;
 const {foot,perch,fall}=require('./pet-world.cjs');
 let epoch=0,anchor=null,tracking,gameStop,falling;
 const signal=(name,value)=>{if(!stopped&&!win.isDestroyed())win.webContents.send('pet:motion',name,value);};
 let held=false;
 function detach(){
  held=false;
  clearTimeout(probeTimer);preview=false;epoch++;anchor=null;clearInterval(tracking);clearInterval(falling);
  tracking=falling=null;gameStop?.();
 }
 function drop(){
  detach();
  const b=win.getBounds(),a=screen.getDisplayMatching(b).workArea;
  const distance=a.y+a.height-foot(b.height)-b.y,start=Date.now();
  if(distance<=0)return;
  falling=setInterval(()=>{
   const t=Math.min(1,(Date.now()-start)/Math.max(320,Math.sqrt(distance)*27));
   win.setPosition(b.x,Math.round(b.y+fall(t,distance)));
   if(t>=1){detach();signal('land');}
  },20);
 }
 function geometry(key,rect){
  if(stopped)return;
  if(key===null){if(anchor||preview)detach();signal('ledge',false);return;}
  if(key!==epoch||hidden()||pref.enabled===false||expanded||settingsWin)return;
  const b=win.getBounds();
  const r=rect&&screen.screenToDipRect(null,rect);
  const a=screen.getDisplayMatching(r||b).workArea;
  const offset=anchor?.offset??(b.x+b.width/2-(r?.x||0));
  const pos=perch(b,a,r,offset,foot(b.height));
  if(preview){
   signal('ledge',pos?Math.max(6,Math.min(b.height-6,r.y-b.y)):false);
   return;
  }
  if(!pos){if(anchor)drop();return;}
  if(!anchor){
   anchor={offset};walkPlan=null;signal('perch');
   tracking=setInterval(()=>monitor.query?.(epoch),60);
  }
  if(pos.x!==b.x||pos.y!==b.y)win.setPosition(pos.x,pos.y);
 }
 function dock(probe=false){
  if(pref.perch===false||!monitor.query||expanded||settingsWin||hidden()||stopped)return;
  preview=probe;
  const b=win.getBounds(),point=screen.dipToScreenPoint({x:Math.round(b.x+b.width/2),y:b.y+foot(b.height,true)});
  const handle=win.getNativeWindowHandle();
  const exclude=handle.length===8?handle.readBigInt64LE().toString():String(handle.readInt32LE());
  monitor.query(++epoch,{...point,exclude,tol:Math.round(Math.max(48,b.height*.23)*screen.getDisplayMatching(b).scaleFactor)});
 }
 function toggleGame(){
  if(gameStop)return gameStop();
  detach();walkPlan=null;
  gameStop=require('./pet-game.cjs')({BrowserWindow,ipcMain,screen,win,signal,done(){gameStop=null;signal('reset');}});
  gameStop.pause(!!summarizePetState(state).activeAgents);
 }
 function canWalk(){const s=summarizePetState(state);return !anchor&&!falling&&!gameStop&&!away&&!hidden()&&!expanded&&!settingsWin&&pref.enabled!==false&&pref.roaming!==false&&s.connected&&s.complete&&s.action==='idle';}
 function openSettings(){detach();
  if(settingsWin&&!settingsWin.isDestroyed()){settingsWin.show();settingsWin.focus();return;}
  walkPlan=null;
  settingsWin=new BrowserWindow({width:490,height:630,minWidth:420,minHeight:580,title:'桌宠设置',autoHideMenuBar:true,backgroundColor:'#141b24',show:false,webPreferences:{preload:path.join(__dirname,'pet-settings-preload.cjs'),sandbox:true,contextIsolation:true,nodeIntegration:false}});
  const local=settingsWin;local.webContents.setWindowOpenHandler(()=>({action:'deny'}));local.webContents.on('will-navigate',e=>e.preventDefault());
  local.on('closed',()=>{if(settingsWin===local)settingsWin=null;publish();});
  local.loadURL(settingsUrl).then(()=>{if(!stopped&&!local.isDestroyed()){local.show();publish();}}).catch(()=>{});
  publish();
 }
 function updateSettings(patch){
  if(!patch||typeof patch!=='object'||Array.isArray(patch))return {ok:false,error:'设置格式无效'};
  for(const [key,value]of Object.entries(patch))if(!['size','enabled','top','roaming'].includes(key)||(key==='size'?typeof value!=='number'||!Number.isFinite(value)||value<160||value>720:typeof value!=='boolean'))return {ok:false,error:'设置值无效'};
  const previous={...pref},oldSize=size;
  Object.assign(pref,patch);if(patch.size!==undefined){size=Math.round(patch.size);pref.size=size;}
  if(save()===false){for(const k of Object.keys(pref))delete pref[k];Object.assign(pref,previous);size=oldSize;return {ok:false,error:'设置保存失败，请检查本地目录权限'};}
  walkPlan=null;resize();win.setAlwaysOnTop(pref.top!==false);if(pref.enabled===false)win.hide();else win.showInactive();publish();return {ok:true};
 }
 ipcMain.handle('pet:settings',(event,name,patch)=>{
  if(!settingsWin||event.sender!==settingsWin.webContents||event.senderFrame!==settingsWin.webContents.mainFrame||event.senderFrame.url!==settingsUrl)throw new Error('Untrusted sender');
  if(name==='initial')return settings();if(name==='update')return updateSettings(patch);if(name==='close')settingsWin.close();
 });
 const agents={main:'晚秋',yulinglong:'玲珑',lisuxin:'素心'};
 const follow=()=>Object.keys(agents).filter(a=>pref.follow?.[a]!==false).map(a=>'agent:'+a+':main');
 const health=new Map();
 let locked=false,fullscreen=false,away=false,near=false,greeting=0,lastGreeting=0;
 const hidden=()=>locked||(fullscreen&&pref.avoid!==false);
 function visibility(){
  if(!win||win.isDestroyed())return;
  if(hidden()){detach();walkPlan=null;win.hide();}
  else if(pref.enabled!==false&&!hidden())win.showInactive();
  publish();
 }
 function lock(){locked=true;visibility();}
 function unlock(){locked=false;visibility();}
 function sample(){
  if(!win||win.isDestroyed()||hidden()||pref.enabled===false)return;
  const idle=powerMonitor?.getSystemIdleTime()>=300;
  const b=win.getBounds(), c=screen.getCursorScreenPoint?.();
  const close=c&&Math.hypot(c.x-b.x-b.width/2,c.y-b.y-b.height/2)<size*.55;
  if(away&&!idle || (close&&!near&&pref.sense!==false&&Date.now()-lastGreeting>45000)){
   greeting++;lastGreeting=Date.now();
  }
  away=idle;near=close;
 }
 let counts={},quietUntil=0,bridgeSession='';
 const delivered=new Map();
 function enabled(){return !hidden()&&pref.enabled!==false&&pref.expressions!==false&&Date.now()>=quietUntil;}
 function count(k){if(enabled()&&pref.share&&['pat','poke','toss','music'].includes(k))counts[k]=Math.min(999,(counts[k]||0)+1);}
 function publish(){onRhythm?.(Date.now()>=quietUntil&&pref.rhythm!==false&&!hidden()&&pref.enabled!==false&&!away);if(settingsWin&&!settingsWin.isDestroyed())settingsWin.webContents.send('pet:settings-state',settings());if(win&&!win.isDestroyed())win.webContents.send('pet:state',{...summarizePetState(state),allowExpression:enabled(),quiet:Date.now()<quietUntil,hover:pref.hover!==false,startle:pref.startle!==false,paused:hidden(),away,greeting,
 bridgeInfo:!enabled()?'气泡暂停':health.size?Array.from(health.values()).every(t=>Date.now()-t<12000)?'桥接在线':'桥接重试中':'桥接等待中',bridgeSession,musicPlaying,heartSerial,size,top:pref.top!==false,expanded,notice,roaming:pref.roaming!==false,enabled:pref.enabled!==false,settingsOpen:!!settingsWin});}
 function ensure(){
  if(win&&!win.isDestroyed())return;
  const area=screen.getPrimaryDisplay().workArea;const d=dimensions();
  const candidate={x:Number.isFinite(pref.x)?pref.x:area.x+area.width-d.width-30,y:Number.isFinite(pref.y)?pref.y:area.y+area.height-d.height-30,...d};
  const display=screen.getDisplayMatching(candidate).workArea;
  candidate.x=Math.max(display.x,Math.min(candidate.x,display.x+display.width-d.width));candidate.y=Math.max(display.y,Math.min(candidate.y,display.y+display.height-d.height));
  win=new BrowserWindow({...candidate,frame:false,transparent:true,resizable:false,show:false,skipTaskbar:true,alwaysOnTop:pref.top!==false,webPreferences:{preload:path.join(__dirname,'pet-preload.cjs'),sandbox:true,contextIsolation:true,nodeIntegration:false,backgroundThrottling:false}});
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}));win.webContents.on('will-navigate',e=>e.preventDefault());
  win.webContents.on('context-menu',()=>{
   win.setIgnoreMouseEvents(false);
   Menu.buildFromTemplate([
    {label:'Agent 表情与气泡',type:'checkbox',checked:pref.expressions!==false,click:i=>{pref.expressions=i.checked;save();publish();}},
    {label:'额外接收主会话',submenu:Object.entries(agents).map(([a,label])=>({label,type:'checkbox',checked:pref.follow?.[a]!==false,click:i=>{(pref.follow??={})[a]=i.checked;health.clear();save();publish();}}))},
    {label:gameStop?'结束投球':'陪她玩 · 投球',enabled:!expanded&&!settingsWin,click:toggleGame},
    {label:'窗口栖息',type:'checkbox',checked:pref.perch!==false,click:i=>{pref.perch=i.checked;detach();save();}},
    {label:'打开音乐空间',click:()=>openMusic?.()},
    {label:'听歌律动',type:'checkbox',checked:pref.rhythm!==false,click:i=>{pref.rhythm=i.checked;save();publish();}},
    {label:'鼠标互动',submenu:[
     {label:'靠近时招手',type:'checkbox',checked:pref.sense!==false,click:i=>{pref.sense=i.checked;save();publish();}},
     ...[['hover','停留时害羞'],['startle','快速划过时受惊']].map(([k,label])=>({label,type:'checkbox',checked:pref[k]!==false,click:i=>{pref[k]=i.checked;save();publish();}}))
    ]},
    {label:'全屏时避让',type:'checkbox',checked:pref.avoid!==false,click:i=>{pref.avoid=i.checked;save();visibility();}},
    ...(screen.getAllDisplays?.()||[]).map((display,i)=>({label:'移到显示器 '+(i+1),click:()=>{
      detach();walkPlan=null;const a=display.workArea,b=win.getBounds();
      win.setPosition(a.x+Math.max(0,a.width-b.width-20),a.y+Math.max(0,a.height-b.height-20));
    }})),
    {label:'分享互动统计到当前会话',type:'checkbox',checked:!!pref.share,click:i=>{pref.share=i.checked;counts={};save();}},
    {label:quietUntil>Date.now()?'结束免打扰':'免打扰一小时',click:()=>{quietUntil=quietUntil>Date.now()?0:Date.now()+3600000;publish();}},
    {label:'动作图鉴…',click:openGallery},
    {label:'桌宠设置…',click:openSettings},
    {label:'OpenClaw 工作状态',click:()=>{expanded=true;resize();publish();}},
    {type:'separator'},
    {label:'空闲时走动',type:'checkbox',checked:pref.roaming!==false,click:item=>{pref.roaming=item.checked;save();publish();}},
    {label:'置顶',type:'checkbox',checked:pref.top!==false,click:item=>{pref.top=item.checked;win.setAlwaysOnTop(pref.top);save();publish();}},
    {label:'放大',click:()=>{size=Math.min(720,size+20);resize();persist();publish();}},
    {label:'缩小',click:()=>{size=Math.max(160,size-20);resize();persist();publish();}},
    {label:'隐藏',click:()=>{pref.enabled=false;detach();walkPlan=null;win.hide();save();publish();}}
   ]).popup({window:win});
  });
  win.loadURL(url).then(()=>{if(stopped)return;publish();if(pref.enabled!==false&&!hidden())win.showInactive();});
  win.on('move',()=>{clearTimeout(timer);timer=setTimeout(persist,300);});
 }
 function resize(){detach();walkPlan=null;const b=win.getBounds(),d=dimensions(),area=screen.getDisplayMatching(b).workArea;win.setBounds({x:Math.max(area.x,Math.min(b.x+b.width-d.width,area.x+area.width-d.width)),y:Math.max(area.y,Math.min(b.y+b.height-d.height,area.y+area.height-d.height)),...d});}
 ipcMain.handle('pet:command',(event,name,value)=>{
  if(!win||event.sender!==win.webContents||event.senderFrame!==win.webContents.mainFrame||event.senderFrame.url!==url)throw new Error('Untrusted sender');
  if(name==='initial')publish();
  else if(name==='dock'){detach();dock();}
  else if(name==='cancel-dock')detach();
  else if(name==='probe'){
   clearTimeout(probeTimer);
   const run=()=>{lastProbe=Date.now();dock(true);};
   const ms=65-(Date.now()-lastProbe);
   if(ms<=0)run();else probeTimer=setTimeout(run,ms);
  }
  else if(name==='interaction')count(value);
  else if(name==='hit'&&typeof value==='boolean')win.setIgnoreMouseEvents(!value,{forward:true});
  else if(name==='expand'){expanded=!!value;win.setIgnoreMouseEvents(false);resize();publish();}
  else if(name==='walk-plan'){
   walkPlan=null;if(!canWalk())return null;
   const bounds=win.getBounds(),area=screen.getDisplayMatching(bounds).workArea;
   const plan=planWalk({bounds,area,size,direction:value?.direction});
   if(!plan)return null;walkPlan={...plan,id:++walkSerial};return walkPlan;
  }
  else if(name==='walk-step'){
   if(!walkPlan||!canWalk()||value?.id!==walkPlan.id||!Number.isFinite(value.progress))return;
   const pos=walkPosition(walkPlan,value.progress);win.setPosition(pos.x,pos.y);return pos;
  }
  else if(name==='walk-stop'){walkPlan=null;}
  else if(name==='move'&&value&&Number.isFinite(value.x)&&Number.isFinite(value.y)){
   if(!held||!value.held)detach();
   held=!!value.held;walkPlan=null;const b=win.getBounds();const target={...b,x:b.x+Math.max(-200,Math.min(200,Math.round(value.x))),y:b.y+Math.max(-200,Math.min(200,Math.round(value.y)))};const area=screen.getDisplayMatching(target).workArea;win.setPosition(Math.max(area.x,Math.min(target.x,area.x+area.width-b.width)),Math.max(area.y,Math.min(target.y,area.y+area.height-foot(b.height))));}
  else if(name==='smaller'||name==='bigger'){size=Math.max(160,Math.min(720,size+(name==='bigger'?20:-20)));resize();persist();publish();}
  else if(name==='top'){pref.top=!!value;win.setAlwaysOnTop(pref.top);save();publish();}
  else if(name==='hide'){pref.enabled=false;detach();walkPlan=null;win.hide();save();publish();}
  else if(name==='open'&&typeof value==='string'&&summarizePetState(state).sessions.some(s=>(s.sessionKey||s.key)===value))openSession(value);
 });
 ensure();
 powerMonitor?.on('lock-screen',lock);powerMonitor?.on('unlock-screen',unlock);
 const monitor=require('./pet-focus.cjs')(v=>{fullscreen=v;visibility();},geometry);
 const tick=setInterval(()=>{sample();publish();},1000);tick.unref();
 return {openSettings,beat(v){if(Date.now()>=quietUntil&&musicPlaying&&pref.rhythm!==false&&!hidden()&&pref.enabled!==false)signal("beat",v);},music(playing,heart,song){
  if(enabled()&&pref.rhythm!==false&&typeof song==='string')signal('song',song.slice(0,60));
  if(playing&&!musicPlaying)count("music");
  musicPlaying=playing;
  if(Date.now()>=quietUntil&&heart&&pref.enabled!==false)heartSerial++;
  publish();
 },bridgeOptions(active=false){
   const result={deviceId:pref.deviceId,platform:"windows",follow:follow(),active,enabled:enabled(),share:!!pref.share,counts};counts={};return result;
 },event(e){
  if(e.type==='pet-health'){health.set(e.key,e.ok?Date.now():0);return;}
  if(e.type==='connection')health.clear();
  if(e.type==='connection'&&!e.connected){bridgeSession='';counts={};}
  if(e.type==='bridge-session'){health.clear();bridgeSession=e.sessionKey;counts={};publish();return;}
  if(e.type==='expression'){
   const x=e.value;
   const now=Date.now();
   for(const [id,until] of delivered)if(until<=now)delivered.delete(id);
   if(!enabled()||!x?.id||(!follow().includes(x.sessionKey)&&(!bridgeSession||x.sessionKey!==bridgeSession))||!(x.until>now)||delivered.has(x.id)||!win||win.isDestroyed()||!summarizePetState(state).sessions.some(s=>s.sessionKey===x.sessionKey))return;
   delivered.set(x.id,now+60000);
   win.webContents.send('pet:expression',x);return;
  }
  if(e.type==='notice')notice=String(e.message||'');else {if(e.type==='connection')notice='';applyPetEvent(state,e);}if(!canWalk())walkPlan=null;gameStop?.pause(!!summarizePetState(state).activeAgents);publish();},show(){ensure();pref.enabled=true;if(!hidden())win.showInactive();save();},stop(){stopped=true;detach();monitor();powerMonitor?.off("lock-screen",lock);powerMonitor?.off("unlock-screen",unlock);if(gallery&&!gallery.isDestroyed())gallery.destroy();clearInterval(tick);clearTimeout(timer);persist();ipcMain.removeHandler('pet:command');ipcMain.removeHandler('pet:settings');if(settingsWin&&!settingsWin.isDestroyed())settingsWin.destroy();if(win&&!win.isDestroyed())win.destroy();}};
}
module.exports={createPetWindow};
