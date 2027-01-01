'use strict';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
// The 640x360 clips leave 30 transparent rows below the feet.
// When held, the sprite scales to .9 around a pivot at 18% of its height.
function foot(height,held=false){
 return Math.round(height*(held ? .18+.9*(330/360-.18) : 330/360));
}
function perch(b,a,r,offset,baseline=b.height){
 if(!r||r.width<100)return null;
 const y=r.y-baseline;
 const cx=r.x+clamp(offset,30,r.width-30);
 if(y<a.y-Math.round((b.height-baseline)*1.3)||r.y>a.y+a.height||cx<a.x||cx>a.x+a.width)return null;
 const x=clamp(cx-b.width/2,a.x,a.x+a.width-b.width);
 if(x+b.width/2<r.x||x+b.width/2>r.x+r.width)return null;
 return {x:Math.round(x),y:Math.round(y)};
}
function fall(t,d){
 if(t>=1)return d;
 if(t<.76)return d*(t/.76)**2;
 const u=(t-.76)/.24;
 return d-Math.min(34,d*.12)*4*u*(1-u);
}
function bounce(p,w,h,dt){
 p.vy+=1550*dt;
 p.x+=p.vx*dt;p.y+=p.vy*dt;
 if(p.x<0||p.x>w){p.x=clamp(p.x,0,w);p.vx*=-.76;}
 if(p.y<0){p.y=0;p.vy=Math.abs(p.vy)*.7;}
 if(p.y>=h){p.y=h;p.vy=-Math.abs(p.vy)*.57;p.vx*=.86;}
}
module.exports={foot,perch,fall,bounce,clamp};
