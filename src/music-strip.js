'use strict';
const get=id=>document.getElementById(id);
function render({theme={},playing,busy,expanded,error,liked,canLike}){
  document.body.classList.toggle("immersive",!!expanded);
  for(const key of ['foreground','hover']){
    if(theme[key])document.documentElement.style.setProperty(key==='foreground'?'--fg':'--hover',theme[key]);
  }
  const panel=get('panel');
  panel.setAttribute('aria-expanded',String(!!expanded));
  panel.title=expanded?'收起音乐空间':'展开音乐空间';
  panel.setAttribute('aria-label',panel.title);
  get('strip').dataset.error=String(!!error);
  get('toggle').textContent=playing?'Ⅱ':'▶';
  get('like').textContent=liked?'♥':'♡';
  get('like').setAttribute('aria-pressed',String(!!liked));
  for(const id of ['like','toggle','next']){
    const button=get(id);
    button.disabled=!!busy||(id==='like'&&!canLike);
    if(id==='next')continue;
    button.title=id==='like'?(liked?'取消喜欢':'喜欢'):(playing?'暂停':'播放');
    button.setAttribute('aria-label',button.title);
  }
}
for(const id of ['panel','toggle','like','next']){
  get(id).onclick=()=>window.music.command(id).catch(()=>{get('strip').dataset.error='true';});
}
document.addEventListener('keydown',event=>{
  if(event.key==='Escape'&&get('panel').getAttribute('aria-expanded')==='true')get('panel').click();
});
let received=false;
window.music.onState(state=>{received=true;render(state);});
window.music.command('initial').then(state=>{if(!received)render(state);});
