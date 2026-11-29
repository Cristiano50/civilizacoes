// Cached with the artwork. Contact and entrance wear remain beneath the painted facade.
export function paintFoundation(ctx,size,foot){
 for(const [x,y,rx,ry,color,alpha] of [[0,foot*.35,size*29,size*12,'119,97,65',.16],[2,foot*.6,size*25,size*7,'35,31,24',.20],[0,foot+1,size*7,5,'153,123,78',.24]]){
  ctx.save();ctx.translate(x,y);ctx.scale(rx,ry);const g=ctx.createRadialGradient(0,0,.15,0,0,1);
  g.addColorStop(0,`rgba(${color},${alpha})`);g.addColorStop(.65,`rgba(${color},${alpha*.45})`);g.addColorStop(1,`rgba(${color},0)`);
  ctx.fillStyle=g;ctx.fillRect(-1,-1,2,2);ctx.restore();
 }
}

// Broken entrance wear, cached with the building sprite, not repainted every frame.
export function paintEntranceWear(ctx,size,foot){
 ctx.save();ctx.lineCap='round';
 for(let i=0;i<7;i++){
  const x=(i-3)*size*3.1,y=foot-3+Math.sin(i*2.3)*1.7;
  ctx.strokeStyle=i%2?'rgba(177,150,103,.19)':'rgba(91,73,45,.12)';ctx.lineWidth=1.2+(i%3)*.65;
  ctx.beginPath();ctx.moveTo(x,y);ctx.quadraticCurveTo(x+size*1.5,y+2,x+size*3,y+4+(i%2));ctx.stroke();
 }
 ctx.restore();
}
