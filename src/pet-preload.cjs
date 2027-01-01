'use strict';
const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('pet',Object.freeze({
  command:(name,value)=>ipcRenderer.invoke('pet:command',name,value),
  onMotion:fn=>ipcRenderer.on('pet:motion',(_e,name,value)=>fn(name,value)),
  onExpression:fn=>ipcRenderer.on('pet:expression',(_e,x)=>fn(x)),
  onState:fn=>{ipcRenderer.on('pet:state',(_e,state)=>fn(state));ipcRenderer.invoke('pet:command','initial');},
}));
