// Presentation scale, independent of simulation distances and collision footprints.
// First calibration: civilian stature against residential doors and storeys.
export const WORKER_SCALE = .72;
export const HOUSE_SCALE = 1.12;
export function personScale(type) { return type === 'worker' ? WORKER_SCALE : 1; }
export function scaledPersonBox(box,type) {
 const k=personScale(type);
 return k===1?box:{x0:Math.floor(box.x0*k),y0:Math.floor(box.y0*k),x1:Math.ceil(box.x1*k),y1:Math.ceil(box.y1*k)};
}
