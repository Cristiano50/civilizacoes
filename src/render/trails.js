import {paintMaterialWash,terrainMaterialRevision} from './terrain-materials.js';
import {surfacePattern} from './materials.js';
import {elevatedIso} from './elevation.js';
import {paintLandscape,landscapeReady,landscapeRevision} from './landscape-art.js';
import {paintConcreteApron} from './space-ground.js';
import {chipSettlementEnabled} from '../core/appearance.js';
import {contactShadow} from './detail-art.js';
import {loadGroundedArt,groundedRevision,paintGrounded} from './grounded-art.js';
import {rnd} from './terrain.js';
import { findPath, isPassable } from '../core/pathfinding.js';
import { TERRAIN } from '../core/constants.js';
import { iso } from './iso.js';
import { cityById } from '../core/provinces.js';

// Visual thresholds match the front-facing door/stair in each regional building family.
export const URBAN_ENTRANCES={
 industrial:{center:['south',.53],house:['south',.44],storehouse:['south',.56],granary:['south',.5],market:['south',.58],mill:['south',.48],workshop:['south',.43],station:['south',.6]},
 nihon:{center:['south',.82],house:['south',.55],storehouse:['south',.7],granary:['south',.48],market:['south',.52],barracks:['south',.6],tablethouse:['south',.7]}
};
export function entrance(map,b,theme=''){
 const [side,u]=URBAN_ENTRANCES[theme]?.[b.type]||['south',.5],mid=Math.min(b.size-1,Math.floor(b.size*u));
 const offsets=side==='east'?[[b.size,mid],[mid,b.size],[-1,mid],[mid,-1]]:[[mid,b.size],[b.size,mid],[-1,mid],[mid,-1]];
 for(const [dx,dy] of offsets){const x=b.x+dx,y=b.y+dy;if(!isPassable(map,x,y,b.owner))continue;
  const front=dy===b.size,back=dy===-1;
  return {x,y,threshold:{x:front||back?b.x+b.size*u:b.x+(dx===b.size?b.size-.08:.08),y:front?b.y+b.size-.08:back?b.y+.08:b.y+b.size*u}};
 }
}
// Rodada 54: sem closePath. O recorte já fecha cada losango, e no desenho por software o closePath fica mais lento a cada
// losango do caminho: os 7 mil tiles secos do mapa do capítulo 8 levavam 1,2 s, só para montar o caminho.
function clipDry(ctx,map,x0,y0,x1,y1){
 const iso=(x,y)=>elevatedIso(map,x,y);
 ctx.beginPath();for(let y=Math.max(0,Math.floor(y0));y<=Math.min(map.h-1,Math.floor(y1));y++)for(let x=Math.max(0,Math.floor(x0));x<=Math.min(map.w-1,Math.floor(x1));x++){
  if(![TERRAIN.PLAIN,TERRAIN.STEPPE,TERRAIN.DESERT].includes(map.terrain[y*map.w+x]))continue;
  const a=iso(x,y),b=iso(x+1,y),c=iso(x+1,y+1),d=iso(x,y+1);ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.lineTo(c.x,c.y);ctx.lineTo(d.x,d.y);
 }ctx.clip();
}
// Os tiles que podem aparecer na camada, com a folga do relevo, que ergue o chão até 28 px.
function viewTiles(cam){
 const x0=cam.x,y0=cam.y,x1=cam.x+cam.w/cam.zoom,y1=cam.y+cam.h/cam.zoom;
 const pts=[[x0,y0],[x1,y0],[x0,y1],[x1,y1]].map(([px,py])=>[(px/32+py/16)/2,(py/16-px/32)/2]);
 return {x0:Math.floor(Math.min(...pts.map(p=>p[0])))-2,x1:Math.ceil(Math.max(...pts.map(p=>p[0])))+3,y0:Math.floor(Math.min(...pts.map(p=>p[1])))-2,y1:Math.ceil(Math.max(...pts.map(p=>p[1])))+3};
}

function closest(origin, targets) {
  let best, distance=Infinity;
  for (const p of targets) {
    const d=Math.hypot(p.x-origin.x,p.y-origin.y);
    if(d<distance){best=p;distance=d;}
  }
  return best;
}

export function terraceNeeded(map,b){
 for(let y=b.y-1;y<=b.y+b.size;y++)for(let x=b.x-1;x<=b.x+b.size;x++)if(x>=0&&y>=0&&x<map.w&&y<map.h&&map.hill?.[y*map.w+x])return true;
 return false;
}
function paintEarthTerrace(ctx,b,map){
 const iso=(x,y)=>elevatedIso(map,x,y);
 const d=.18,corners=[[b.x-d,b.y-d],[b.x+b.size+d,b.y-d],[b.x+b.size+d,b.y+b.size+d],[b.x-d,b.y+b.size+d]].map(([x,y])=>iso(x,y));
 ctx.beginPath();corners.forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));ctx.closePath();ctx.fillStyle='rgba(177,154,111,.24)';ctx.fill();
 ctx.beginPath();ctx.moveTo(corners[1].x,corners[1].y);ctx.lineTo(corners[2].x,corners[2].y);ctx.lineTo(corners[3].x,corners[3].y);ctx.lineWidth=1.6;ctx.strokeStyle='rgba(91,80,54,.24)';ctx.stroke();
 if(landscapeReady('riverforms')){ctx.save();const p=corners[2];ctx.translate(p.x,p.y);ctx.globalAlpha=.48;paintLandscape(ctx,'riverforms',4,Math.min(112,b.size*36),20,4);ctx.restore();}
}
export class SettlementTrails {
  surfaceAt(map,x,y){
    const ix=Math.floor(x),iy=Math.floor(y),i=iy*map.w+ix,t=map.terrain[i];
    if(map.rail?.[i]&&[TERRAIN.WATER,TERRAIN.FORD].includes(t))return 'wood';
    if(![TERRAIN.PLAIN,TERRAIN.STEPPE,TERRAIN.DESERT].includes(t))return null;
    if(!['industrial','nihon'].includes(this.theme))return null;
    if(this.yards?.some(b=>!b.farm&&x>=b.x-.6&&x<=b.x+b.size+.6&&y>=b.y-.6&&y<=b.y+b.size+.6))return 'stone';
    return this.pavers?.some(p=>Math.abs(p.x-x)<.3&&Math.abs(p.y-y)<.3)?'stone':null;
  }
  rebuild(g, pid, reveal) {
    const iso=(x,y)=>elevatedIso(g.s.map,x,y);
    this.layerKey=null;this.yards=[];this.pavers=[];
    const map=g.s.map, sites=[], fords=[];
    for(const b of g.s.entities.values()) {
      if(b.kind!=='building'||!b.complete||b.dead||['wall','gate','canal'].includes(b.type)||(!reveal && b.owner!==pid && !(b.city&&g.s.players[pid].seen.has(b.id))))continue;
      const door=entrance(map,b,this.theme);
      if(!['fishery','rail'].includes(b.type))this.yards.push({x:b.x,y:b.y,size:b.size,door,shore:b.type==='quay',farm:['farm','pasture','orchard'].includes(b.type)});
      if(door)sites.push({...door,type:b.type,owner:b.owner});
    }
    for(let i=0;i<map.terrain.length;i++)if(map.terrain[i]===TERRAIN.FORD)fordOrBank(i);
    function fordOrBank(i){
      const x=i%map.w,y=Math.floor(i/map.w);
      for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
        if(isPassable(map,x+dx,y+dy)&&map.terrain[(y+dy)*map.w+x+dx]!==TERRAIN.FORD)fords.push({x:x+dx,y:y+dy});
      }
    }
    this.grade=new Path2D();this.edges=new Path2D();this.grit=new Path2D();this.routes=0;this.foot=new Path2D();this.cart=new Path2D();this.wheels=new Path2D();
    if(g.s.network)this.roads(g,pid,reveal);
    for(const site of sites.slice(0,64)) {
      const local=sites.filter(p=>p.owner===site.owner && p!==site);
      let targets=local.filter(p=>p.type==='center');
      if(site.type==='center') targets=fords;
      if(site.type==='city')targets=[...fords,...sites.filter(p=>p!==site&&p.type==='city')];
      if(site.type==='farm'||site.type==='quay'||site.type==='orchard'||site.type==='pasture'||site.type==='fishery'){
        const stores=local.filter(p=>p.type==='granary'||p.type==='storehouse');
        if(stores.length)targets=stores;
      }
      const end=closest(site,targets);
      if(!end)continue;
      const path=findPath(map,site.x,site.y,{x0:end.x,y0:end.y,x1:end.x,y1:end.y},2500,site.owner);
      if(!path?.length||path.partial)continue;
      this.routes++;
      const heavy=['storehouse','granary','quay','center','city'].includes(site.type);
      const road=heavy?this.cart:this.foot;
      let section=[];
      const flush=()=>{
        if(section.length<2){section=[];return;}
        const points=section.map(p=>iso(p.x,p.y));
        if(['industrial','nihon'].includes(this.theme)&&!['farm','pasture','orchard','fishery'].includes(site.type)){
          for(let j=0;j<section.length;j++){
            const p=section[j];const nearby=end.threshold&&Math.hypot(site.x-end.x,site.y-end.y)<=9;if(!nearby&&Math.min(Math.hypot(p.x-site.x,p.y-site.y),end.threshold?Math.hypot(p.x-end.x,p.y-end.y):Infinity)>2.7)continue;
            const prev=section[Math.max(0,j-1)],steps=Math.max(1,Math.ceil(Math.hypot(p.x-prev.x,p.y-prev.y)/.25));
            for(let k=1;k<=steps;k++)this.pavers.push({x:prev.x+(p.x-prev.x)*k/steps,y:prev.y+(p.y-prev.y)*k/steps});
          }
        }
        const trace=(out,offset)=>{
          const q=points.map((p,i)=>{
            const next=points[Math.min(i+1,points.length-1)],prev=points[Math.max(i-1,0)];
            const dx=next.x-prev.x,dy=next.y-prev.y,len=Math.hypot(dx,dy)||1;
            return {x:p.x-offset*dy/len,y:p.y+offset*dx/len};
          });
          out.moveTo(q[0].x,q[0].y);
          for(let i=1;i<q.length-1;i++)out.quadraticCurveTo(q[i].x,q[i].y,(q[i].x+q[i+1].x)/2,(q[i].y+q[i+1].y)/2);
          out.lineTo(q.at(-1).x,q.at(-1).y);
        };
        trace(road,0);
        for(let i=1;i<section.length;i++){const a=section[i-1],b=section[i],at=p=>!!map.hill?.[Math.floor(p.y)*map.w+Math.floor(p.x)];if(at(a)!==at(b)){this.grade.moveTo(points[i-1].x,points[i-1].y);this.grade.lineTo(points[i].x,points[i].y);}}
        for(let i=0;i<points.length-1;i++) {
          const a=points[i],b=points[i+1];
          for(let j=0;j<5;j++) {
            const t=j/5,px=a.x+(b.x-a.x)*t,py=a.y+(b.y-a.y)*t;
            const n=rnd(Math.round(px),Math.round(py),84),radius=(heavy?4:2)+n*2;
            this.edges.moveTo(px+radius,py);this.edges.ellipse(px,py,radius,radius*.5,0,0,Math.PI*2);
            if(n>.5){this.grit.moveTo(px-1,py+n*3);this.grit.lineTo(px+1.5,py+n*3+.6);}
          }
        }
        if(heavy){trace(this.wheels,2.3);trace(this.wheels,-2.3);}
        section=[];
      };
      for(const p of [site.threshold||{x:site.x+.5,y:site.y+.5},{x:site.x+.5,y:site.y+.5},...path,...(end.threshold?[end.threshold]:[])]){
        if(map.terrain[Math.floor(p.y)*map.w+Math.floor(p.x)]===TERRAIN.FORD)flush();
        else section.push(p);
      }
      flush();
    }
  }
  // Capítulo 3: as estradas das caravanas (core/network.js), quando as duas pontas já foram vistas.
  roads(g,pid,reveal) {
    const iso=(x,y)=>elevatedIso(g.s.map,x,y);
    const map=g.s.map,seen=g.s.players[pid].seen;
    for(const l of g.s.network.links){
      if(l.kind==='river'||l.kind==='sea')continue;
      const A=cityById(g,l.a),B=cityById(g,l.b);
      if(!A||!B||(!reveal&&!(seen.has(A.id)&&seen.has(B.id))))continue;
      const pts=l.path.filter((_,i)=>i%3===0||i===l.path.length-1).map(i=>iso(i%map.w+.5,Math.floor(i/map.w)+.5));
      this.cart.moveTo(pts[0].x,pts[0].y);
      for(let i=1;i<pts.length-1;i++)this.cart.quadraticCurveTo(pts[i].x,pts[i].y,(pts[i].x+pts[i+1].x)/2,(pts[i].y+pts[i+1].y)/2);
      this.cart.lineTo(pts.at(-1).x,pts.at(-1).y);
      this.routes++;
    }
  }
  draw(ctx,cam,g,view,now,theme='') {
    // Capítulo 8 (rodada 51): os mesmos pátios de concreto do campus do capítulo 7.
    loadGroundedArt();const space=g.s.scenarioId?.startsWith('sp_')===true||chipSettlementEnabled(g);if(this.space!==space){this.sig=null;this.nextCheck=0;this.space=space;}if(this.theme!==theme){this.sig=null;this.nextCheck=0;}this.theme=theme;
    const map=g.s.map;
    if(this.map!==map || now>=this.nextCheck || this.reveal!==view.revealAll||this.pid!==view.pid){
      this.nextCheck=now+900;
      const sig=(g.s.network?g.s.provinces.ids.filter(id=>g.s.players[view.pid].seen.has(id)).length:0)+':'+(map.version||0)+':'+(map.occVersion||0)+':'+!!map.flood+':'+[...g.s.entities.values()].filter(e=>e.kind==='building'||e.kind==='node').map(e=>e.id+':'+e.owner+(e.complete?'.':'')+(e.city&&g.s.players[view.pid].seen.has(e.id)?'seen':'')).join(',');
      if(this.map!==map||this.sig!==sig||this.reveal!==view.revealAll||this.pid!==view.pid){
        this.rebuild(g,view.pid,view.revealAll);this.sig=sig;this.map=map;this.reveal=view.revealAll;this.pid=view.pid;
      }
    }
    // Cache apenas da área visível, até 8 MiB. Não redesenha centenas de curvas
    // enquanto a câmera está parada, nem reduz a resolução das unidades/interface.
    const key=[this.theme,terrainMaterialRevision(),landscapeRevision(),groundedRevision(),this.sig,this.pid,this.reveal,cam.x,cam.y,cam.zoom,cam.w,cam.h,cam.dpr].join(':');
    if(this.layerKey!==key) {
      this.layer ||= document.createElement('canvas');
      const density=Math.min(cam.dpr||1,Math.sqrt(2097152/Math.max(1,cam.w*cam.h)));
      this.layer.width=Math.max(1,Math.floor(cam.w*density));
      this.layer.height=Math.max(1,Math.floor(cam.h*density));
      const surface=this.layer.getContext('2d');surface.scale(density,density);
      this.paint(surface,cam,map);this.layerKey=key;
    }
    ctx.drawImage(this.layer,0,0,cam.w,cam.h);
  }
  paint(ctx,cam,map) {
    const iso=(x,y)=>elevatedIso(map,x,y);
    ctx.save();ctx.scale(cam.zoom,cam.zoom);ctx.translate(-cam.x,-cam.y);
    ctx.lineCap='round';ctx.lineJoin='round';
    const view=viewTiles(cam);   // rodada 54: o recorte cobre a vista, não o mapa inteiro, a cada movimento da câmera
    if(this.space){
      ctx.save();clipDry(ctx,map,view.x0,view.y0,view.x1,view.y1);
      for(const route of [this.cart,this.foot]){
        ctx.lineCap='butt';ctx.lineJoin='round';ctx.strokeStyle='rgba(77,78,66,.35)';ctx.lineWidth=13;ctx.stroke(route);
        ctx.strokeStyle='rgba(166,165,151,.85)';ctx.lineWidth=11;ctx.stroke(route);
        ctx.save();ctx.globalAlpha=.19;ctx.strokeStyle=surfacePattern(ctx,'stone');ctx.lineWidth=10;ctx.stroke(route);ctx.restore();
        ctx.setLineDash([.45,19]);ctx.strokeStyle='rgba(75,78,70,.16)';ctx.lineWidth=10;ctx.stroke(route);ctx.setLineDash([]);
      }ctx.restore();
    }
    // Join paved yards along the actual passable route, with land-only footprints.
    for(const p of this.pavers||[]){
      if(this.space)continue;
      const q=iso(p.x,p.y);if(q.x<cam.x-80||q.y<cam.y-80||q.x>cam.x+cam.w/cam.zoom+80||q.y>cam.y+cam.h/cam.zoom+80)continue;
      ctx.save();clipDry(ctx,map,p.x-1,p.y-1,p.x+1,p.y+1);ctx.translate(q.x,q.y);ctx.globalAlpha=.38;
      if(this.space)paintConcreteApron(ctx,.34,0);else paintGrounded(ctx,'urban-ground',this.theme==='nihon'?4:0,25,12.5,5,this.theme);ctx.restore();
    }
    for(const b of this.yards||[]){
      if(!b.farm&&terraceNeeded(map,b)){ctx.save();clipDry(ctx,map,b.x-1,b.y-1,b.x+b.size,b.y+b.size);paintEarthTerrace(ctx,b,map);ctx.restore();}
      if(!b.farm&&['industrial','nihon'].includes(this.theme)){
        // Clip paving to dry cells; it cannot bridge rivers or obscure fords.
        ctx.save();ctx.beginPath();
        for(let y=b.y-1;y<=b.y+b.size;y++)for(let x=b.x-1;x<=b.x+b.size;x++){
          if(x<0||y<0||x>=map.w||y>=map.h||![TERRAIN.PLAIN,TERRAIN.STEPPE,TERRAIN.DESERT].includes(map.terrain[y*map.w+x]))continue;
          const a=iso(x,y),c=iso(x+1,y),d=iso(x+1,y+1),e=iso(x,y+1);ctx.moveTo(a.x,a.y);ctx.lineTo(c.x,c.y);ctx.lineTo(d.x,d.y);ctx.lineTo(e.x,e.y);ctx.closePath();
        }ctx.clip();
        const p=iso(b.x+b.size/2,b.y+b.size/2),variant=Math.floor(rnd(b.x,b.y,902)*4)+(this.theme==='nihon'?4:0);
        ctx.save();ctx.translate(p.x,p.y);ctx.globalAlpha=.72;
        if(this.space)paintConcreteApron(ctx,b.size+.02,variant);else paintGrounded(ctx,'urban-ground',variant,(b.size+1.2)*64,(b.size+1.2)*32,(b.size+1.2)*16,this.theme);ctx.restore();
        if(b.door){const d=iso((b.door.threshold.x+b.door.x+.5)/2,(b.door.threshold.y+b.door.y+.5)/2);ctx.save();ctx.translate(d.x,d.y);if(this.space)paintConcreteApron(ctx,.44,2);else paintGrounded(ctx,'urban-ground',this.theme==='nihon'?7:2,60,30,15,this.theme);ctx.restore();}
        ctx.restore();
      }
      if(!b.farm&&!this.space&&!['industrial','nihon'].includes(this.theme)){
        // Painted earthen apron follows the actual door, cached with the settlement layer.
        ctx.save();clipDry(ctx,map,b.x-2,b.y-2,b.x+b.size+2,b.y+b.size+2);
        for(const [u,v,w,h,a] of [[.18,1.03,144,62,.82],[.8,1.02,136,60,.78],[1.02,.55,126,58,.64],[-.05,.65,104,46,.44]]){
          const q=iso(b.x+b.size*u,b.y+b.size*v);ctx.save();ctx.translate(q.x,q.y);paintMaterialWash(ctx,1,Math.floor(rnd(b.x,b.y,1401)*4),w,h,a);ctx.restore();
        }
        if(b.door){const q=iso(b.door.x+.5,b.door.y+.5);ctx.save();ctx.translate(q.x,q.y);paintMaterialWash(ctx,1,2,158,72,.9);ctx.restore();}
        ctx.restore();
      }
      if(!b.farm){
        ctx.save();clipDry(ctx,map,b.x-1,b.y-1,b.x+b.size,b.y+b.size);
        const c=iso(b.x+b.size/2,b.y+b.size/2);ctx.translate(c.x,c.y);
        contactShadow(ctx,b.size*29,b.size*14,.27);ctx.restore();
      }
      // Several small irregular patches, clipped by land cells, blend the footprint into its surroundings.
      for(let yy=-1;yy<=b.size;yy++)for(let xx=-1;xx<=b.size;xx++){
        const gx=b.x+xx,gy=b.y+yy,t=map.terrain[gy*map.w+gx];
        if(gx<0||gy<0||gx>=map.w||gy>=map.h||![TERRAIN.PLAIN,TERRAIN.STEPPE,TERRAIN.DESERT].includes(t))continue;
        if(xx>0&&yy>0&&xx<b.size-1&&yy<b.size-1)continue;
        const p=iso(gx+.5,gy+.5),seed=rnd(gx,gy,401);
        ctx.save();ctx.translate(p.x,p.y);ctx.scale(1,.5);
        const r=18+seed*11,g=ctx.createRadialGradient(0,0,2,0,0,r);
        g.addColorStop(0,b.farm?'rgba(107,89,48,.28)':'rgba(155,123,78,.25)');g.addColorStop(.45,b.farm?'rgba(107,89,48,.13)':'rgba(155,123,78,.11)');g.addColorStop(1,'rgba(155,123,78,0)');
        ctx.fillStyle=g;ctx.beginPath();ctx.arc(0,0,r,0,Math.PI*2);ctx.fill();ctx.restore();
        // Small contact debris follows dry ground only, including the land side of a quay.
        if(seed>.38){ctx.fillStyle=b.shore?'rgba(93,82,61,.24)':'rgba(116,99,69,.18)';
          for(let j=0;j<3;j++){ctx.beginPath();ctx.ellipse(p.x+(rnd(gx,gy,j+410)-.5)*22,p.y+(rnd(gx,gy,j+420)-.5)*10,1.3+j*.35,.6+j*.1,0,0,Math.PI*2);ctx.fill();}}
      }
      // Farms also have a worn entrance where the actual worker route reaches them.
      if(b.door){
        const {x,y}=b.door,t=map.terrain[y*map.w+x];
        if([TERRAIN.PLAIN,TERRAIN.STEPPE,TERRAIN.DESERT].includes(t)){
          const p=iso(x+.5,y+.5);ctx.save();ctx.translate(p.x,p.y);ctx.scale(1,.5);
          const soil=ctx.createRadialGradient(0,0,3,0,0,23);soil.addColorStop(0,b.shore?'rgba(94,82,60,.29)':'rgba(137,111,73,.29)');soil.addColorStop(1,'rgba(137,111,73,0)');
          ctx.fillStyle=soil;ctx.beginPath();ctx.ellipse(0,0,23,19,0,0,Math.PI*2);ctx.fill();ctx.restore();
        }
      }
    }
    ctx.save();clipDry(ctx,map,view.x0,view.y0,view.x1,view.y1);ctx.strokeStyle='rgba(182,159,112,.24)';ctx.lineWidth=9;ctx.lineCap='round';ctx.stroke(this.grade);ctx.restore();
    ctx.fillStyle='rgba(166,140,98,.17)';ctx.fill(this.edges);
    ctx.strokeStyle='rgba(92,76,49,.22)';ctx.lineWidth=.7;ctx.stroke(this.grit);
    for(const [path,width,color] of [[this.cart,17,'rgba(159,133,92,.08)'],[this.cart,12,'rgba(159,133,92,.18)'],[this.cart,7,'rgba(169,149,115,.32)'],[this.foot,9,'rgba(184,153,106,.09)'],[this.foot,5,'rgba(166,146,110,.36)'],[this.wheels,.65,'rgba(78,69,49,.22)']]){
      ctx.strokeStyle=color;ctx.lineWidth=width;ctx.setLineDash(path===this.wheels?[8,2,3,1]:[]);ctx.stroke(path);
    }
    ctx.restore();
  }
}
