const {ipcRenderer}=require('electron');
let active=false;
const send=name=>ipcRenderer.send('pet:ball',name);
window.onpointerdown=e=>{
 if(e.button!==0)return send('end');
 document.body.setPointerCapture(e.pointerId);active=true;send('hold');
};
window.onpointermove=()=>{if(active)send('drag');};
window.onpointerup=()=>{if(active)send('throw');active=false;};
window.onpointercancel=()=>send('end');
