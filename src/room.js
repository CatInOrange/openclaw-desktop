'use strict';
function parseLines(raw) {
  const offset=Number(raw.match(/\[offset:([+-]?\d+)\]/i)?.[1]||0)/1000;
  const rows=[];
  for(const line of raw.split('\n')){
    const text=line.slice(line.lastIndexOf(']')+1).trim();
    if(!text) continue;
    for(const [,m,s] of line.matchAll(/\[(\d+):(\d{1,2}(?:\.\d+)?)\]/g)){
      rows.push({time:Math.max(0,60*Number(m)+Number(s)-offset),text});
      if(rows.length>=2000)break;
    }
    if(rows.length>=2000)break;
  }
  return rows.sort((a,b)=>a.time-b.time);
}
if(typeof window==='undefined') module.exports={parseLines};
else {
  const el=id=>document.getElementById(id);
  const films=[...document.querySelectorAll('#scene video')];
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  function refreshFilms(){
    const open=document.body.classList.contains('open')&&!document.hidden&&!reduced.matches;
    const selected=Number(document.body.classList.contains('bamboo'));
    films.forEach((film,i)=>{
      if(!open||i!==selected){
        film.pause();
        film.classList.remove('visible');
      }else if(film.paused&&!film.error){
        film.muted=true;
        film.play().catch(()=>{if(film.paused)film.classList.remove('visible');});
      }
    });
  }
  for(const film of films){
    film.onplaying=()=>{if(!film.paused)film.classList.add('visible');};
    film.onerror=()=>film.classList.remove('visible');
  }
  document.addEventListener('visibilitychange',refreshFilms);
  reduced.addEventListener('change',refreshFilms);
  let media,rows=[],active=-2,request=0,loaded=false;
  const clock=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0');
  function sync(){
    if(el('card').hidden||!media)return;
    const duration=Number.isFinite(media.duration)?media.duration:0;
    const now=media.currentTime||0;
    el('seek').max=duration;
    el('seek').value=now;
    el('seek').disabled=!duration;
    el('elapsed').textContent=clock(now);
    el('total').textContent=clock(duration);
    const index=rows.findLastIndex(row=>row.time<=now);
    if(index===active)return;
    active=index;
    for(const button of el('lines').children){
      const delta=Number(button.dataset.index)-index;
      button.dataset.distance=String(Math.min(3,Math.abs(delta)));
      button.style.transform='translateY('+delta*8+'vh) scale('+(delta?0.82:1)+')';
      button.tabIndex=Math.abs(delta)<3?0:-1;
    }
  }
  function display(raw){
    rows=parseLines(raw);active=-2;
    const lines=el('lines');
    lines.replaceChildren();
    if(!rows.length)lines.textContent='暂无同步歌词';
    rows.forEach(({time,text},i)=>{
      const b=document.createElement('button');
      b.dataset.index=i;b.textContent=text;b.title=text;
      b.onclick=()=>{media.currentTime=time;sync();};
      lines.append(b);
    });
    sync();
  }
  window.updateRoom=(state,audio)=>{
    const visible=state.expanded&&!state.backgrounded;
    window.updateSpectrum?.(audio,visible && state.playing,state.rhythm && state.playing);
    if(state.expanded && !document.body.classList.contains('open'))wake();
    if(media!==audio){
      media=audio;request++;loaded=false;rows=[];active=-2;el('lines').replaceChildren();
      audio.ontimeupdate=audio.onloadedmetadata=sync;
    }
    document.body.classList.toggle('open',!!visible);
    document.body.classList.toggle('running',!!state.playing);
    refreshFilms();
    if(!state.expanded)return;
    sync();
    if(state.track&&!loaded){
      loaded=true;
      const id=++request;
      window.music.command('lyrics',state.token).catch(()=>'').then(raw=>{
        if(id===request)display(raw||'');
      });
    }
  };
  el('seek').onpointermove=e=>{
    const box=e.target.getBoundingClientRect();
    e.target.title=clock(Number(e.target.max)*Math.max(0,Math.min(1,(e.clientX-box.left)/box.width)));
  };
  el('seek').oninput=e=>{media.currentTime=Number(e.target.value);sync();};
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!el('card').hidden)el('panel').click();});
  el('switchScene').onclick=()=>{
    const bamboo=document.body.classList.toggle('bamboo');
    refreshFilms();
    el('switchScene').textContent=bamboo?'竹影午眠 ⇄':'午后琴房 ⇄';
  };
}
let idleTimer;
function wake(){
  clearTimeout(idleTimer);
  document.body.classList.remove('idle');
  idleTimer=setTimeout(()=>document.body.classList.add('idle'),3000);
}
if(typeof window!=='undefined'){
  for(const event of ['pointermove','pointerdown','keydown'])document.addEventListener(event,wake);
  document.addEventListener('dblclick',event=>{
    if(event.target.closest('#scene,#glow,#disc'))void window.music.command('fullscreen');
  });
}
