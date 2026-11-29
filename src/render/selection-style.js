import {personScale,vehicleScale} from './proportions.js';
// Screen-space presentation only; footprints never alter collision or pathfinding.
export function selectionFootprint(type){
 const sizes={tank:[47,21],fighter:[30,13],bomber:[47,20],airship:[55,20],gasMortar:[13,7],truck:[39,17],armoredCar:[36,17],cannon:[35,16],locomotive:[52,22],wagon:[29,14],horseman:[17,9],boat:[31,14],caravan:[25,12],siegeTower:[29,16],ladder:[22,10],dhow:[43,19],junk:[47,21],nau:[49,22],prau:[36,16],seaMerchant:[43,19],
  monoplane:[30,12],heavyBomber:[60,24],transportPlane:[46,19],carrier:[84,36],mediumTank:[46,21],aaGun:[34,16],rocketLauncher:[44,20],bazooka:[11,6],   // era 9 (rodada 43)
  jetFighter:[32,12],attackHelicopter:[34,15],transportHelicopter:[38,16],battleTank:[52,23],samBattery:[42,19],missileLauncher:[54,23],frigate:[62,27],submarine:[56,22],atgm:[14,7]};   // era 10 (rodada 44)
 return sizes[type]||[10,5];
}
export function selectionHeight(type,pose){return Math.max(20,rawSelectionHeight(type,pose)*personScale(type)*vehicleScale(type));}
function rawSelectionHeight(type,pose){
 if(type==='gasMortar')return ['attack','reload','ready','deploy'].includes(pose?.anim)?34:48;
 if(type==='machineGun'&&pose?.anim==='deploy')return 46-11*Math.min(3,pose.frame||0)/3;
 if(type==='machineGun')return ['ready','attack','reload'].includes(pose?.anim)?35:46;
 if(type==='atgm'){const f=Math.min(3,Math.max(0,pose?.frame||0));if(pose?.anim==='deploy')return [52,47,42,42][f];if(pose?.anim==='rise')return [42,46,49,52][f];return ['attack','reload','ready'].includes(pose?.anim)?42:52;}   // era 10: ajoelhado atrás do tripé
 return ({tank:54,worker:48,spearman:55,archer:48,slinger:48,rifleman:46,horseman:70,wagon:68,truck:76,armoredCar:65,cannon:53,locomotive:80,siegeTower:94,mediumTank:56,aaGun:52,rocketLauncher:56,carrier:64,bazooka:52,
  battleTank:56,samBattery:58,missileLauncher:62,frigate:52,submarine:30})[type]||54;
}
