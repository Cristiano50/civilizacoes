// Presentation scale, independent of simulation distances and collision footprints.
// Shared stature for civilians and infantry; mounts retain their independent scale.
export const WORKER_SCALE = .72;
export const HOUSE_SCALE = 1.12;
export function personScale(type) { if(type==='horseman')return .84; return ['worker','spearman','archer','slinger','arquebusier','rifleman','machineGun','gasMortar','bazooka','atgm'].includes(type) ? WORKER_SCALE : 1; }
export const personWidth=type=>['worker','spearman','archer','slinger','arquebusier','rifleman'].includes(type)?1.10:1;
export function scaledPersonBox(box,type) {
 const k=personScale(type),w=personWidth(type);
 return k===1?box:{x0:Math.floor(box.x0*k*w),y0:Math.floor(box.y0*k),x1:Math.ceil(box.x1*k*w),y1:Math.ceil(box.y1*k)};
}

export const vehicleScale=type=>({truck:.84,armoredCar:.9})[type]||1;
export const buildingScale=type=>({house:HOUSE_SCALE,storehouse:1.06,granary:1.06,tablethouse:1.06,workshop:1.06,barracks:1.04,shrine:1.04})[type]||1;
