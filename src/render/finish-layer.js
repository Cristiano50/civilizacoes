// Acabamento por filtro numa tela do tamanho do desenho: o contraste das figuras e os tons das plantações da v71.
// Com ctx.filter na tela de destino, o navegador filtra a cada desenho uma camada do tamanho da tela inteira: sem
// placa de vídeo, 60 ms por desenho em 1366×768 e 470 ms em 4K. E filtrar o desenho de uma folha pintada (uma imagem
// grande) fica muito mais caro depois que muitas folhas foram carregadas: 580 ms por figura numa tela de 180×180, o
// que levou a bateria de testes de 13 para 64 min.
// Aqui o desenho vai sem filtro para uma tela auxiliar do tamanho da sua caixa (cortada à tela de destino), na mesma
// grade de pixels; o filtro vale uma vez, sobre essa tela, e o resultado volta ao destino numa cópia de 1 para 1.
// Contraste, saturação e brilho são lineares na cor, então filtrar o conjunto dá o mesmo que filtrar cada parte, a
// menos de arredondamento e do corte em 0 e 255. Só apresentação: nada aqui toca o estado da partida.
const layers=[];
function layer(i,w,h){
 let c=layers[i];
 if(!c){
  c=typeof document!=='undefined'?document.createElement('canvas'):typeof OffscreenCanvas!=='undefined'?new OffscreenCanvas(1,1):null;
  if(!c)return null;layers[i]=c;
 }
 c.width=w;c.height=h;   // o mesmo tamanho também zera: tela limpa e contexto no estado inicial, sem recorte nem pilha
 return c;
}
const STATE=['globalAlpha','imageSmoothingEnabled','imageSmoothingQuality','lineCap','lineJoin','lineWidth','miterLimit','fillStyle','strokeStyle','font','textAlign','textBaseline'];
let busy=false;
// box: o retângulo do desenho nas coordenadas atuais de ctx, com folga. paint(x) desenha em x, que tem a transformação
// de ctx. Devolve {value} com o que paint devolveu, ou null quando não dá (então o chamador desenha com ctx.filter,
// como antes): contexto sem getTransform, outra composição, sombra ou um acabamento dentro de outro.
export function paintFiltered(ctx,filter,box,paint){
 const target=ctx.canvas;
 if(busy||!target||typeof ctx.getTransform!=='function'||ctx.globalCompositeOperation!=='source-over'||ctx.shadowBlur||ctx.shadowOffsetX||ctx.shadowOffsetY)return null;
 const m=ctx.getTransform();
 let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
 for(const [px,py] of [[box.x0,box.y0],[box.x1,box.y0],[box.x1,box.y1],[box.x0,box.y1]]){
  const X=m.a*px+m.c*py+m.e,Y=m.b*px+m.d*py+m.f;
  x0=Math.min(x0,X);y0=Math.min(y0,Y);x1=Math.max(x1,X);y1=Math.max(y1,Y);
 }
 const X0=Math.max(0,Math.floor(x0)),Y0=Math.max(0,Math.floor(y0)),X1=Math.min(target.width,Math.ceil(x1)),Y1=Math.min(target.height,Math.ceil(y1));
 if(!(X1>X0&&Y1>Y0))return {value:paint(ctx)};   // fora da tela: nada aparece, então nem precisa do filtro
 const w=X1-X0,h=Y1-Y0,a=layer(0,w,h),b=a&&layer(1,w,h);
 if(!b)return null;
 const ax=a.getContext('2d');
 for(const key of STATE)ax[key]=ctx[key];
 ax.setTransform(m.a,m.b,m.c,m.d,m.e-X0,m.f-Y0);
 let value;busy=true;
 try{value=paint(ax);}finally{busy=false;}
 const bx=b.getContext('2d');
 bx.filter=(ctx.filter==='none'?'':ctx.filter+' ')+filter;bx.drawImage(a,0,0);
 ctx.save();ctx.setTransform(1,0,0,1,0,0);ctx.globalAlpha=1;ctx.filter='none';
 try{ctx.drawImage(b,X0,Y0);}finally{ctx.restore();}
 return {value};
}
