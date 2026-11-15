import {marker} from '../render/paint.js';
import {el} from './dom.js';
import {createGame} from '../core/state.js';
import {TERRAIN} from '../core/constants.js';
import {portraitURL} from '../render/expansion-art.js';
import {teamPlan} from '../core/teams.js';

// Reuses the game's colors and symbols; these are game emblems, not invented historical heraldry.
// De 3 a 10 cidades (rodada 33): os marcadores novos e a equipe pelo plano da partida (core/teams.js, teamPlan),
// a letra de cada equipe com os aliados lado a lado; sem equipes, cada cidade é a própria, pelo número.
export function cityIdentity(app,slot,setup){
 const f=app.data.factions[slot.faction],symbols={square:'■',triangle:'▲',circle:'●',diamond:'◆',chevron:'⌃',hexagon:'⬢',star:'★',cross:'✚',pentagon:'⬟',hourglass:'⧗'};
 const scn=setup&&app.data.scenarios[setup.scenarioId],plan=scn&&setup.opts&&setup.opts.teams?teamPlan(scn.players.length,setup.opts.teams):null,team=plan?plan[slot.pid-1]:slot.pid;
 return el('div',{class:'mp-city-identity'},
  cityEmblem(f),
  el('span',{},el('strong',{text:app.i18n.t(f.nameKey)}),el('small',{text:(app.i18n.primary==='en'?'Team ':'Equipe ')+team})));
}
export function cityEmblem(f){
 const c=el('canvas',{class:'mp-emblem',width:48,height:48,'aria-hidden':'true'}),x=c.getContext('2d');
 marker(x,24,24,f.marker,f.color,15);return c;
}
export function roomPortrait(){return el('img',{class:'mp-room-portrait',src:portraitURL('captain'),alt:'',width:56,height:56});}
const previews=new Map();
export function mapPreview(app,setup){
 const key=JSON.stringify(setup);let url=previews.get(key);
 if(!url){
  const g=createGame(app.data,setup.scenarioId,setup.opts||{}),m=g.s.map;
  const c=document.createElement('canvas');c.width=480;c.height=260;const x=c.getContext('2d');
  x.fillStyle='#28271e';x.fillRect(0,0,480,260);
  const sx=220/Math.max(m.w,m.h),sy=sx/2;
  const p=(a,b)=>({x:240+(a-b)*sx,y:12+(a+b)*sy});
  const colors={[TERRAIN.PLAIN]:'#9caa6d',[TERRAIN.STEPPE]:'#bfa578',[TERRAIN.DESERT]:'#d8bd88',[TERRAIN.WATER]:'#527e80',[TERRAIN.FORD]:'#8eaaa0',[TERRAIN.MARSH]:'#6e835c',[TERRAIN.ROCK]:'#7a6a50'};
  const ground=document.createElement('canvas');ground.width=m.w;ground.height=m.h;const gx=ground.getContext('2d');
  for(let y=0;y<m.h;y++)for(let xx=0;xx<m.w;xx++){
   const i=y*m.w+xx;gx.fillStyle=m.hill?.[i]&&m.terrain[i]!==TERRAIN.ROCK?'#b3a475':colors[m.terrain[i]]||'#9caa6d';gx.fillRect(xx,y,1,1);
  }
  x.save();x.transform(sx,sy,-sx,sy,240,12);x.drawImage(ground,0,0);x.restore();
  for(const e of g.s.entities.values())if(e.type==='center'){
   const a=p(e.x,e.y),f=app.data.factions[g.s.players[e.owner].faction];marker(x,a.x,a.y,f.marker,f.color,5);
   x.font='bold 13px sans-serif';x.fillStyle='#fff6df';x.strokeStyle='#211c15';x.lineWidth=3;x.strokeText(String(e.owner),a.x+7,a.y+5);x.fillText(String(e.owner),a.x+7,a.y+5);
  }
  url=c.toDataURL();previews.set(key,url);if(previews.size>8)previews.delete(previews.keys().next().value);
 }
 return el('figure',{class:'mp-map-preview'},el('img',{src:url,alt:app.i18n.primary==='en'?'Map and starting cities':'Mapa e cidades iniciais',width:480,height:260}),el('figcaption',{text:app.i18n.primary==='en'?'Terrain and starting positions':'Terreno e posições iniciais'}));
}

