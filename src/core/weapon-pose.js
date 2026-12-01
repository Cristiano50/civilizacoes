// Shared presentation clock: audio and painted sprites use identical reload frames.
export function modernCombatPose(age,release,cooldown,recovery=2){
 if(!Number.isFinite(age)||age<0||age>=cooldown)return null;
 if(age<release)return {anim:'attack',frame:Math.min(1,Math.floor(age/Math.max(.01,release)*2))};
 if(age<release+recovery)return {anim:'attack',frame:2+Math.min(1,Math.floor(age-release))};
 return {anim:'reload',frame:Math.min(3,Math.floor((age-release-recovery)/Math.max(.01,cooldown-release-recovery)*4))};
}

export const cannonCombatPose=(age,release,cooldown)=>modernCombatPose(age,release,cooldown,4);
export const weaponFlash=(age,release)=>Number.isFinite(age)&&age>=release&&age<release+2;
