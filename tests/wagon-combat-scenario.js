import {spearmanCombatScenario} from './spearman-combat-scenario.js';
import {removeEntity} from '../src/core/state.js';
import {spawn} from './helpers.js';
export async function wagonCombatScenario(data){const s=await spearmanCombatScenario(data);removeEntity(s.g,s.u);removeEntity(s.g,s.foe);s.u=spawn(s.g,'wagon',1,23,25);s.foe=spawn(s.g,'wagon',2,29,25);s.u.order={type:'attack',target:s.foe.id};return s;}
