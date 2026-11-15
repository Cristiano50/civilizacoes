// Screen-space presentation only; footprints never alter collision or pathfinding.
export function selectionFootprint(type){
 const sizes={tank:[47,21],fighter:[30,13],bomber:[47,20],airship:[55,20],gasMortar:[13,7],truck:[46,20],armoredCar:[40,19],cannon:[35,16],locomotive:[42,18],wagon:[29,14],horseman:[19,10],boat:[31,14],caravan:[25,12],siegeTower:[29,16],ladder:[22,10],dhow:[43,19],junk:[47,21],nau:[49,22],prau:[36,16],seaMerchant:[43,19]};
 return sizes[type]||[10,5];
}
export function selectionHeight(type,pose){
 if(type==='gasMortar')return ['attack','reload','ready','deploy'].includes(pose?.anim)?34:48;
 if(type==='machineGun'&&pose?.anim==='deploy')return 46-11*Math.min(3,pose.frame||0)/3;
 if(type==='machineGun')return ['ready','attack','reload'].includes(pose?.anim)?35:46;
 return ({tank:54,worker:48,spearman:55,archer:48,slinger:48,rifleman:46,horseman:70,wagon:68,truck:76,armoredCar:65,cannon:53,locomotive:68,siegeTower:94})[type]||54;
}
