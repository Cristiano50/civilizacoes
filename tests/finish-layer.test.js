// Acabamento das figuras e plantações pintadas numa tela do tamanho do desenho (src/render/finish-layer.js).
// Com ctx.filter na tela de destino, cada desenho filtrava uma camada do tamanho da tela inteira: sem placa de vídeo,
// 104 ms por figura em 1366×768 e 820 ms em 4K, e a bateria passou de 13 para 64 min (visual-quality e o caso das
// variações de render.test.js). Aqui a tela de destino não recebe filtro, e o desenho fica no lugar e filtrado.
import {describe,it,assert} from './harness.js';
import {loadPaintedArt,paintPaintedBuilding,paintedUnitReady,paintedBuildingReady} from '../src/render/painted-art.js';
import {paintPerson} from '../src/render/figures.js';
import {paintFiltered} from '../src/render/finish-layer.js';

const FILTER=Object.getOwnPropertyDescriptor(CanvasRenderingContext2D.prototype,'filter');
// Uma tela cujo contexto conta os filtros postos nele (fora 'none').
function watched(w,h){
 const c=document.createElement('canvas');c.width=w;c.height=h;const x=c.getContext('2d');let n=0;
 Object.defineProperty(x,'filter',{configurable:true,get(){return FILTER.get.call(this);},set(v){if(v!=='none')n++;FILTER.set.call(this,v);}});
 return {x,filters:()=>n};
}
const matrix=x=>{const t=x.getTransform();return [t.a,t.b,t.c,t.d,t.e,t.f];};
const ink=(x,x0,y0,w,h)=>x.getImageData(x0,y0,w,h).data.some((v,i)=>i%4===3&&v>0);

describe('Acabamento em tela auxiliar',()=>{
 it('o filtro vale numa tela do tamanho do desenho, igual ao filtro direto, e a tela de destino não recebe filtro',()=>{
  const {x,filters}=watched(3840,2160);x.translate(1000.5,700.25);x.scale(2,2);x.globalAlpha=.8;
  const before=matrix(x),filter='contrast(1.5) saturate(0.5)',paint=y=>{y.fillStyle='rgb(40,120,200)';y.fillRect(-10,-10,20,20);return 7;};
  const r=paintFiltered(x,filter,{x0:-12,y0:-12,x1:12,y1:12},paint);
  assert.equal(r?.value,7);assert.equal(filters(),0,'filtro na tela de destino');
  assert.equal(x.filter,'none');assert.atMost(Math.abs(x.globalAlpha-.8),1e-6);assert.deepEqual(matrix(x),before);
  const ref=document.createElement('canvas');ref.width=ref.height=60;const rx=ref.getContext('2d');
  rx.translate(30.5,30.25);rx.scale(2,2);rx.globalAlpha=.8;rx.filter=filter;paint(rx);
  const a=x.getImageData(1000,700,1,1).data,b=rx.getImageData(30,30,1,1).data;
  for(let i=0;i<4;i++)assert.atMost(Math.abs(a[i]-b[i]),1,`canal ${i}: ${[...a]} contra ${[...b]}`);
  assert.above(Math.abs(a[0]-40)+Math.abs(a[2]-200),20,'o filtro mudou a cor');
  assert.ok(!ink(x,1025,700,40,40),'nada fora do desenho');
 });
 it('desenho fora da tela é pintado direto, sem filtro e sem tela auxiliar',()=>{
  const {x,filters}=watched(320,200);x.translate(-500,-500);let got=null;
  const r=paintFiltered(x,'contrast(1.2)',{x0:-10,y0:-10,x1:10,y1:10},y=>{got=y;return 'ok';});
  assert.equal(r?.value,'ok');assert.equal(got,x);assert.equal(filters(),0);
 });
 it('figura e plantação pintadas numa tela 4K: sem filtro no destino e desenhadas no lugar',async()=>{
  await loadPaintedArt();
  const worker={faction:'victorian',arch:'industrial',dir:3,anim:'walk',frame:2,color:'#3468ab',shape:'square'};
  assert.ok(paintedUnitReady('worker',worker),'folha pintada do operário');assert.ok(paintedBuildingReady('farm','industrial'),'folha da plantação');
  const {x,filters}=watched(3840,2160);
  x.translate(1200.3,900.6);x.scale(2.5,2.5);paintPerson(x,'worker',worker);
  x.setTransform(1,0,0,1,0,0);x.translate(2400.3,900.6);x.scale(2.5,2.5);
  assert.ok(paintPaintedBuilding(x,{type:'farm',size:2},{arch:'industrial',complete:true,farmTone:1}));
  assert.equal(filters(),0,'filtro na tela de destino');assert.equal(x.filter,'none');
  assert.ok(ink(x,1100,750,200,200),'figura no lugar');assert.ok(ink(x,2200,700,400,300),'plantação no lugar');
  assert.ok(!ink(x,0,0,800,600),'nada longe dos desenhos');
 });
});
