import {meleeCombat} from './melee-combat.js';
export {hitRecoil} from './melee-combat.js';
export function workerCombat(g,u,state,now){return u.type==='worker'?meleeCombat(g,u,state,now):null;}
