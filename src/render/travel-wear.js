// Presentation-only footprints follow real workers; never creates a passable road.
export class TravelWear {
 constructor(){this.game=null;this.tick=-1;this.last=new Map();this.segments=[];}
 draw(ctx,cam,dpr,g,list,pid=1,revealAll=false){
  if(this.game!==g){this.game=g;this.tick=-1;this.last.clear();this.segments=[];}
  if(this.tick!==g.s.tick){
   this.tick=g.s.tick;const seen=new Set();
   for(const it of list){const e=it.e;if(e?.kind!=='unit'||e.type!=='worker'||e.ship)continue;
    seen.add(e.id);const p={x:e.x,y:e.y},old=this.last.get(e.id);this.last.set(e.id,p);
    if(!old)continue;const dist=Math.hypot(p.x-old.x,p.y-old.y);if(dist<.06||dist>.8)continue;
    const m=g.s.map,cell=(x,y)=>m.terrain[Math.floor(y)*m.w+Math.floor(x)],land=v=>v===0||v===4||v===5;
    if(!land(cell(old.x,old.y))||!land(cell(p.x,p.y)))continue;
    this.segments.push({a:old,b:p,at:g.s.tick});
   }
   for(const id of this.last.keys())if(!seen.has(id))this.last.delete(id);
   this.segments=this.segments.filter(s=>g.s.tick-s.at<1800).slice(-480);
  }
  ctx.save();ctx.setTransform(dpr,0,0,dpr,0,0);ctx.lineCap='round';
  const m=g.s.map,me=g.s.players[pid];
  for(const s of this.segments){
   // Visibility is checked again: remembered tracks must not expose fogged movement.
   const i=Math.floor(s.b.y)*m.w+Math.floor(s.b.x);if(!revealAll&&me&&!me.visible[i])continue;
   const a=cam.toScreen(s.a.x,s.a.y),b=cam.toScreen(s.b.x,s.b.y);if(b.x<0||b.y<0||b.x>cam.w||b.y>cam.h)continue;
   ctx.strokeStyle='rgba(111,88,53,.13)';ctx.lineWidth=3*cam.zoom;ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();
  }ctx.restore();
 }
}
