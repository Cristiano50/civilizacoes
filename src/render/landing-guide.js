import {landingGroupPreview,landingGroupText} from './landing-group.js';
import {TERRAIN} from '../core/constants.js';
export function landingPreview(g,x,y,pid,ship){return ship?.cargo?.length?landingGroupPreview(g,x,y,pid,[ship])[0]:{state:'invalid'};}
export function drawLandingGuide(r,g,view){
 if(view.mode!=='land'||!view.pointer||view.pointer.inside===false)return;
 const ships=[...view.selection].map(id=>g.s.entities.get(id)).filter(e=>e?.owner===view.pid&&e.ship&&e.cargo?.length);if(!ships.length)return;
 const pos=r.cam.toWorld(view.pointer.x,view.pointer.y),x=Math.floor(pos.x),y=Math.floor(pos.y),key=[x,y,...ships.flatMap(s=>[s.id,Math.floor(s.x),Math.floor(s.y),s.cargo.length]),Math.floor(g.s.tick/3),g.s.map.occVersion,g.s.map.flood].join(':');
 if(r.landingGame!==g||r.landingKey!==key){r.landingGame=g;r.landingKey=key;r.landingResult=landingGroupPreview(g,x,y,view.pid,ships);}
 const results=r.landingResult,c=r.ctx,z=r.cam.zoom,at=r.cam.toScreen(x+.5,y+.5),en=view.lang==='en';
 c.save();c.setTransform(r.dpr,0,0,r.dpr,0,0);c.lineWidth=1.6;c.font='bold 11px sans-serif';
 results.forEach((p,i)=>{
  c.strokeStyle=p.state==='valid'?'#9de3b6':p.state==='unknown'?'#efcf88':'#ed9d89';
  const origin=r.cam.toScreen(ships[i].x,ships[i].y),label=(i+1)+(p.state==='valid'?' ✓':p.state==='invalid'?' ×':' ?');
  c.fillStyle='#211f19e8';c.fillRect(origin.x-14,origin.y+12*z,32,17);c.fillStyle=c.strokeStyle;c.fillText(label,origin.x-10,origin.y+12*z+12);
  if(p.state!=='valid')return;
  const a=r.cam.toScreen(p.water.x+.5,p.water.y+.5),b=r.cam.toScreen(p.shore.x+.5,p.shore.y+.5);c.setLineDash([4,4]);c.beginPath();c.moveTo(a.x,a.y);c.lineTo(b.x,b.y);c.stroke();c.setLineDash([]);c.beginPath();c.ellipse(a.x,a.y,12*z,6*z,0,0,Math.PI*2);c.stroke();c.strokeRect(b.x-4*z,b.y-4*z,8*z,8*z);c.fillText(String(i+1),a.x+12*z,a.y);
 });
 const text=landingGroupText(results,en);c.font='12px sans-serif';const w=c.measureText(text).width+16,tx=Math.max(4,Math.min(r.cam.w-w-4,at.x-w/2)),ty=Math.max(18,at.y-30);c.fillStyle='#211f19ed';c.fillRect(tx,ty-16,w,22);c.fillStyle='#efdfb5';c.fillText(text,tx+8,ty);c.restore();
}
export function drawCoastalAccess(r,g,view){
 if(!g.data.scenarios[g.s.scenarioId].navy||g.s.map.flood)return;
 if(![...view.selection].some(id=>g.s.entities.get(id)?.kind==='unit'))return;
 const m=g.s.map,c=r.ctx,z=r.cam.zoom;c.save();c.setTransform(r.dpr,0,0,r.dpr,0,0);c.strokeStyle='#e8d59f';c.lineWidth=1.2;c.setLineDash([3,3]);
 for(let i=0;i<m.terrain.length;i++)if(m.terrain[i]===TERRAIN.FORD&&(view.revealAll||g.s.players[view.pid].visible[i])){const p=r.cam.toScreen(i%m.w+.5,Math.floor(i/m.w)+.5);if(p.x<0||p.y<0||p.x>r.cam.w||p.y>r.cam.h)continue;c.beginPath();c.ellipse(p.x,p.y,12*z,5*z,0,0,Math.PI*2);c.stroke();}c.restore();
}
