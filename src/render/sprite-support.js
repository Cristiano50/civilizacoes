// Measured once while loading an atlas; no pixel reads during animation.
export function measureSupport(data,width,c){
 const mid=(c.l+c.r)/2, groups=[{sum:0,n:0,y:c.t},{sum:0,n:0,y:c.t}];
 const start=Math.max(c.t,Math.floor(c.b-(c.b-c.t)*.12));
 let first=c.t,max=0,rows=[];
 for(let y=c.t;y<=c.b;y++){let count=0;for(let x=c.l;x<=c.r;x++)if(data[((c.sy+y)*width+c.sx+x)*4+3]>160){count++;if(y>=start){const g=groups[x>mid?1:0];g.sum+=x;g.n++;g.y=Math.max(g.y,y);}}rows.push(count);max=Math.max(max,count);}
 const index=rows.findIndex(n=>n>=Math.max(3,max*.24));if(index>=0)first=c.t+index;
 const points=groups.filter(g=>g.n).map(g=>({x:g.sum/g.n,y:g.y}));
 return {points,center:groups.reduce((s,g)=>s+g.sum,0)/(groups.reduce((s,g)=>s+g.n,0)||1),top:first};
}
export function paintSpriteSupport(ctx,c,k,left,top,fallen=false){
 if(!c.support?.points.length)return;
 ctx.save();
 const points=fallen?[{x:c.support.center,y:c.b}]:c.support.points;
 for(const p of points){
  const x=left+(p.x-c.l)*k,y=top+(p.y-c.t+1)*k+.25,rx=fallen?Math.min(15,(c.r-c.l)*k*.25):2.15,ry=fallen?1.7:.8;
  const g=ctx.createRadialGradient(x,y,0,x,y,rx);g.addColorStop(0,'rgba(29,27,20,.26)');g.addColorStop(1,'rgba(29,27,20,0)');
  ctx.fillStyle=g;ctx.translate(x,y);ctx.scale(1,ry/rx);ctx.beginPath();ctx.arc(0,0,rx,0,Math.PI*2);ctx.fill();ctx.scale(1,rx/ry);ctx.translate(-x,-y);
 }
 ctx.restore();
}

