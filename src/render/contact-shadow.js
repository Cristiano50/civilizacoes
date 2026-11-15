// Small contact shadows follow the wheels/feet instead of a detached oval under the unit.
import {shadow} from './paint.js';
export function vehicleContacts(type,dir,width){
 const th=(dir&7)*Math.PI/4,ct=Math.cos(th),st=Math.sin(th),length=type==='cannon'?.12:.28,track=type==='cannon'?.23:.13;
 const axle=type==='cannon'?[0]:[-length*width,length*width],points=[];
 for(const f of axle)for(const side of [-track*width,track*width])points.push({x:f*ct-side*st,y:(f*st+side*ct)*.5});
 const floor=Math.max(...points.map(p=>p.y));return points.map(p=>({x:p.x,y:p.y-floor}));
}
export function paintVehicleContact(ctx,type,dir,width){
 for(const p of vehicleContacts(type,dir,width))shadow(ctx,p.x,p.y+.4,type==='cannon'?3.4:3,1.15,.19);
}
export function paintFootContact(ctx,width=8){
 shadow(ctx,-width*.22,.35,2.1,.85,.14);shadow(ctx,width*.22,.35,2.1,.85,.14);
}
