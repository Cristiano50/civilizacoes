// Geometria visual comum ao trilho e ao comboio; não modifica a rota da simulação.
export const TRAIN_SCALE=1.5;
export const RAIL_GAUGE = 4.5*TRAIN_SCALE / (32 * Math.SQRT2);
export function railCurve(a,c,b,n=24){
 const pts=[];
 for(let i=0;i<=n;i++){const t=i/n,s=1-t,dx=2*s*(c[0]-a[0])+2*t*(b[0]-c[0]),dy=2*s*(c[1]-a[1])+2*t*(b[1]-c[1]),L=Math.hypot(dx,dy)||1;
  pts.push([s*s*a[0]+2*s*t*c[0]+t*t*b[0],s*s*a[1]+2*s*t*c[1]+t*t*b[1],dx/L,dy/L]);
 }return pts;
}

// Widths follow the same gauge as wheel centers, including bridge clearance.
export const RAIL_SLEEPER=RAIL_GAUGE+.08;
export const RAIL_BED=RAIL_GAUGE+.14;
export const RAIL_DECK=RAIL_GAUGE+.24;
