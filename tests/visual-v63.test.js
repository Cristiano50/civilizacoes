import {describe,it,assert} from './harness.js';
import {Camera} from '../src/render/iso.js';
import {interfaceScale} from '../src/ui/display-scale.js';
describe('Continuidade visual e telas grandes',()=>{
 it('redimensionamento preserva centro em diferentes resoluções e durante zoom',()=>{
  const c=new Camera();c.centerOn(47,38);
  for(const [w,h] of [[1920,1080],[3840,2160],[1366,768]]){
   c.zoomStep(1,100,80);c.update(100);c.update(170);const before=c.centerWorld();
   c.resize(w,h);const after=c.centerWorld();
   assert.ok(Math.abs(after.x-before.x)<1e-9&&Math.abs(after.y-before.y)<1e-9);assert.equal(c.animating,false);
  }
 });
 it('interface cresce em 4K, respeita ajuste manual e pode desativar adaptação',()=>{
  assert.equal(interfaceScale(1920,1080),1);assert.equal(interfaceScale(3840,2160),1.6);
  assert.equal(interfaceScale(3840,2160,1.25,false),1.25);assert.equal(interfaceScale(1366,768),1);
  assert.equal(interfaceScale(3840,2160,1.5),2);
 });
 it('novas folhas possuem transparência real nos cantos',async()=>{
  for(const id of ['radar','attackHelicopter','transportHelicopter','regional-trees','food','extraction']){
   const im=new Image();im.src=new URL('../art/painted/v63/'+id+'.png',import.meta.url);await im.decode();
   const c=document.createElement('canvas');c.width=im.width;c.height=im.height;const x=c.getContext('2d');x.drawImage(im,0,0);
   for(const [u,v] of [[0,0],[im.width-1,0],[0,im.height-1],[im.width-1,im.height-1]])assert.ok(x.getImageData(u,v,1,1).data[3]<10,id+' fundo indevido');
  }
 });
});
