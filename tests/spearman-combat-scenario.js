import {workerCombatScenario} from './worker-combat-scenario.js';
import {removeEntity} from '../src/core/state.js';
import {spawn} from './helpers.js';
export async function spearmanCombatScenario(data){const s=await workerCombatScenario(data);removeEntity(s.g,s.u);removeEntity(s.g,s.foe);s.u=spawn(s.g,'spearman',1,23,25);s.foe=spawn(s.g,'spearman',2,28,25);s.u.order={type:'attack',target:s.foe.id};return s;}
