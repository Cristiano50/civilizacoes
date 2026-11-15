import {describe,it,assert} from './harness.js';
import {loadResidenceArt,residenceStage,residenceArtInfo,residenceTop,paintResidence} from '../src/render/residence-art.js';
import {buildingBox,buildingKey} from '../src/render/sprites.js';
import {nihonThumbnail} from '../src/render/nihon.js';
import {newGame,buildings} from './helpers.js';
import {Renderer} from '../src/render/renderer.js';
const states=[{complete:false,progress:.1},{complete:false,progress:.5},{complete:false,progress:.9},{complete:true,dmg:0},{complete:true,dmg:1},{complete:true,dmg:2}];
describe('Residência japonesa: arte e estados',()=>{
 it('três etapas de obra e dois níveis de dano, reparo volta ao intacto',()=>{assert.deepEqual(states.map(residenceStage),[0,1,2,3,4,5]);assert.equal(residenceStage({complete:true,dmg:0}),3);assert.equal(residenceStage({complete:false,progress:.3}),1);assert.equal(residenceStage({complete:false,progress:.7}),2);});
 it('seis células possuem margem e conteúdo isolado',async()=>{assert.ok(await loadResidenceArt());const {cells}=residenceArtInfo();assert.equal(cells.length,6);for(const c of cells){assert.ok(c.r-c.l>100);assert.ok(c.l>2&&c.t>2&&c.r<c.sw-3&&c.b<c.sh-3);}});
 it('todos os estados cabem no recorte e medem o topo real',async()=>{await loadResidenceArt();const box=buildingBox('center',3),c=document.createElement('canvas');c.width=c.height=420;const x=c.getContext('2d',{willReadFrequently:true});for(const o of states){x.clearRect(0,0,420,420);x.save();x.translate(210,210);paintResidence(x,o);x.restore();const data=x.getImageData(0,0,420,420).data;let top=420;for(let yy=0;yy<420;yy++)for(let xx=0;xx<420;xx++)if(data[(yy*420+xx)*4+3]>40){top=Math.min(top,yy);assert.ok(xx>=210+box.x0&&xx<210+box.x1&&yy>=210+box.y0&&yy<210+box.y1,'arte cortada');}assert.ok(Math.abs(210-top-residenceTop(o))<2);}});
 it('chaves de cache distinguem obra, danos e intacto',()=>{const keys=states.map(o=>buildingKey({type:'center',size:3},{...o,arch:'nihon'}));assert.equal(new Set(keys).size,6);});
 it('miniatura está disponível e mantém cache estável após carregar',async()=>{const url=nihonThumbnail('center');await loadResidenceArt();const final=nihonThumbnail('center');assert.ok(final.startsWith('data:image/png'));assert.equal(final,nihonThumbnail('center'));assert.ok(url);});
 it('residência mantém terreno 3×3 e barra acompanha cada estado',async()=>{await loadResidenceArt();const g=await newGame({scenario:'jp_sakai'}),e=buildings(g,1,'center')[0],r={ownerStyle:()=>({arch:'nihon'})};assert.equal(e.size,3);for(const o of states){Object.assign(e,{complete:o.complete,progress:(o.progress||1)*g.data.buildings.center.buildTime,hp:g.data.buildings.center.hp*(o.dmg===2?.2:o.dmg===1?.5:1)});assert.equal(Renderer.prototype.buildingTop.call(r,e,g),residenceTop(o));}});
});

