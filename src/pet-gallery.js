'use strict';
const $=s=>document.querySelector(s);
const filter=$('select'), all=$('input'), list=$('nav'), player=$('video');
for(const group of new Set(['全部',...petCatalog.map(c=>c.group)]))filter.add(new Option(group,group));
function seen(c){return localStorage.getItem('pet.seen.'+c.id)==='1';}
let selected;
function preview(c){
 selected=c;
 player.src='../assets/pet/'+c.id+'.webm';
 $('h2').textContent=c.name;
 for(const b of list.children)b.setAttribute('aria-pressed',String(b.dataset.id===c.id));
}
function refresh(){
 $('output').textContent='已发现 '+petCatalog.filter(seen).length+' / '+petCatalog.length;
 list.replaceChildren();
 for(const c of petCatalog){
  if(filter.value!=='全部'&&filter.value!==c.group)continue;
  const b=document.createElement('button');
  b.dataset.id=c.id;
  b.disabled=!seen(c)&&!all.checked;
  b.textContent=b.disabled?'？？？':c.name;
  b.setAttribute('aria-pressed',String(c===selected));
  b.onclick=()=>preview(c);
  list.append(b);
 }
 if(!selected||(!all.checked&&!seen(selected)))preview(petCatalog[61]);
}
filter.onchange=all.onchange=refresh;
window.onstorage=window.onfocus=refresh;
refresh();
