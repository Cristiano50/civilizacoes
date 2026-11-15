import {constructionScenario} from './construction-scenario.js';
import {removeEntity} from '../src/core/state.js';
import {place} from './helpers.js';
export async function repairScenario(data){const s=await constructionScenario(data);removeEntity(s.g,s.site);s.site=place(s.g,'house',1,25,22);s.site.hp=s.g.data.buildings.house.hp*.4;s.u.order={type:'repair',target:s.site.id};return s;}
