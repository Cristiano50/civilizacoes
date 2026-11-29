import {isVisibleTo} from '../core/systems.js';
import {industryStatus} from '../core/mills.js';
import {spatial} from './sound.js';
import {farmYield} from '../core/rules.js';
import {raining} from '../core/seasons.js';
import {TERRAIN} from '../core/constants.js';
import {Soundscape} from './soundscape.js';
export function movementCue(u,def,terrain,surface=null){
  if(def.air||def.class==='ship'||def.class==='boat')return null;
  if(def.class==='train')return 'railClack';
  const material=surface==='wood'?'Wood':surface==='stone'?'Stone':terrain===TERRAIN.FORD||terrain===TERRAIN.MARSH?'Wet':'';
  if(['tank','mediumTank','battleTank','samBattery'].includes(u.type))return material?'track'+material:'trackRoll';
  if((['horseman','wagon'].includes(u.type)||def.art==='camel'))return material?'hoof'+material:'hoofStep';
  if(['vehicle','transport','train','caravan','siege'].includes(def.class))return material?'wheel'+material:'wheelRoll';
  if(surface==='wood')return 'stepWood';if(surface==='stone')return 'stepStone';
  return terrain===TERRAIN.FORD||terrain===TERRAIN.MARSH?'wetStep':'footstep';
}
export class SettlementAmbience {
  constructor(){this.next=0;this.cursor=0;this.positions=new Map();this.steps=new Map();this.factories=new Map();this.scape=new Soundscape();}
  stop(){this.scape.stop();this.positions.clear();this.factories.clear();this.steps.clear();this.next=0;}
  update(g,cam,pid,sound,running,reveal=false,now=performance.now(),surfaces=null){
    if(!running||g.s.winner||!sound.running()){this.stop();return;}
    if(this.game!==g){this.stop();this.game=g;}
    if(now<this.next)return;this.next=now+180;
    const m=g.s.map,me=g.s.players[pid],candidates=[],work=[],weights={},present=new Set();
    // Sample 25 visible tiles under the camera; undiscovered terrain contributes nothing.
    let known=0,water=0,openWater=0;
    for(let sy=1;sy<=5;sy++)for(let sx=1;sx<=5;sx++){
      const q=cam.toWorld(cam.w*sx/6,cam.h*sy/6),x=Math.floor(q.x),y=Math.floor(q.y),i=y*m.w+x;
      if(x<0||y<0||x>=m.w||y>=m.h||!reveal&&!me.visible[i])continue;
      known++;if(m.terrain[i]===TERRAIN.WATER||m.terrain[i]===TERRAIN.FORD){
       let wet=0;for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++){const nx=x+dx,ny=y+dy,j=ny*m.w+nx;if(nx>=0&&ny>=0&&nx<m.w&&ny<m.h&&(reveal||me.visible[j])&&m.terrain[j]===TERRAIN.WATER)wet++;}
       if(wet>=20)openWater++;else water++;
      }
    }
    weights.wind=known/25;weights.river=Math.min(1,water/6);weights.coast=Math.min(1,openWater/6);weights.rain=raining(g)?known/25:0;
    for(const u of g.s.entities.values()){
      if(u.dead||u.aboard||u.abroad)continue;
      const i=Math.floor(u.y)*m.w+Math.floor(u.x);
      if(!reveal&&(!me.visible[i]||(u.kind==='unit'&&g.data.units[u.type]?.stealth&&!isVisibleTo(g,pid,u))))continue;
      const pos=spatial(cam,u.x,u.y);if(pos.gain<.7)continue;
      if(u.kind==='node'&&g.data.nodes[u.type]?.resource==='wood')weights.leaves=Math.min(1,(weights.leaves||0)+.1*pos.gain);
      if(u.kind==='building'&&u.complete){
        if(['mill','workshop','airfield','radar','launchSite','nuclearPlant'].includes(u.type)){
         const active=industryActive(g,u),last=this.factories.get(u.id),family=({mill:'industry',workshop:'workshop',airfield:'hangar',radar:'electronics',launchSite:'launchWorks',nuclearPlant:'reactor'})[u.type];
         if(last!==undefined&&last!==active)sound.play(active?'factoryStart':'factoryStop',{...pos,gain:pos.gain*.3,group:family});
         this.factories.set(u.id,active);present.add(u.id);if(active)addSpatialMotor(weights,family,{...pos,gain:pos.gain*.25/.12},0);
        }
        if(['dock','harbor','port','quay'].includes(u.type))weights.port=Math.min(1,(weights.port||0)+.5*pos.gain);
      }
      if(u.kind!=='unit')continue;present.add(u.id);
      const def=g.data.units[u.type]||{},prev=this.positions.get(u.id);
      const moved=prev?Math.hypot(u.x-prev.x,u.y-prev.y):0,dt=prev?Math.max(.1,(now-prev.time)/1000):.18;
      const speed=prev?(prev.speed||0)*.55+moved/dt*.45:0,load=Math.min(1,speed/Math.max(.1,def.speed||2));
      const layer=motorFamily(u,def);if(layer)addSpatialMotor(weights,layer,pos,load);
      const moving=speed>.15;
      if(def.class==='train'&&prev){
        // Propulsion transitions are handled once by the aggregated soundscape.
      }
      if(['ship','boat'].includes(def.class)){
        if(u.type!=='submarine')addMotor(weights,'wake',pos,load,.025);
        if(sailingRig(u,def)){addMotor(weights,'rigging',pos,load,.06);if(moving&&(this.cursor+u.id*7)% (17+u.id%9)===0)work.push({cue:'sailFlap',pos});}
        if((this.cursor+u.id*11)% (23+u.id%13)===0)work.push({cue:['frigate','carrier','submarine'].includes(u.type)?'steelHull':'hullCreak',pos});
      }
      this.positions.set(u.id,{x:u.x,y:u.y,time:now,speed,moving,whistle:prev?.whistle});
      if(moved>.015){
        const cue=movementCue(u,def,m.terrain[i],surfaces?.surfaceAt(m,u.x,u.y)),dist=(this.steps.get(u.id)||0)+moved;
        if(cue&&dist>=.38){candidates.push({cue,pos,id:u.id});this.steps.set(u.id,dist%.38);}else this.steps.set(u.id,dist);
        
      }
      if(u.order?.type==='repair'||u.path||u.order?.phase==='drop'||u.workT==null||g.s.tick-u.workT<0||g.s.tick-u.workT>=3)continue;
      const target=g.s.entities.get(u.order?.target);
      if(target?.kind==='building'&&g.data.buildings[target.type].farm&&farmYield(g,target)<=0)continue;
      const cue=target?.type==='fishery'?'waterWork':target?.type==='pasture'?'flock':null;
      if(cue)work.push({cue,pos});
    }
    for(const id of this.factories.keys())if(!present.has(id))this.factories.delete(id);
    for(const id of this.positions.keys())if(!present.has(id)){this.positions.delete(id);this.steps.delete(id);}
    // Max two movement sounds per update, with global family cooldowns.
    candidates.sort((a,b)=>b.pos.gain-a.pos.gain||a.id-b.id);
    const near=candidates.slice(0,8);
    for(let k=0;k<Math.min(2,near.length);k++){const c=near[(this.cursor+k)%near.length];sound.play(c.cue,{...c.pos,gain:c.pos.gain*.55,group:c.pos.pan<-.2?'left':c.pos.pan>.2?'right':'center'});}
    if(work.length){const c=work[this.cursor%work.length];sound.play(c.cue,{...c.pos,gain:c.pos.gain*.42});}
    this.cursor++;this.scape.update(sound,weights);
  }
}
// Bounded aggregation: permutation of entities cannot move the stereo image.
export function addMotor(weights,key,pos,load,idle=.12){
 const w=pos.gain*(idle+.32*Math.max(0,Math.min(1,load))),sum=(weights[key+'Sum']||0)+w;
 weights[key+'Pan']=((weights[key+'Pan']||0)*(weights[key+'Sum']||0)+pos.pan*w)/sum;
 weights[key+'Load']=((weights[key+'Load']||0)*(weights[key+'Sum']||0)+load*w)/sum;
 weights[key+'Sum']=sum;weights[key]=Math.min(1,sum);
}
export function sailingRig(u,def){return !['frigate','carrier','submarine'].includes(u.type)&&!['barge','pirogue'].includes(def.art);}
export function motorFamily(u,def){const modern={battleTank:'tankEngine',mediumTank:'tankEngine',samBattery:'tankEngine',missileLauncher:'armoredEngine',rocketLauncher:'armoredEngine',jetFighter:'jetEngine',attackHelicopter:'rotorEngine',transportHelicopter:'rotorEngine',frigate:'navalEngine',carrier:'navalEngine',submarine:'subEngine'};if(modern[u.type])return modern[u.type];return u.type==='tank'?'tankEngine':u.type==='airship'?'airshipEngine':def.air?'propeller':def.class==='train'?'steam':u.type==='armoredCar'?'armoredEngine':u.type==='truck'?'engine':null;}

export function industryActive(g,b){
 if(b.type==='nuclearPlant')return (g.s.players[b.owner]?.reactorUntil||0)>g.s.tick;
 if(b.type==='radar')return true;
 if(g.data?.buildings?.[b.type]?.converts)return industryStatus(g,b)===null;
 if(b.queue?.length)return true;
 for(const u of g.s.entities.values())if(!u.dead&&!u.aboard&&u.order?.target===b.id&&u.workT!=null&&g.s.tick-u.workT>=0&&g.s.tick-u.workT<4)return true;
 return false;
}

// Two overlapping sectors retain separate left/right formations without per-unit loops.
export function addSpatialMotor(weights,key,pos,load){
 const left=Math.max(0,Math.min(1,.5-pos.pan/.8));
 for(const [side,share]of [['L',left],['R',1-left]])if(share>0)addMotor(weights,key+side,{gain:pos.gain*share,pan:pos.pan},load);
}
