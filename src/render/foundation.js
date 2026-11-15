// Cached with the artwork. Contact and entrance wear remain beneath the painted facade.
export function paintFoundation(ctx,size,foot){
 for(const [x,y,rx,ry,color,alpha] of [[0,foot*.35,size*29,size*12,'119,97,65',.16],[2,foot*.6,size*25,size*7,'35,31,24',.20],[0,foot+1,size*7,5,'153,123,78',.24]]){
  ctx.save();ctx.translate(x,y);ctx.scale(rx,ry);const g=ctx.createRadialGradient(0,0,.15,0,0,1);
  g.addColorStop(0,`rgba(${color},${alpha})`);g.addColorStop(.65,`rgba(${color},${alpha*.45})`);g.addColorStop(1,`rgba(${color},0)`);
  ctx.fillStyle=g;ctx.fillRect(-1,-1,2,2);ctx.restore();
 }
}
