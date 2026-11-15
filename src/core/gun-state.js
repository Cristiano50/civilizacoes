import {raining} from './seasons.js';
import {rainFire,unitStat} from './rules.js';
import {DT} from './constants.js';

// Fonte única para a simulação, o painel e a apresentação. Não altera estado.
export function gunState(g,u){
 const def=g.data.units[u.type];
 if(!def?.matchlock)return null;
 if((g.s.players[u.owner].resources.saltpeter||0)<def.powder)return 'dry';
 return !raining(g)?'ok':rainFire(g,u.owner)?'slow':'wet';
}
export function gunCycle(g,u){
 const state=gunState(g,u);if(!state)return null;
 if(u.atkT==null)return {state,phase:'ready',frame:0,remaining:Math.max(0,u.cd||0),progress:1};
 const age=u.atkT==null?Infinity:Math.max(0,g.s.tick-u.atkT);
 // Partidas antigas não possuem o tipo do último ataque: projétil pendente tem precedência.
 const recorded=u.gunAttack && u.gunAttack.tick===u.atkT;
 const pending=!recorded&&g.s.projectiles?.some(p=>p.attacker.id===u.id);
 const mode=recorded?u.gunAttack.mode:pending?'shot':state==='dry'||state==='wet'?'melee':'shot';
 const duration=recorded?u.gunAttack.duration:unitStat(g,u.owner,u.type,'cooldown')*(state==='slow'?2:1);
 const release=g.data.units[u.type].shot.release;
 let phase='ready',frame=0;
 if(mode==='melee'&&age<5){phase='melee';frame=Math.min(3,Math.floor(age*4/5));}
 else if(mode==='shot'&&age<=release+1){phase='fire';frame=age<release?(age===0?0:1):age===release?2:3;}
 else if(mode==='shot'&&u.cd>0&&Number.isFinite(age)){phase='reload';frame=Math.min(3,Math.floor(Math.max(0,age*DT-(release+2)*DT)/Math.max(DT,duration-(release+2)*DT)*4));}
 return {state,phase,frame,remaining:Math.max(0,u.cd||0),progress:Math.min(1,Math.max(0,1-(u.cd||0)/duration))};
}
export function gunStatusText(c,en=false){
 const blocked=c.state==='dry'?(en?'No saltpeter · close combat':'Sem salitre · combate próximo'):c.state==='wet'?(en?'Rain blocks firing · close combat':'Chuva impede disparo · combate próximo'):c.state==='slow'?(en?'Rain · protected matchlock, slower firing':'Chuva · mecha protegida, disparo lento'):'';
 const action=c.phase==='reload'?(en?'Reloading ':'Recarregando ')+c.remaining.toFixed(1)+' s':c.phase==='fire'?(en?'Firing':'Disparando'):c.phase==='melee'?(en?'Close combat':'Combate próximo'):'';
 return [action,blocked].filter(Boolean).join(' · ')||(en?'Matchlock ready':'Arcabuz pronto');
}

