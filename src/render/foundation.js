// Cached with the artwork. Contact and entrance wear remain beneath the painted facade.
export function paintFoundation(ctx,size,foot){
 for(const [x,y,rx,ry,color,alpha] of [[0,foot*.35,size*29,size*12,'119,97,65',.16],[2,foot*.6,size*25,size*7,'35,31,24',.20],[0,foot+1,size*7,5,'153,123,78',.24]]){
  ctx.save();ctx.translate(x,y);ctx.scale(rx,ry);const g=ctx.createRadialGradient(0,0,.15,0,0,1);
  g.addColorStop(0,`rgba(${color},${alpha})`);g.addColorStop(.65,`rgba(${color},${alpha*.45})`);g.addColorStop(1,`rgba(${color},0)`);
  ctx.fillStyle=g;ctx.fillRect(-1,-1,2,2);ctx.restore();
 }
}

// Broken entrance wear, cached with the building sprite, not repainted every frame.
export function paintEntranceWear(ctx,size,foot,theme='',type=''){
 ctx.save();ctx.lineCap='round';
 const paved=['industrial','nihon'].includes(theme),seed=[...type].reduce((n,c)=>n+c.charCodeAt(0),0);
 const entrance=(type==='barracks'?.10:type==='storehouse'?-.08:0)*size*32;
 // A short apron ends inside the lot; paths outside it remain terrain-owned.
 const g=ctx.createRadialGradient(entrance,foot-1,1,entrance,foot-1,size*9);
 g.addColorStop(0,paved?'rgba(115,111,94,.27)':'rgba(151,116,68,.24)');g.addColorStop(1,'rgba(130,111,78,0)');
 ctx.save();ctx.translate(0,foot-1);ctx.scale(1,.3);ctx.translate(0,1-foot);ctx.fillStyle=g;ctx.fillRect(entrance-size*9,foot-1-size*9,size*18,size*18);ctx.restore();
 if(paved)for(let row=0;row<3;row++)for(let j=0;j<7;j++){
  const x=entrance+(j-3)*size*2.3+(row%2)*size,y=foot-3+row*1.9+Math.sin(j+seed)*.45;
  ctx.fillStyle=(j+row+seed)%3?'rgba(174,163,135,.24)':'rgba(81,79,65,.20)';ctx.fillRect(x,y,size*1.6,.8);
 }

 for(let i=0;i<7;i++){
  const x=(i-3)*size*3.1,y=foot-3+Math.sin(i*2.3)*1.7;
  ctx.strokeStyle=i%2?'rgba(177,150,103,.19)':'rgba(91,73,45,.12)';ctx.lineWidth=1.2+(i%3)*.65;
  ctx.beginPath();ctx.moveTo(x,y);ctx.quadraticCurveTo(x+size*1.5,y+2,x+size*3,y+4+(i%2));ctx.stroke();
 }
 // Short irregular earth and stone patches remain inside the sprite's ground margin.
 for(let i=0;i<18;i++){
  const t=i/17,x=(t-.5)*size*43,y=foot-4-Math.abs(t-.5)*size*7+Math.sin(i*2.4+seed)*2;
  ctx.fillStyle=i%3?'rgba(119,103,74,.20)':'rgba(207,188,143,.24)';
  ctx.beginPath();ctx.ellipse(x,y,.7+(i%4)*.35,.35+(i%3)*.18,0,0,Math.PI*2);ctx.fill();
 }
 ctx.restore();
}
