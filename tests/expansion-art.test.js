import {describe,it,assert} from './harness.js';
import {data,newGame,place} from './helpers.js';
import {loadExpansionArt,expansionInfo,expansionBuildings,expansionThumbnail,roleIds,portraitURL} from '../src/render/expansion-art.js';
import {paintBuilding,paintRubble,paintCaravan,buildingBox,CARAVAN_BOX,Sprites,buildingKey,caravanKey} from '../src/render/sprites.js';
import {paintPerson,personBox} from '../src/render/figures.js';
import {Renderer} from '../src/render/renderer.js';
import {stateHash} from '../src/core/save.js';
const style={faction:'lagash',color:'#2f6fd6',shape:'square',stage:2,complete:true,progress:1,dmg:0,dir:0,frame:0};
function bounded(box,paint,name) {
  const c=document.createElement('canvas');c.width=600;c.height=600;
  const x=c.getContext('2d');x.translate(300,300);paint(x);
  const p=x.getImageData(0,0,600,600).data;let count=0;
  for(let y=0;y<600;y++)for(let xx=0;xx<600;xx++)if(p[(y*600+xx)*4+3]>32){
    count++;assert.ok(xx-300>=box.x0-1&&xx-300<=box.x1+1&&y-300>=box.y0-1&&y-300<=box.y1+1,name+' fora da caixa');
  }
  assert.above(count,25,name+' vazio');return c.toDataURL();
}
describe('Arte integrada da expansão',()=>{
  it('carrega todos os atlases, quadros e miniaturas próprios',async()=>{
    await loadExpansionArt();const infos=expansionInfo();assert.equal(infos.length,17);
    for(const a of infos){assert.equal(a.frames,a.type.endsWith('-walk')?64:a.type==='wall'?16:a.type==='gate-directions'?8:a.type==='caravan'||a.type.startsWith('formation')?32:4);for(const c of a.cells){assert.above(c.w,10,a.type);assert.above(c.h,10,a.type);}}
    assert.equal(new Set(expansionBuildings.map(expansionThumbnail)).size,9);
  });
  it('obra, dano e ruína cabem no recorte em todos os novos edifícios',async()=>{
    const d=await data();
    for(const type of expansionBuildings){const b={type,size:d.buildings[type].size},box=buildingBox(type,b.size),images=[];
      for(const o of [{...style,complete:false,progress:.2},{...style,complete:false,progress:.6},style,{...style,dmg:2}])images.push(bounded(box,x=>paintBuilding(x,b,o),type));
      images.push(bounded(box,x=>paintRubble(x,type,b.size,style),type+' ruína'));assert.equal(new Set(images).size,5,type+' estados distintos');
    }
  });
  it('caravana e formações cobrem oito direções sem cortes e sem quadros vazios',()=>{
    for(const type of ['caravan','lagash','umma']){const poses=[];
      for(let dir=0;dir<8;dir++)for(let frame=0;frame<12;frame++){
        const o={...style,dir,frame,walking:true,cargo:'food',line:true,anim:frame===3?'attack':'walk',faction:type};
        poses.push(bounded(type==='caravan'?CARAVAN_BOX:personBox('walk'),x=>type==='caravan'?paintCaravan(x,o):paintPerson(x,'spearman',o),type));
      }
      assert.above(new Set(poses).size,15,type+' direções e passos');
    }
    assert.notEqual(caravanKey({...style,dir:0}),caravanKey({...style,dir:1}));
    assert.notEqual(buildingKey({type:'wall',size:1},{...style,wallVariant:0}),buildingKey({type:'wall',size:1},{...style,wallVariant:1}));
  });
  it('seis retratos disponíveis e decodificáveis',async()=>{
    for(const id of roleIds){const im=new Image();im.src=portraitURL(id);await im.decode();assert.above(im.naturalWidth,200,id);}
  });
  it('desenha muralhas vizinhas sem alterar o estado da partida',async()=>{
    const g=await newGame(),c=document.createElement('canvas');c.width=800;c.height=600;
    const r=new Renderer(c,{},{});r.cam.cx=20;r.cam.cy=20;r.vt=0;r.anim=new Map();r.sprites=new Sprites();
    const a=place(g,'wall',1,20,20),b=place(g,'wall',1,21,20);const before=stateHash(g);
    for(const e of [a,b])r.drawEntity(g,{e,c:{x:e.x+.5,y:e.y+.5},remembered:false},{pid:1,revealAll:false,running:true});
    assert.equal(stateHash(g),before);
  });
});

