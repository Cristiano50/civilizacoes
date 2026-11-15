// Detalhes determinísticos, desenhados uma vez no cache da construção.
export function materialFace(ctx,points,kind='wood',lit=true){
 const [a,b,c,d=c]=points;
 const at=(u,v)=>({x:(a.x*(1-u)+b.x*u)*(1-v)+(d.x*(1-u)+c.x*u)*v,y:(a.y*(1-u)+b.y*u)*(1-v)+(d.y*(1-u)+c.y*u)*v});
 const cols=Math.max(2,Math.ceil(Math.hypot(b.x-a.x,b.y-a.y)/(kind==='wood'?16:9))),rows=Math.max(2,Math.ceil(Math.hypot(d.x-a.x,d.y-a.y)/(kind==='roof'?4:5)));
 ctx.save();ctx.lineWidth=.45;
 for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
  const q=[at(i/cols,j/rows),at((i+1)/cols,j/rows),at((i+1)/cols,(j+1)/rows),at(i/cols,(j+1)/rows)],f=(Math.sin(i*12.9+j*41.3)*43758.54)%1;
  ctx.fillStyle=f>0?`rgba(235,204,148,${.02+f*.055})`:`rgba(35,26,17,${.02-f*.04})`;ctx.beginPath();q.forEach((p,n)=>n?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));ctx.closePath();ctx.fill();
  ctx.strokeStyle=lit?'rgba(41,29,16,.2)':'rgba(29,21,13,.16)';ctx.beginPath();ctx.moveTo(q[0].x,q[0].y);ctx.lineTo(q[1].x,q[1].y);if(kind!=='wood')ctx.lineTo(q[2].x,q[2].y);ctx.stroke();
 }
 ctx.restore();
}
export function mooring(ctx,x,y){
 ctx.fillStyle='#453522';ctx.fillRect(x-2,y-6,4,10);ctx.fillStyle='#b39563';ctx.beginPath();ctx.ellipse(x,y-6,3,1.4,0,0,Math.PI*2);ctx.fill();
 ctx.strokeStyle='#c4aa78';ctx.lineWidth=.9;for(let i=0;i<3;i++){ctx.beginPath();ctx.ellipse(x+7,y+1,4-i*.8,1.8-i*.3,-.25,0,Math.PI*2);ctx.stroke();}
}
