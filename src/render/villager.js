import {retryArt} from './art-retry.js';
import {loadResidenceArt} from './residence-art.js';
import {loadGunnerArt} from './gunner-art.js';
import {loadQuayArt} from './quay-art.js';
import {loadFleetArt} from './fleet-art.js';
import {loadDhowArt} from './dhow-art.js';
import {loadMaliArt,drawMaliPose,hasMaliAsset} from './mali-art.js';
import { drawDyed, dyeBase } from './dye.js';

// Folhas 4 × 4. A coluna é a fase do gesto; a linha identifica a ação.
const sheets = {};
const art = {
  trabalho:'aldeao/trabalho', vida:'aldeao/vida', carga:'aldeao/carga',
  lanceiro:'lanceiro/movimentos', carro:'carro/movimentos', gazela:'fauna/gazela'
};
for(const key of ['trabalho','vida','carga','lanceiro','carro']) art['umma-'+key]='umma/'+key;
for (const faction of ['lagash','umma']) {
  for (const type of ['worker','wood','food','clay','spearman','wagon']) {
    const key = faction + '-' + type;
    art['walk-' + key] = 'direcoes/' + key;
  }
}
art['walk-gazelle'] = 'direcoes/gazelle';
art['walk-archer'] = 'arqueiro/marcha';
art['action-archer-attack'] = 'arqueiro/attack';
art['action-archer-die'] = 'arqueiro/die';
art.tower = 'engenhos/tower';
for (const faction of ['lagash','umma']) {
  art['action-'+faction+'-slinger-attack'] = 'fundeiro/'+faction+'-attack';
  art['gear-'+faction+'-slinger'] = 'fundeiro/'+faction+'-gear';
}
for (const faction of ['lagash','umma']) {
  for (const action of ['axe','hoe','mallet','sickle','pick','harvest','attack','die']) {
    const key = faction+'-worker-'+action;
    art['action-'+key] = 'acoes/'+key;
  }
  for (const action of ['attack','die']) {
    const key = faction+'-spearman-'+action;
    art['action-'+key] = 'acoes/'+key;
  }
}

// Folha de 8 direções (4 colunas × 8 linhas: L, SE, S, SO, O, NO, N, NE) que cobre esta
// figura nesta ação, ou null. Trabalho, golpe e queda usam a mesma direção do alvo.
function directionalSheet(type, o) {
  const moving = o.anim === 'walk' || o.anim === 'run';
  const resting = o.anim === 'idle' || o.anim === 'look';
  if (type === 'archer') return sheets[moving || resting ? 'walk-archer' : 'action-archer-' + o.anim] || null;
  // Fundeiro: o corpo é o do trabalhador; só o arremesso tem folha própria (tools/folhas/fundeiro.js).
  if (type === 'slinger') return sheets[moving || resting ? 'walk-'+o.faction+'-worker' : o.anim === 'attack' ? 'action-'+o.faction+'-slinger-attack' : 'action-'+o.faction+'-worker-die'] || null;
  if (!moving && !resting) {
    const action = o.anim === 'work' ? (o.tool || 'hoe') : o.anim;
    return sheets['action-'+o.faction+'-'+type+'-'+action] || null;
  }
  if (type === 'worker') type = o.carry in carryRows ? o.carry : 'worker';
  const key = type === 'gazelle' ? type : (o.faction === 'lagash' || o.faction === 'umma') ? o.faction + '-' + type : null;
  return key ? sheets['walk-' + key] || null : null;
}
// O renderizador consulta antes de escolher a direção: com a folha de 8 direções a figura
// recebe a direção real (0–7) sem espelhar; sem ela, as cinco direções desenhadas e o espelho.
export function hasDirectional(type, o) { return !!directionalSheet(type, o); }

// O impacto do machado ocorre na quarta pose; maço e picareta na terceira.
export function actionColumn(o, cycle = 12) {
  const frame = Math.max(0, Math.floor(o.frame || 0));
  if (o.anim === 'walk' || o.anim === 'run') return Math.floor(frame % cycle * 4 / cycle);
  if (o.anim === 'die') return [0,0,1,1,2,3][Math.min(5,frame)];
  if (o.anim === 'attack') return [0,1,1,2,3,3][frame % 6];
  if (o.anim === 'work') return (o.tool === 'axe' ? [0,1,2,3,3,0] : [0,1,1,2,2,3])[frame % 6];
  return 1;
}

function drawDirectional(ctx, o, type, size, bottom, cycle = 12) {
  if (o.dir == null) return false;
  const moving = o.anim === 'walk' || o.anim === 'run';
  const image = directionalSheet(type, o);
  if (!image) return false;
  ctx.save();
  ctx.fillStyle='rgba(54,42,29,.18)';
  ctx.beginPath();
  ctx.ellipse(1.4,type==='wagon'?5:0,type==='wagon'?17:type==='gazelle'?6:5.2,type==='wagon'?5:1.8,0,0,Math.PI*2);
  ctx.fill();ctx.restore();
  const column = actionColumn(o, cycle);
  const w = image.width / 4, h = image.height / 8;
  drawDyed(ctx, image, column*w, o.dir*h, w, h, -size/2, bottom-size, size, size, o.dye, dyeBase(o.faction, type));
  return true;
}
export async function loadUnitArt() {
  await Promise.all([loadResidenceArt(),loadGunnerArt(),loadMaliArt(),loadDhowArt(),loadFleetArt(),loadQuayArt()]);
  await Promise.all(Object.entries(art).map(async ([name,path])=>{
    const image=new Image();
    const loaded=new Promise(resolve=>{image.onload=()=>resolve(true);image.onerror=retryArt(image,()=>resolve(false))});
    image.src=new URL('../../art/'+path+'.png',import.meta.url).href;
    if(image.naturalWidth || await loaded) sheets[name]=image;
  }));
}
function factionSheet(o,name) {
  return sheets[o.faction==='umma'?'umma-'+name:name];
}
const workRows = {harvest:['vida',3],mallet:['trabalho',0],sickle:['trabalho',1],axe:['trabalho',2],hoe:['trabalho',3],pick:['vida',3]};
const carryRows = {wood:0,food:1,clay:2};
export function villagerFrame(o) {
  const frame=o.frame || 0;
  if(o.anim==='die') return ['vida',2,[0,0,1,1,2,3][frame%6]];
  if(o.anim==='attack') return ['vida',1,[0,1,1,2,3,0][frame%6]];
  if(o.anim==='work') return [...(workRows[o.tool] || workRows.hoe),[0,1,1,2,2,3][frame%6]];
  if(o.carry in carryRows) return ['carga',carryRows[o.carry],o.anim==='walk'?Math.floor(frame/3)%4:0];
  if(o.anim==='walk') return ['vida',0,Math.floor(frame/3)%4];
  return ['carga',3,frame%4];
}
export function drawVillager(ctx,o) {
  if (drawDirectional(ctx, o, 'worker', 38, 1)) return true;
  const [sheet,row,column]=villagerFrame(o);
  const image=factionSheet(o,sheet);
  if(!image) return false;
  const w=image.width/4,h=image.height/4,size=38;
  ctx.drawImage(image,column*w,row*h,w,h,-size/2,-size+1,size,size);
  return true;
}


// Fundeiro: em marcha e parado, gorro, bolsa de balas e funda vêm de uma folha só de equipamento, por cima do corpo.
export function drawSlinger(ctx,o) {
  if(o.arch==='banco'&&hasMaliAsset('slinger-walk')&&o.anim!=='die'){ctx.save();ctx.fillStyle='rgba(54,42,29,.18)';ctx.beginPath();ctx.ellipse(1,1,5.2,1.8,0,0,Math.PI*2);ctx.fill();ctx.restore();}
  if(o.arch==='banco'&&drawMaliPose(ctx,'slinger-'+(o.anim==='attack'?'attack':o.anim==='die'?'die':'walk'),o.dir,actionColumn(o),40,36,1,o.dye?{...o.dye,skin:undefined}:null))return true;
  if (!drawDirectional(ctx, o, 'slinger', 40, 1)) return false;
  const gear = sheets['gear-'+o.faction+'-slinger'];
  if (gear && (o.anim === 'walk' || o.anim === 'run' || o.anim === 'idle' || o.anim === 'look')) {
    const w = gear.width / 4, h = gear.height / 8;
    ctx.drawImage(gear, actionColumn(o, 12) * w, o.dir * h, w, h, -20, -39, 40, 40);
  }
  return true;
}
export function drawArcher(ctx,o) {
 ctx.save();
 if(o.anim==='die'){ctx.beginPath();ctx.rect(-22,-40,44,44);ctx.clip();}
 const drawn=drawDirectional(ctx,o,'archer',44,2);ctx.restore();return drawn;
}

// Torre de cerco (tools/folhas/torre.js): quatro colunas, uma por posição da roda; folha em escala 4.
export function drawTowerSheet(ctx, frame) {
  const image = sheets.tower;
  if (!image) return false;
  const w = image.width / 4;
  ctx.drawImage(image, (frame & 3) * w, 0, w, image.height, -w / 8, -85, w / 4, image.height / 4);
  return true;
}

// Um dos dois carregadores da escada: o mesmo trabalhador das folhas, na cor da facção.
export function drawBearer(ctx, o) {
  if (o.dir == null) return false;
  return drawDirectional(ctx, { ...o, type: 'worker', tool: null, carry: null, anim: o.moving ? 'walk' : 'idle' }, 'worker', 36, 1);
}

// Retrato de botão e de painel na cor da facção (a mesma pose que interface.css recorta da folha).
const thumbnails = new Map();
export function unitThumbnail(type, faction, dye) {
  const slinger = type === 'slinger';
  const name = type === 'archer' ? 'walk-archer' : 'walk-' + faction + '-' + (slinger ? 'worker' : type), image = sheets[name];
  if (!image || (!dye && !slinger)) return null;
  const key = type + name + ':' + (dye ? dye.h : '-');
  if (!thumbnails.has(key)) {
    const w = image.width / 4, h = image.height / 8, c = document.createElement('canvas');
    c.width = c.height = 288;
    drawDyed(c.getContext('2d'), image, w, h, w, h, 0, 0, 288, 288, dye, dyeBase(faction, type));
    const gear = slinger && sheets['gear-' + faction + '-slinger'];
    if (gear) c.getContext('2d').drawImage(gear, gear.width / 4, gear.height / 8, gear.width / 4, gear.height / 8, 0, 0, 288, 288);
    thumbnails.set(key, c.toDataURL());
  }
  return thumbnails.get(key);
}

export function drawSpearman(ctx,o) {
  if (drawDirectional(ctx, o, 'spearman', 44, 2)) return true;
  const image=factionSheet(o,'lanceiro');
  if(!image) return false;
  const frame=o.frame || 0;
  const row={walk:1,attack:2,die:3}[o.anim] || 0;
  let column=frame%4;
  if(row===1) column=Math.floor(frame/3)%4;
  if(row===2) column=[0,1,1,2,3,3][frame%6];
  if(row===3) column=[0,0,1,1,2,3][frame%6];
  const size=46,w=image.width/4,h=image.height/4;
  ctx.drawImage(image,column*w,row*h,w,h,-size/2,2-size,size,size);
  return true;
}

export function wagonPose(o) {
  const frame=o.frame || 0;
  if(o.anim==='walk') return 3+Math.floor(frame/2)%6;
  if(o.anim==='attack') return 9+[0,0,0,1,1,2][frame%6];
  return frame%3;
}
export function drawFactionWagon(ctx,o) {
  if (drawDirectional(ctx, o.anim==='attack'?{...o,anim:'idle',frame:0}:o, 'wagon', 70, 17)) return true;
  const image=factionSheet(o,'carro');
  if(!image) return false;
  const pose=wagonPose(o), col=pose%3, row=Math.floor(pose/3);
  // Elimina as margens laterais vazias mantendo o mesmo ponto de apoio.
  if(o.faction==='umma'){
    const w=image.width/3,h=image.height/4;
    ctx.drawImage(image,col*w,row*h,w,h,-44,-49,88,62);
    return true;
  }
  ctx.drawImage(image,col*512+84,row*256,364,256,-44,-49,88,62);
  return true;
}

export function drawGazelle(ctx,o) {
  if (drawDirectional(ctx, o, 'gazelle', 33, 2, o.anim === 'run' ? 6 : 8)) return true;
  const image=sheets.gazela;
  if(!image) return false;
  const anim=o.anim || 'idle';
  const row={idle:0,graze:1,walk:2,run:3}[anim] || 0;
  const count={idle:4,graze:4,walk:8,run:6}[anim] || 4;
  const col=Math.floor((o.frame||0)*4/count)%4;
  const w=image.width/4,h=image.height/4;
  ctx.drawImage(image,col*w,row*h,w,h,-17,-29,34,33);
  return true;
}

// Há folha de imagem para esta figura nesta ação? (Senão, figures.js desenha a de reserva.)
export function spearmanSheetReady(o) { return !!((o.dir != null && directionalSheet('spearman', o)) || factionSheet(o, 'lanceiro')); }
export function slingerSheetReady(o) { return o.dir != null && !!directionalSheet('slinger', o); }
export function archerSheetReady(o) { return o.dir != null && !!directionalSheet('archer', o); }
export function villagerSheetReady(o) {
  if (o.dir != null && directionalSheet('worker', o)) return true;
  const [sheet] = villagerFrame(o);
  return !!factionSheet(o, sheet);
}
