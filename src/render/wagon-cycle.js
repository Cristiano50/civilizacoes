export function wagonWalkPose(s,distance){const delta=Math.max(0,distance-(s.wagonDistance??distance));s.wagonDistance=distance;s.wagonPhase=((s.wagonPhase||0)+delta/1.1)%1;return Math.floor(s.wagonPhase*12);}
export function wagonWreckPose(age){const k=Math.max(0,Math.min(1,age/650));return {live:1-k,wreck:k,sink:k*k*4,tilt:Math.sin(k*Math.PI)*.07};}
// Destroços no chão, sem animais, tripulação ou marcador de unidade viva.
export function paintWagonWreck(ctx,o){
  const a=o.dir*Math.PI/4,px=(x,y)=>({x:Math.cos(a)*x-Math.sin(a)*y,y:(Math.sin(a)*x+Math.cos(a)*y)*.5});
  ctx.save();ctx.fillStyle='rgba(28,19,10,.25)';ctx.beginPath();ctx.ellipse(0,2,26,10,0,0,Math.PI*2);ctx.fill();
  const board=(x,y,w,h,color)=>{const pts=[[x,y],[x+w,y],[x+w,y+h],[x,y+h]].map(p=>px(...p));ctx.beginPath();pts.forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));ctx.closePath();const grad=ctx.createLinearGradient(pts[0].x,pts[0].y-1,pts[2].x,pts[2].y+2);grad.addColorStop(0,color);grad.addColorStop(1,'#59452e');ctx.fillStyle=grad;ctx.fill();ctx.strokeStyle='#493825';ctx.lineWidth=.35;ctx.stroke();const a=px(x+.5,y+h*.35),b=px(x+w-.5,y+h*.35);ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.strokeStyle='rgba(223,192,137,.3)';ctx.lineWidth=.25;ctx.stroke();};
  for(let i=0;i<5;i++)board(-15,i*3-7,27,2.5,i%2?'#956c40':'#ac8150');
  board(-13,-10,19,3,'#654328');board(-3,9,25,2,'#aa7b45');board(9,-5,19,1.5,'#c19a62');
  board(-10,-6,8,5,o.faction==='umma'?'#864c39':'#526c84');
  for(const [x,y,r] of [[-17,8,7],[16,-8,6]]){const p=px(x,y);ctx.beginPath();ctx.ellipse(p.x,p.y+1,r,r*.6,-.3,0,Math.PI*2);ctx.fillStyle='#493321';ctx.fill();ctx.beginPath();ctx.ellipse(p.x,p.y,r,r*.6,-.3,0,Math.PI*2);const grad=ctx.createRadialGradient(p.x-2,p.y-2,1,p.x,p.y,r);grad.addColorStop(0,'#af8853');grad.addColorStop(1,'#62482e');ctx.fillStyle=grad;ctx.fill();ctx.strokeStyle='#a88a59';ctx.lineWidth=.55;ctx.stroke();for(let j=-1;j<=1;j++){ctx.beginPath();ctx.moveTo(p.x-r*.7,p.y+j*1.2-r*.2);ctx.lineTo(p.x+r*.7,p.y+j*1.2+r*.2);ctx.strokeStyle='rgba(48,34,22,.6)';ctx.lineWidth=.35;ctx.stroke();}ctx.beginPath();ctx.ellipse(p.x,p.y,1.5,1,0,0,Math.PI*2);ctx.fillStyle='#ac8b56';ctx.fill();}
  for(let i=0;i<5;i++)board(-24+i*10,13+(i%2)*3,4,1,'#a37848');ctx.restore();
}
