// Superfícies fechadas em coordenadas locais (frente, lado, altura).
// Cada anel descreve altura normalizada, raios e deslocamento do centro.
function lathe(profile, segments, pleats = 0) {
  const vertices = [], faces = [];
  for (const [z, front, side, offset = 0] of profile) {
    for (let j = 0; j < segments; j++) {
      const a = j * 2 * Math.PI / segments;
      const fold = 1 + pleats * (1-z) * Math.cos(8*a);
      vertices.push([offset + front*fold*Math.cos(a), side*fold*Math.sin(a), z]);
    }
  }
  for (let row = 1; row < profile.length; row++) {
    for (let j = 0; j < segments; j++) {
      const a=(row-1)*segments+j, b=(row-1)*segments+(j+1)%segments;
      faces.push([a,b,b+segments],[a,b+segments,a+segments]);
    }
  }
  for (const row of [0,profile.length-1]) {
    const center=vertices.length;
    vertices.push([profile[row][3] || 0,0,profile[row][0]]);
    for(let j=0;j<segments;j++){
      const a=row*segments+j,b=row*segments+(j+1)%segments;
      faces.push(row ? [center,a,b] : [center,b,a]);
    }
  }
  return {vertices,faces};
}
export const bodyMeshes = {
  tunic: lathe([[0,7.1,5.6],[.12,7.15,5.6],[.48,6.5,5],[.8,5.7,4.6],[1,5.45,4.35]],32,.065),
  torso: lathe([[0,4.45,3.35],[.21,4.35,3.4],[.43,4.8,3.65],[.67,5.75,4.1,.25],[.86,5.95,4.15,.25],[1,3.35,3.05]],24),
  head: lathe([[0,2,2.05,.65],[.14,3.35,2.85,.55],[.35,4.1,3.65,.2],[.55,4.4,4],[.76,4.1,3.85,-.22],[.92,3.05,3,-.25],[1,1.5,1.5,-.2]],24),
  armor: lathe([[0,5.15,3.85],[.17,5.6,4.25],[.53,6.15,4.5],[.83,6.45,4.65],[1,4.5,3.65]],24),
};

// Faces ordenadas pela profundidade, com descarte das voltadas para trás.
// Agrupa tons em uma paleta para reutilizá-los entre os quadros de animação.
import { shade } from './paint.js';
const palettes = new Map();
export function drawMesh(ctx, mesh, project, color) {
  let palette=palettes.get(color);
  if(!palette){
    palette=Array.from({length:32},(_,i)=>shade(color,.64+i*.019));
    palettes.set(color,palette);
  }
  const points=mesh.vertices.map(([f,r,z])=>project(f,r,z));
  const visible=[];
  for(const [i,j,k] of mesh.faces){
    const a=points[i], b=points[j], c=points[k];
    const dx=b.x-a.x,dy=b.y-a.y,ex=c.x-a.x,ey=c.y-a.y;
    const area=dx*ey-dy*ex;
    if(area<=.00001) continue;
    // Profundidade ajustada à inclinação da câmera isométrica.
    const dz=b.d-a.d-.4*dy, ez=c.d-a.d-.4*ey;
    const nx=dy*ez-dz*ey, ny=dz*ex-dx*ez;
    const light=(-.42*nx-.64*ny+.57*area)/Math.hypot(nx,ny,area);
    const tone=Math.max(0,Math.min(31,Math.round(12+18*light)));
    visible.push({a,b,c,tone,depth:a.d+b.d+c.d-.4*(a.y+b.y+c.y)});
  }
  visible.sort((a,b)=>a.depth-b.depth);
  for(const {a,b,c,tone} of visible){
    ctx.fillStyle=ctx.strokeStyle=palette[tone];
    ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.lineTo(c.x,c.y);ctx.closePath();
    ctx.fill();ctx.lineWidth=.12;ctx.stroke();
  }
}
