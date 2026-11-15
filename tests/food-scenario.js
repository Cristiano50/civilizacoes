import {woodScenario} from './wood-scenario.js';
export async function foodScenario(data){
  const s=await woodScenario(data);
  s.tree.type=s.other.type='palm';
  return s;
}
