// Mede a massa do corpo, descartando hastes finas e armas acima da cabeça.
export function bodyHeight(pixels,width,c){
 const rows=[];let max=0;
 for(let y=c.t;y<=c.b;y++){let count=0;for(let x=c.l;x<=c.r;x++)if(pixels[((c.sy+y)*width+c.sx+x)*4+3]>100)count++;rows.push(count);max=Math.max(max,count);}
 const occupied=rows.map((n,i)=>n>=Math.max(3,max*.24)?i:-1).filter(i=>i>=0);
 return occupied.length?occupied.at(-1)-occupied[0]+1:c.b-c.t+1;
}
export function bodyTarget(action){
 return 36*({'work-hoe':.82,'work-sickle':.78,'work-mallet':.9,'work-axe':.94,'work-harvest':.87}[action]||1);
}
