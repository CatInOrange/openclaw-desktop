'use strict';
function spectrumLevel(data,index,rate){
  const fraction=Math.min(index,128-index)/64;
  const bin=Math.min(data.length-1,Math.round(55*200**fraction*2*data.length/rate));
  return (data[bin]/255)**2;
}
function onset(){
  let previous=0,base=0,last=-Infinity;
  return (data,rate,now)=>{
    let sum=0,n=0;
    for(let i=1;i<data.length;i++){
      const hz=i*rate/(2*data.length);
      if(hz>180)break;
      if(hz>=40){sum+=data[i]/255;n++;}
    }
    const v=sum/(n||1),delta=v-base,rise=v-previous;previous=v;
    base+=delta*.25;
    if(rise>.025&&v>.18&&delta>.075&&now-last>245){last=now;return Math.min(1,delta*3);}
    return 0;
  };
}
if(typeof window==='undefined')module.exports={spectrumLevel,onset};
else {
  const ring=document.getElementById('ring'), pen=ring.getContext('2d');
  const motion=matchMedia('(prefers-reduced-motion: reduce)');
  let pulse,beatTimer,media,enabled,stream,ctx,frame,last=0;
  function stop(){
    cancelAnimationFrame(frame);clearInterval(beatTimer);
    stream?.getTracks().forEach(t=>t.stop());
    stream=null;
    ctx?.close().catch(()=>{});ctx=null;
    ring.classList.remove('live');
  }
  function refresh(){
    stop();
    const paint=enabled&&pen&&!document.hidden;
    if((!paint&&!pulse)||motion.matches||!media||media.paused||media.readyState<2)return;
    try{
      // A separate analysis-only copy: never reroute, mute or reconnect playback.
      stream=media.captureStream();
      if(!stream.getAudioTracks().length)return stop();
      ctx=new AudioContext();
      const analyser=ctx.createAnalyser();
      ctx.createMediaStreamSource(stream).connect(analyser);
      analyser.fftSize=2048;analyser.smoothingTimeConstant=.75;
      const data=new Uint8Array(analyser.frequencyBinCount),levels=new Float32Array(128);
      const detect=onset();
      if(pulse)beatTimer=setInterval(()=>{
        analyser.getByteFrequencyData(data);
        const value=detect(data,ctx.sampleRate,performance.now());
        if(value)void window.music.command('beat',value).catch(()=>{});
      },50);
      if(!paint)return;
      const draw=now=>{
        frame=requestAnimationFrame(draw);
        if(now-last<33)return;
        last=now;
        analyser.getByteFrequencyData(data);
        pen.clearRect(0,0,800,800);
        pen.lineWidth=5;pen.lineCap='round';pen.strokeStyle='#fff6e6';
        pen.beginPath();
        let peak=0;
        for(let i=0;i<128;i++){
          const v=spectrumLevel(data,i,ctx.sampleRate);
          levels[i]+=(v-levels[i])*(v>levels[i]?.65:.18);
          peak=Math.max(peak,levels[i]);
          const x=Math.sin(i*Math.PI/64),y=Math.cos(i*Math.PI/64),r=328+64*levels[i];
          pen.moveTo(400+314*x,400+314*y);pen.lineTo(400+r*x,400+r*y);
        }
        pen.stroke();ring.classList.toggle('live',peak>.001);
      };
      frame=requestAnimationFrame(draw);
    }catch{stop();}
  }
  window.updateSpectrum=(audio,on,pet=false)=>{
    if(media===audio&&enabled===on&&pulse===pet)return;
    if(media!==audio){
      for(const name of ['playing','pause','emptied']){
        media?.removeEventListener(name,refresh);audio.addEventListener(name,refresh);
      }
    }
    media=audio;pulse=pet;enabled=on;refresh();
  };
  document.addEventListener('visibilitychange',refresh);
  motion.addEventListener('change',refresh);
}
