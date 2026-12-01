// CSS viewport size already accounts for OS/browser scaling. Never multiply by DPR.
export function interfaceScale(width,height,manual=1,automatic=true){
 const base=automatic?Math.max(1,Math.min(1.6,width/2400,height/1350)):1;
 const user=Number.isFinite(manual)?Math.max(.85,Math.min(1.5,manual)):1;
 return Math.round(Math.min(2,base*user)*100)/100;
}
