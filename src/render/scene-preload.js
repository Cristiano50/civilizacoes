import {loadTerrainMaterials} from './terrain-materials.js';
import {loadChipsArt} from './chips-art.js';
import {loadColdwarArt,loadSettlementArt} from './coldwar-art.js';
import {loadAviationArt} from './aviation-art.js';
import {loadWarArt} from './greatwar-art.js';
import {loadModernArt} from './modern-art.js';
import {setPaintedArchitectures} from './painted-art.js';
import {setRegionalArchitectures} from './regional-units.js';
import {loadNatureArt} from './nature-art.js';
import {loadGroundedArt} from './grounded-art.js';
import {loadLandscapeArt} from './landscape-art.js';
import {loadDetailArt} from './detail-art.js';
import {loadRockArt} from './rock-art.js';
import {modernSettlementEnabled,chipPaintedSheets} from '../core/appearance.js';

// A failed or stalled download must never trap a player behind the loading screen.
// This gate only controls presentation; it never pauses a multiplayer lockstep.
export function waitForArt(jobs,timeout=15000){
 return new Promise(resolve=>{
  const timer=setTimeout(()=>resolve({ready:false,timedOut:true}),timeout);
  Promise.allSettled(jobs).then(results=>{
   clearTimeout(timer);
   const failed=results.some(r=>r.status==='rejected'||[r.value].flat(Infinity).includes(false));
   resolve({ready:!failed,timedOut:false});
  });
 });
}
export function prepareSceneArt(g,arches){
 const era=Math.max(1,...g.s.players.filter(Boolean).map(p=>p.era||1));
 const jobs=[loadTerrainMaterials(),...(g.s.chips?[loadChipsArt()]:[]),loadNatureArt(),loadGroundedArt(),loadLandscapeArt(),loadDetailArt(),
  setPaintedArchitectures(arches,chipPaintedSheets(g)),setRegionalArchitectures(arches),loadModernArt(era,arches)];
 if(g.s.map.hill||g.s.map.rim)jobs.push(loadRockArt());
 if(era>=8)jobs.push(loadWarArt());
 if(era>=9)jobs.push(loadAviationArt());
 if(era>=10)jobs.push(loadColdwarArt());
 else if(Object.keys(g.s.players).some(id=>modernSettlementEnabled(g,id)))jobs.push(loadSettlementArt());
 return waitForArt(jobs);
}
