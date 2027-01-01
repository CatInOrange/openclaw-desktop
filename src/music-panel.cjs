'use strict';
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {MusicController} = require('./music-controller.cjs');
const {createMusicApi, createMusicVault} = require('./music-api.cjs');
function musicBounds(width, expanded, platform, fullscreen, qr = false, height) {
  if(expanded && height){
    const y=platform!=='win32'&&!fullscreen?32:0;
    return {x:0,y,width,height:Math.max(1,height-y)};
  }
  const controls = platform === 'win32' && !fullscreen ? 144 : 0;
  const panelWidth = expanded ? 320 : 152;
  return {x:Math.max(0,width-controls-panelWidth),y:platform !== 'win32' && !fullscreen ? 32 : 0,width:panelWidth,height:expanded?(qr?520:280):48};
}
function createMusicPanel({app, win, WebContentsView, ipcMain, safeStorage, onMusic, onBeat, platform = process.platform}) {
  const url = pathToFileURL(path.join(__dirname,'music.html')).href;
  const stripUrl=pathToFileURL(path.join(__dirname,'music-strip.html')).href;
  function makeView(){
  const view = new WebContentsView({webPreferences:{preload:path.join(__dirname,'music-preload.cjs'),nodeIntegration:false,contextIsolation:true,sandbox:true,backgroundThrottling:false,partition:'music-player',autoplayPolicy:'no-user-gesture-required'}});
  view.setBackgroundColor('#00000000'); win.contentView.addChildView(view); view.setVisible(false);
  const wc = view.webContents;
  wc.setWindowOpenHandler(()=>({action:'deny'}));
  wc.on('will-navigate',event=>event.preventDefault());
  wc.session?.setPermissionRequestHandler((_wc,_permission,callback)=>callback(false));
  wc.session?.setPermissionCheckHandler(()=>false);
  return view;
  }
  const strip=makeView(), bar=strip.webContents;
  const view=makeView(), wc=view.webContents;
  win.contentView.addChildView(strip);
  function stripState(state){
    return {theme,expanded:state.expanded,playing:state.playing,busy:state.busy,
      error:!!state.message&&!state.playing,liked:!!state.track?.liked,canLike:!!state.track&&state.authenticated};
  }
  let rhythm=false;
  let backend, stopped=false, visible=false, theme={}, current={};
  const api = {call:(...args)=>(backend ||= createMusicApi(path.join(app.getPath('userData'),'music-runtime'))).call(...args),stop:()=>backend?.stop()};
  const controller = new MusicController({api,vault:createMusicVault(app.getPath('userData'),safeStorage),onChange:state=>{
    const heart=state.track?.liked===true && current.track?.liked===false && current.track.id===state.track.id;
    const song=state.playing&&state.track?.id!==current.track?.id?state.track?.name:null;
    if(heart || current.playing!==state.playing || song){
      if(song)onMusic?.(true,heart,song);
      else onMusic?.(!!state.playing,heart);
    }
    current=state; layout();
    renderState(state);
  }});
  function renderState(state){
    if(!stopped&&!wc.isDestroyed()&&!win.isDestroyed())
      wc.send('music:state',{...state,theme,rhythm,backgrounded:!visible||win.isMinimized()||!win.isVisible()});
  }
  const lifecycle=['minimize','restore','hide','show'];
  const refreshWindow=()=>renderState(controller.state);
  for(const event of lifecycle)win.on(event,refreshWindow);
  function layout() {
    if(stopped || win.isDestroyed()) return;
    strip.setBounds(musicBounds(win.getContentSize()[0],false,platform,win.isFullScreen()));
    strip.setVisible(visible);
    if(!bar.isDestroyed()) bar.send('music:state',stripState(current));
    if(current.expanded) view.setBounds(musicBounds(win.getContentSize()[0],Boolean(current.expanded),platform,win.isFullScreen(),Boolean(current.qr),win.getContentSize()[1]));
    view.setVisible(visible && !!current.expanded);
  }
  const actions = new Set(['panel','toggle','next','like','login','logout','ended','failed','playing','blocked']);
  ipcMain.handle('music:command',(event,action,token)=>{
    if(event.sender===bar && event.senderFrame===bar.mainFrame && event.senderFrame.url===stripUrl){
      if(action==='initial')return stripState(controller.state);
      if(!['panel','toggle','like','next'].includes(action))throw new Error('Unsupported music action');
      return controller.command(action);
    }
    if(event.sender!==wc || event.senderFrame!==wc.mainFrame || event.senderFrame.url!==url) throw new Error('Untrusted sender');
    if(action==='beat'){
      if(current.playing&&rhythm&&Number.isFinite(token)&&token>0&&token<=1)onBeat?.(token);
      return;
    }
    if(action === 'initial') return {...controller.state,theme,rhythm};
    if(action==='fullscreen' && current.expanded){win.setFullScreen(!win.isFullScreen());return;}
    if(action==='lyrics'){
      const id=current.track?.id;
      if(!id || token!==current.token || !current.expanded) return '';
      return api.call('lyric',{id}).then(body=>String(body?.lrc?.lyric||'').slice(0,120000)).catch(()=>'');
    }
    if(!actions.has(action)) throw new Error('Unsupported music action');
    if(['ended','failed','playing','blocked'].includes(action) && !Number.isSafeInteger(token)) return;
    return controller.command(action,token);
  });
  wc.on('render-process-gone',()=>{controller.emit({playing:false,message:'音乐界面已恢复，点击播放继续。'}); if(!stopped) void wc.loadURL(url).catch(()=>{});});
  const loadStrip=()=>{if(!stopped)void bar.loadURL(stripUrl).catch(()=>{});};
  bar.on('render-process-gone',loadStrip);
  loadStrip();
  void wc.loadURL(url).catch(()=>{});
  return {
    open(){if(!controller.state.expanded)void controller.command('panel');},
    rhythm(value){if(value!==rhythm){rhythm=value;renderState(controller.state);}},
    update(next) {visible = next.visible;theme=next.theme;layout(); renderState(controller.state);},
    raise() {if(!stopped){win.contentView.addChildView(view);win.contentView.addChildView(strip);}},
    stop() {stopped=true;for(const event of lifecycle)win.off(event,refreshWindow);controller.stop();if(!bar.isDestroyed())bar.close();if(!wc.isDestroyed()) wc.close();},
  };
}
module.exports={createMusicPanel,musicBounds};
