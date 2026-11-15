// Small reusable ground stamps; no full-map render target or simulation mutations.
import { TERRAIN } from '../core/constants.js';
import { currentSeason } from '../core/seasons.js';
import { rnd } from './terrain.js';

export class EnvironmentDetail {
  constructor() { this.stamps=new Map(); }
  stamp(kind, variant) {
    const key=kind+variant;
    if(this.stamps.has(key))return this.stamps.get(key);
    const c=document.createElement('canvas');c.width=128;c.height=64;
    const x=c.getContext('2d');
    x.translate(64,32);x.scale(1,.5);
    const grad=x.createRadialGradient(0,0,5,0,0,62);
    grad.addColorStop(0,kind==='dry'?'#cdb07b99':'#554f32aa');grad.addColorStop(1,'#00000000');
    x.fillStyle=grad;x.fillRect(-64,-64,128,128);
    for(let j=0;j<7;j++){
      const px=(rnd(j,variant,91)-.5)*86,py=(rnd(j,variant,92)-.5)*80;
      x.beginPath();
      if(kind==='dry'){
        x.strokeStyle='#6953399a';x.lineWidth=.8;
        x.moveTo(px-5,py-8);x.lineTo(px,py);x.lineTo(px+10,py+4);x.moveTo(px,py);x.lineTo(px-4,py+9);x.stroke();
        x.fillStyle='#dac18caa';x.fillRect(px+2,py+2,3,1);
      }else{
        x.fillStyle='#6a949599';x.ellipse(px,py,5+rnd(j,variant,93)*8,2+rnd(j,variant,94)*4,0,0,Math.PI*2);x.fill();
        x.strokeStyle='#b4b99b99';x.lineWidth=1;x.beginPath();x.moveTo(px-4,py+4);x.lineTo(px+5,py+4);x.stroke();
      }
    }
    this.stamps.set(key,c);return c;
  }
  draw(ctx,cam,g,R,me,reveal) {
    const se=currentSeason(g);if(!se)return;
    const dry=!!se.phase.dry,wet=!!g.s.map.flood;
    if(!dry&&!wet)return;
    const m=g.s.map,reach=se.kind.riverDist ?? g.data.seasons.flood.riverDist;
    // Fade in and out over 12 simulation seconds; pause freezes it.
    const fade=Math.min(1,se.phaseT/12,se.left/12),z=cam.zoom;
    ctx.save();ctx.globalAlpha=fade*(dry?(se.climate==='dry'?(se.streak>=2?1:.8):.45):.7);
    for(let y=R.y0;y<=R.y1;y++)for(let x=R.x0;x<=R.x1;x++){
      const i=y*m.w+x,t=m.terrain[i];
      if((t!==TERRAIN.PLAIN&&t!==TERRAIN.STEPPE)||(!reveal&&!me.explored[i]))continue;
      if(dry ? m.dist[i]<=3 || rnd(x,y,95)>(se.streak>=3?.8:se.streak===2?.68:.55) : (m.riverDist||m.dist)[i]>reach)continue;
      const p=cam.toScreen(x+.5,y+.5);
      if(p.x<-40*z||p.y<-20*z||p.x>cam.w+40*z||p.y>cam.h+20*z)continue;
      ctx.drawImage(this.stamp(dry?'dry':'wet',(x*3+y)%4),p.x-32*z,p.y-16*z,64*z,32*z);
    }
    ctx.restore();
  }
}
