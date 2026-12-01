import {loadMapDetail,mapDetailRevision} from './map-detail.js';
import {loadTerrainMaterials,terrainMaterialRevision} from './terrain-materials.js';
import {loadChipsArt,chipsArtRevision} from './chips-art.js';
import {coldwarArtRevision} from './coldwar-art.js';
import {aviationRevision} from './aviation-art.js';
import {warRevision} from './greatwar-art.js';
import {modernRevision} from './modern-art.js';
import {setPaintedArchitectures,paintedRevision} from './painted-art.js';
import {setRegionalArchitectures,regionalRevision} from './regional-units.js';
import {loadNatureArt,natureRevision} from './nature-art.js';
import {loadGroundedArt} from './grounded-art.js';
import {loadLandscapeArt,landscapeRevision} from './landscape-art.js';
import {loadDetailArt} from './detail-art.js';
import {loadRockArt,rockRevision} from './rock-art.js';
import {loadEraArt} from './era-art.js';
import {chipPaintedSheets} from '../core/appearance.js';
import {loadLegacyArt,artArrivals} from './legacy-art.js';

// Folhas prontas até agora, somadas de cada carregador (a natureza já soma o chão e os detalhes), mais cada arquivo de
// art/ que chegou (rodada 58: as folhas antigas, que agora baixam com a partida, não contam revisão por imagem).
export const artProgress=()=>mapDetailRevision()+terrainMaterialRevision()+chipsArtRevision()+coldwarArtRevision()+aviationRevision()+warRevision()+modernRevision()+
 paintedRevision()+regionalRevision()+natureRevision()+landscapeRevision()+rockRevision()+artArrivals();

// A failed or stalled download must never trap a player behind the loading screen.
// This gate only controls presentation; it never pauses a multiplayer lockstep.
// Rodada 53: com progress, o prazo idle conta desde a última folha pronta, não desde o começo: numa rede lenta a tela
// espera enquanto as folhas chegam e só desiste depois de idle ms sem nenhuma nova, ou no teto cap.
export function waitForArt(jobs,idle=15000,{progress=null,cap=120000}={}){
 return new Promise(resolve=>{
  const start=performance.now();let mark=progress?.(),timer;
  const check=()=>{
   const spent=performance.now()-start,now=progress?.();
   if(progress&&now!==mark&&spent<cap){mark=now;timer=setTimeout(check,Math.min(idle,cap-spent));return;}
   resolve({ready:false,timedOut:true});
  };
  timer=setTimeout(check,Math.min(idle,cap));
  Promise.allSettled(jobs).then(results=>{
   clearTimeout(timer);
   const failed=results.some(r=>r.status==='rejected'||[r.value].flat(Infinity).includes(false));
   resolve({ready:!failed,timedOut:false});
  });
 });
}
// Rodada 53: onScene corre quando o chão, a natureza e o relevo estão prontos; o jogo então volta a desenhar o mapa atrás
// da tela de carregamento (antes cada folha nova refazia o chão), enquanto construções e unidades terminam de chegar.
// As folhas das eras 6 a 10 são só as do que a partida pode mostrar (era-art.js).
// Rodada 58: as folhas que a abertura esperava (legacy-art.js) entram com o chão: o mapa só volta a ser desenhado atrás
// da tela quando elas também chegaram, para nenhum desenho guardado sair sem elas.
export function prepareSceneArt(g,arches,{onScene=null}={}){
 const scene=[loadLegacyArt(),loadMapDetail(),loadTerrainMaterials(),...(g.s.chips?[loadChipsArt()]:[]),loadNatureArt(),loadGroundedArt(),loadLandscapeArt(),loadDetailArt()];
 if(g.s.map.hill||g.s.map.rim)scene.push(loadRockArt());
 if(onScene)Promise.allSettled(scene).then(()=>onScene());
 const jobs=[...scene,setPaintedArchitectures(arches,chipPaintedSheets(g)),setRegionalArchitectures(arches),loadEraArt(g,arches)];
 return waitForArt(jobs,15000,{progress:artProgress});
}
