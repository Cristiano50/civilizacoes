import {buildingMaterial} from '../core/appearance.js';
import {gunCycle} from '../core/gun-state.js';
import {modernCombatPose,cannonCombatPose} from '../core/weapon-pose.js';
import {DT} from '../core/constants.js';
import {spatial} from './sound.js';
// Sound families follow the actual weapon, not the visual projectile fallback.
export function shotCue(type,effect){
  if(['battleTank','mediumTank'].includes(type))return 'tankShot';
  if(['jetFighter','monoplane'].includes(type))return 'machineBurst';
  const modern={rocket:'rocketLaunch',atgm:'atgmLaunch',sam:'samLaunch',missile:'missileLaunch',torpedo:'torpedoLaunch',flak:'flakShot'};
  if(modern[effect])return modern[effect];
  if(type==='gasMortar')return 'mortarShot';
  if(type==='tank')return 'tankShot';
  if(['machineGun','armoredCar','fighter'].includes(type))return 'machineBurst';
  if(type==='rifleman')return 'rifleShot';
  if(type==='arquebusier')return 'musketShot';
  if(effect==='bomb')return 'bombFall';
  if(effect==='cannon')return 'cannonShot';
  if(effect==='gunshot')return 'rifleShot';
  return 'arrowShot';
}
export function impactCue(type,effect,targetClass,material){
  if(effect==='torpedo')return 'underwaterBlast';
  if(['rocket','atgm','sam','missile','flak'].includes(effect))return effect==='sam'||effect==='flak'?'airBurst':'missileImpact';
  if(['battleTank','mediumTank'].includes(type))return 'shellImpact';
  if(type==='gasMortar')return 'gasImpact';
  if(type==='tank'||effect==='cannon'||effect==='bomb')return 'shellImpact';
  if(material==='metal')return 'metalImpact';
  if(material==='wood')return 'woodImpact';if(material==='stone')return 'stoneImpact';if(material==='earth')return 'earthImpact';
  if(['vehicle','air','train'].includes(targetClass))return 'metalImpact';
  return effect==='gunshot'?'hit':'arrowImpact';
}
export function wreckCue(type,kind,unitClass,material){
  if(type==='submarine')return 'submarineSink';
  if(['frigate','carrier'].includes(type))return 'steelShipSink';
  if(kind==='building')return ({wood:'collapseWood',earth:'collapseEarth',stone:'collapseStone'})[material]||'collapse';
  if(type==='wagon')return 'collapse';
  if(unitClass==='air')return 'aircraftCrash';
  if(['vehicle','transport','train'].includes(unitClass))return 'vehicleWreck';
  if(unitClass==='ship'||unitClass==='boat')return 'shipSink';
  return unitClass==='siege'||type==='wagon'?'collapse':'death';
}

export function impactMaterial(g,type,kind,owner){
 if(kind==='building')return buildingMaterial(g,type,owner);
 const def=g.data.units[type];if(def?.audioMaterial)return def.audioMaterial;if(type==='wagon'||['boat','ship','siege'].includes(def?.class))return 'wood';
 if(['vehicle','transport','air','train'].includes(def?.class))return 'metal';return 'earth';
}
export function reloadPose(g,u){
 const def=g.data.units[u.type];if(!def?.shot)return null;
 if(u.type==='samBattery'||u.type==='missileLauncher'){const age=g.s.tick-u.atkT,cd=def.cooldown/DT,at=cd*(u.type==='samBattery'?.75:.85);return age>=def.shot.release&&age<cd?{anim:'reload',frame:age>=at?1:0}:null;}
 if(def.matchlock){const c=gunCycle(g,u);return c&&['reload','fire'].includes(c.phase)?{anim:c.phase==='fire'?'attack':'reload',frame:c.frame}:null;}
 return (u.type==='cannon'?cannonCombatPose:modernCombatPose)(g.s.tick-u.atkT,def.shot.release,def.cooldown/DT);
}
export class CombatAudio{
 constructor(){this.pending=new Map();}
 release(g,e){
  if(this.game!==g){this.pending.clear();this.game=g;}
  const u=g.s.entities.get(e.sourceId);
  if(!u||!(e.sourceType==='arquebusier'||g.data?.units?.[e.sourceType]?.matchlock||RELOADS[e.sourceType]))return;
  if(this.pending.size>=64)this.pending.delete(this.pending.keys().next().value);
  this.pending.set(u.id,{attack:u.atkT,order:u.order,frame:-1});
 }
 update(g,sound,cam,seen,running){
  if(this.game!==g){this.pending.clear();this.game=g;}if(!running)return;
  for(const [id,p] of this.pending){const u=g.s.entities.get(id);
   if(!u||u.dead||u.aboard||u.abroad||u.atkT!==p.attack||u.order!==p.order||u.path?.length||!seen(u.x,u.y)){this.pending.delete(id);continue;}
   const pose=reloadPose(g,u);
   if(!pose){this.pending.delete(id);continue;}if(pose.anim!=='reload'||pose.frame<=p.frame)continue;
   const previous=p.frame;p.frame=pose.frame;
   // Never replay skipped phases after a stalled frame or late camera entry.
   if(pose.frame>previous+1)continue;
   const matchlock=g.data.units[u.type].matchlock;
   const cue=reloadCue(u.type,pose.frame,matchlock);
   const pos=spatial(cam,u.x,u.y);if(cue&&pos.gain>=.7)sound.play(cue,{...pos,gain:pos.gain*.45,group:'reload-'+id});
  }
 }
}

export const repairCue=material=>({wood:'woodWork',stone:'stoneWork',earth:'clayWork'})[material]||'repairWork';

export const RELOADS={
 rifleman:['rifleBoltOpen','rifleClip',null,'rifleBoltClose'],machineGun:['beltCover','beltFeed',null,'beltLatch'],armoredCar:['beltCover','beltFeed',null,'beltLatch'],cannon:['cannonSwab','cannonCharge',null,'cannonRam'],tank:['tankBreech','tankShell',null,'tankLock'],gasMortar:['mortarHandle','mortarLoad',null,null],
 mediumTank:['tankBreech','tankShell',null,'tankLock'],battleTank:['tankBreech','tankShell',null,'tankLock'],
 bazooka:['tubeOpen','tubeLoad',null,'tubeLatch'],atgm:['tubeOpen','tubeLoad',null,'tubeLatch'],
 samBattery:[null,'rackLatch'],missileLauncher:[null,'rackLatch'],rocketLauncher:['tubeOpen','tubeLoad',null,'rackLatch'],aaGun:['beltCover','beltFeed',null,'beltLatch']
};
export function reloadCue(type,frame,matchlock=false){
 if(matchlock)return ['reloadOpen','powderLoad','ramrodStroke','reloadClose'][frame]||null;
 return RELOADS[type]?.[frame]||null;
}
