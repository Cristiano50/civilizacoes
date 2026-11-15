// Presentation-only states: never change movement, damage, cadence or orders.
export function vehicleCondition(o={}){
 if(o.dying||o.destroyed)return 3;
 if(Number.isFinite(o.integrity))return o.integrity<.35?2:o.integrity<.75?1:0;
 return o.dmg?2:0;
}

export function machinePosture(an,moving,time,age=Infinity,release=1){
 if(an.deployAmount==null){an.deployAmount=moving?0:1;an.deployTime=time;}
 const dt=Math.max(0,Math.min(80,time-an.deployTime));an.deployTime=time;
 an.deployAmount=Math.max(0,Math.min(1,an.deployAmount+(moving?-1:1)*dt/260));
 // Reach the firing stance at the simulation's release tick, without delaying the shot.
 if(!moving&&Number.isFinite(age)&&age>=0)an.deployAmount=Math.max(an.deployAmount,Math.min(1,age/Math.max(.1,release)));
 if(an.deployAmount>0&&an.deployAmount<1)return {anim:'deploy',frame:Math.min(3,Math.floor(an.deployAmount*4))};
 return !moving?{anim:'ready',frame:0}:null;
}

export function crewOffset(dir,index,loading=false,moving=false){
 const th=(dir&7)*Math.PI/4,side=(index?1:-1)*(moving?31:33),forward=moving?-22:loading&&index===1?10:-12;
 return {x:Math.cos(th)*forward-Math.sin(th)*side,y:(Math.sin(th)*forward+Math.cos(th)*side)*.5};
}

export function poseMarkerY(type,o,height,scale=1){
 const kneeling=type==='machineGun'&&['attack','reload','ready','deploy'].includes(o.anim);
 return -(kneeling?Math.min(43,height*scale+6):type==='machineGun'||type==='rifleman'?43:Math.min(78,height*scale+5));
}

export const smokeOpacity=count=>.42/Math.sqrt(Math.max(1,count));
