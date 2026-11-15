import {woodScenario} from './wood-scenario.js';
import {spawn} from './helpers.js';
export async function workerCombatScenario(data){const s=await woodScenario(data);s.g.pending=[];s.u.x=23;s.u.y=25;const foe=spawn(s.g,'worker',2,26,25);s.u.order={type:'attack',target:foe.id};return {...s,foe};}

