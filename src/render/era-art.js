import {inChapter} from '../core/rules.js';
import {modernSettlementEnabled,spaceSettlementEnabled,chipSettlementEnabled} from '../core/appearance.js';
import {MODERN_LAYOUT,loadModernSheets} from './modern-art.js';
import {WAR_LAYOUT,loadWarArt} from './greatwar-art.js';
import {AVIATION_ART,loadAviationArt} from './aviation-art.js';
import {COLDWAR_ART,SETTLEMENT_TYPES,loadColdwarArt} from './coldwar-art.js';

// Rodada 53: as folhas das eras 6 a 10 que a partida pode mostrar, em vez de todas as da era mais alta dos jogadores.
// Na largada do capítulo 8 eram 125 folhas e 245 MB, umas 80 delas de unidades militares que o capítulo não tem (o
// quartel não existe nos capítulos 7 e 8). Pode aparecer: o que já está no mapa; cada construção do capítulo que a era
// mais alta dos jogadores alcança e o que ela treina; as unidades do roteiro do cenário (reforços). Os poços de petróleo
// e as minas de urânio já estão no mapa quando entram (as minas, no mesmo passo em que a primeira cidade chega à era 10,
// que refaz a escolha). Cada era continua entrando só a partir de quando entrava antes: a 8 da Grande Guerra, a 9 da
// aviação, a 10 do átomo, e da 6 e da 7 o mesmo que loadModernArt escolhia. A folha que ficar de fora é pedida quando o
// desenho a procura (src/render/art-demand.js). Só leitura do estado; nada muda na partida.
const SHARED={battleTank:['tread-painted'],samBattery:['tread-painted'],attackHelicopter:['rotor-painted'],transportHelicopter:['rotor-painted'],
 launchSite:['industrial-ground','rocket'],nuclearPlant:['industrial-ground'],moonRocket:['moonRocketIcon']};
// A folha 'tank-drive' é do tipo 'tank'; 'embassy-industrial', do tipo 'embassy'; as peças comuns vêm de SHARED.
const owns=(id,type)=>id===type||id.startsWith(type+'-')||(SHARED[type]||[]).includes(id);
function scriptUnits(o,out){
 if(!o||typeof o!=='object')return;
 if(Array.isArray(o)){for(const v of o)scriptUnits(v,out);return;}
 for(const [k,v] of Object.entries(o)){
  if(k==='units'&&v&&typeof v==='object'&&!Array.isArray(v))for(const t of Object.keys(v))out.add(t);
  else scriptUnits(v,out);
 }
}
export const playersEra=g=>Math.max(1,...g.s.players.filter(Boolean).map(p=>p.era||1));
export function eraTypes(g){
 const era=playersEra(g),types=new Set(),within=d=>!d?.era||d.era[0]<=era;
 for(const e of g.s.entities.values())types.add(e.type);
 for(const [id,b] of Object.entries(g.data.buildings||{})){
  if(!inChapter(g,b)||!within(b))continue;
  types.add(id);
  for(const t of b.trains||[]){const u=g.data.units?.[t];if(u&&inChapter(g,u)&&within(u))types.add(t);}
 }
 scriptUnits(g.data.scenarios?.[g.s.scenarioId],types);
 // A unidade desenhada com a folha de outra (data/units.json, art): o satélite de comunicação e o foguete lunar.
 for(const t of [...types]){const a=g.data.units?.[t]?.art;if(a)types.add(a);}
 return {era,types};
}
// As construções do campus (capítulos 7 e 8) ou as modernas (partida livre e missão de era fixa, da era 8 em diante).
function settlementSheets(g,era){
 if(spaceSettlementEnabled(g)||chipSettlementEnabled(g))return ['settlement-space','settlement-space-services'];
 const modern=era>=10||Object.keys(g.s.players).some(id=>g.s.players[id]&&modernSettlementEnabled(g,id));
 return modern?SETTLEMENT_TYPES.map(t=>'settlement-'+t):[];
}
export function eraArtIds(g,arches=[]){
 const {era,types}=eraTypes(g),kinds=[...types],pick=ids=>ids.filter(id=>kinds.some(t=>owns(id,t)));
 const level=era>=7?7:era>=6?6:1;
 const modern=pick(Object.keys(MODERN_LAYOUT).filter(id=>id.startsWith('embassy-')?arches.includes(id.slice(8)):level===7||id==='embassy'||level===6&&(id.startsWith('rifleman')||id.startsWith('cannon'))));
 const war=era>=8?pick(Object.keys(WAR_LAYOUT)):[];
 const aviation=era>=9?pick(Object.keys(AVIATION_ART)):[];
 const coldwar=[...(era>=10?pick(Object.keys(COLDWAR_ART).filter(id=>!id.startsWith('settlement-'))):[]),...settlementSheets(g,era)];
 return {era,modern,war,aviation,coldwar};
}
// Chamado a cada quadro pelo renderizador e uma vez na largada (scene-preload.js): só escolhe de novo quando muda a
// partida, o cenário, a era mais alta ou as arquiteturas; cada folha é pedida uma vez só pelo seu carregador.
let last=null;
export function loadEraArt(g,arches=[]){
 const key=[g.s.scenarioId,playersEra(g),[...new Set(arches)].sort().join(',')].join('|');
 if(last&&last.g===g&&last.key===key)return last.load;
 const ids=eraArtIds(g,arches);
 const load=Promise.all([loadModernSheets(ids.modern),loadWarArt(ids.war),loadAviationArt(ids.aviation),loadColdwarArt(ids.coldwar)]);
 last={g,key,ids,load};return load;
}
export const lastEraArt=()=>last?.ids||null;
