import {woodScenario} from './wood-scenario.js';
export async function clayScenario(data){const s=await woodScenario(data);s.tree.type=s.other.type='clay';return s;}
