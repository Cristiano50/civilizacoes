// Compact concrete aprons in world coordinates. Only used on clipped dry ground.
export function paintConcreteApron(ctx,size,variant=0){
 if(size<.8){ctx.save();ctx.fillStyle='rgba(171,172,158,.8)';ctx.beginPath();ctx.moveTo(0,-size*16);ctx.lineTo(size*32,0);ctx.lineTo(0,size*16);ctx.lineTo(-size*32,0);ctx.closePath();ctx.fill();ctx.restore();return;}
 ctx.save();ctx.transform(32,16,-32,16,0,0);
 const h=size/2,step=.5;
 ctx.fillStyle='rgba(57,60,52,.18)';ctx.fillRect(-h+.025,-h+.025,size,size);
 ctx.fillStyle=['#a4a395','#aaa99d','#a0a195','#aeac9d'][variant%4];ctx.fillRect(-h,-h,size,size);
 ctx.strokeStyle='rgba(70,74,68,.26)';ctx.lineWidth=.012;
 for(let n=-h+step;n<h;n+=step){ctx.beginPath();ctx.moveTo(n,-h);ctx.lineTo(n,h);ctx.moveTo(-h,n);ctx.lineTo(h,n);ctx.stroke();}
 ctx.strokeStyle='rgba(233,228,206,.24)';ctx.lineWidth=.015;ctx.strokeRect(-h,-h,size,size);
 // Worn slab edges and short hairline cracks integrate the apron with painted soil.
 ctx.lineWidth=.012;ctx.strokeStyle='rgba(82,75,59,.24)';
 for(let j=0;j<Math.ceil(size*5);j++){const n=Math.sin(j*29+variant*7)*437.3,t=n-Math.floor(n),a=-h+t*size,side=j%4;
  ctx.save();ctx.rotate(side*Math.PI/2);ctx.fillStyle='rgba(139,126,96,.28)';ctx.beginPath();ctx.moveTo(a,h);ctx.lineTo(a+.065,h-.025-t*.035);ctx.lineTo(a+.11,h);ctx.fill();
  if(j%3===0){ctx.beginPath();ctx.moveTo(a,h);ctx.lineTo(a+.025,h-.11);ctx.lineTo(a-.035,h-.18);ctx.stroke();}ctx.restore();}

 // Fine brush mottling, stable across cache rebuilds.
 for(let j=0;j<Math.ceil(size*size*12);j++){const u=Math.sin(j*37.3+variant*11)*43758.5,v=Math.sin(j*19.7+variant*7)*21841.3;
  ctx.fillStyle=j%2?'rgba(72,77,69,.075)':'rgba(245,236,210,.10)';ctx.fillRect(-h+(u-Math.floor(u))*size,-h+(v-Math.floor(v))*size,.05,.025);}
 ctx.restore();
}
