import {describe,it,assert} from './harness.js';
import {REGIONAL_ATLASES,loadRegionalArt,regionalUnitId,regionalUnitReady,regionalColumn,regionalMotionColumn,regionalArtInfo,paintRegionalPose,setRegionalArchitectures,regionalReady,paintRegionalCycle,cycleFrames} from '../src/render/regional-units.js';
import {paintPerson,personBox,personKey} from '../src/render/figures.js';
import {paintCart,paintBarge,CART_BOX,BARGE_BOX,cartKey} from '../src/render/industrial.js';
import {paintCaravan,CARAVAN_BOX,paintTower,TOWER_BOX,towerKey,paintBoat,BOAT_BOX,boatKey} from '../src/render/sprites.js';

describe('regional-units',()=>{
 it('loads all complete directional atlases and invalidates fallback caches',async()=>{
  const before=personKey('archer',{arch:'nihon'}),cartBefore=cartKey({});
  assert.ok((await loadRegionalArt()).every(Boolean));
  assert.ok(before!==personKey('archer',{arch:'nihon'}));assert.ok(cartBefore!==cartKey({}));
  const infos=regionalArtInfo();assert.ok(infos.length===Object.keys(REGIONAL_ATLASES).length);
  for(const s of infos){assert.ok(s.frames===REGIONAL_ATLASES[s.id]*8,s.id);assert.ok(s.body>20,s.id);assert.ok(s.cells.every(c=>c.count>80),s.id);}
  for(const s of infos.filter(s=>s.id.endsWith('-motion')))for(const c of s.cells)
   assert.ok(c.count/(c.sw*c.sh)<.8,s.id+' opaque cell background');
 });
 it('new cycles have distinct painted phases in every direction',async()=>{
  await setRegionalArchitectures([null,'nihon']);
  for(const id of ['reed-boat','siege-tower','nihon-cavalry'])for(let dir=0;dir<8;dir++){
   const frames=[];
   for(let frame=0;frame<cycleFrames(id);frame++){
    const c=document.createElement('canvas');c.width=c.height=240;const x=c.getContext('2d');x.translate(120,170);
    assert.ok(paintRegionalCycle(x,id,{dir,frame},70,100));frames.push(c.toDataURL());
   }
   assert.equal(new Set(frames).size,cycleFrames(id),id+'/'+dir);
  }
 });
 it('resolves regional identities without changing other chapters',()=>{
  assert.ok(regionalUnitId('archer',{arch:'nihon',faction:'lagash'})==='nihon-archer');
  assert.ok(regionalUnitId('horseman',{arch:'nihon'})==='nihon-cavalry');
  assert.ok(regionalUnitId('spearman',{arch:'banco'})==='banco-spearman');
  assert.ok(regionalUnitId('worker',{arch:'nihon'})===null);
  assert.ok(regionalUnitId('horseman',{arch:'banco'})===null);
  assert.ok(!regionalUnitReady('archer',{arch:'unknown'}));
 });
 it('release and reaction follow existing six-frame combat timing; death stays fallen',()=>{
  assert.ok(regionalColumn({anim:'attack',frame:2})===3);assert.ok(regionalColumn({anim:'attack',frame:3})===4);
  assert.ok(regionalColumn({anim:'attack',frame:4})===0);assert.ok(regionalColumn({anim:'hurt'})===5);
  assert.ok(regionalColumn({anim:'die',frame:5,hurt:true})===7);assert.ok(regionalColumn({anim:'die',frame:50})===7);
 });
 it('every combat direction and state fits the renderer boxes at native and 2x scale',()=>{
  for(const [arch,type] of [['nihon','archer'],['nihon','horseman'],['banco','archer'],['banco','spearman'],['coast','archer'],['feitoria','archer']])
   for(const scale of [1,2])for(let dir=0;dir<8;dir++)for(const anim of ['idle','walk','attack','hurt','die'])for(const frame of [0,2,3,5,11]){
    check((x)=>paintPerson(x,type,{arch,dir,anim,frame,color:'#396e9a',shape:'square',compact:true}),personBox(anim,type),scale,`${arch}/${type}/${dir}/${anim}/${frame}`);
   }
 });
 it('all transport directions, cargo and held indicators fit their cache boxes',()=>{
  for(let dir=0;dir<8;dir++)for(let frame=0;frame<8;frame++)for(const cargo of [null,'coal','food','wood']){
   const o={dir,frame,cargo,walking:true,moving:true,color:'#396e9a',shape:'square',held:frame===7};
   check(x=>paintCart(x,o),CART_BOX,2,'cart');
   for(const side of [-1,0,1])check(x=>paintBarge(x,{...o,side}),BARGE_BOX,2,'barge');
   check(x=>paintCaravan(x,o),CARAVAN_BOX,2,'caravan');
  }
 });
 it('source alpha produces clean empty corners rather than rectangular backdrops',()=>{
  for(const s of regionalArtInfo()){
   const c=document.createElement('canvas');c.width=c.height=160;const x=c.getContext('2d');x.translate(80,120);
   assert.ok(paintRegionalPose(x,s.id,{dir:0,frame:0},70,100));
   const d=x.getImageData(0,0,160,160).data;let corners=0;
   for(let y=0;y<160;y++)for(let xx=0;xx<160;xx++)if((xx<12||xx>148)&&d[(y*160+xx)*4+3]>32)corners++;
   assert.ok(corners===0,s.id);
  }
 });
 it('chapter switches release unused atlases and reload without stale promises',async()=>{
  await setRegionalArchitectures(['industrial']);assert.ok(regionalReady('industrial-horse'));assert.ok(!regionalReady('nihon-archer'));
  assert.ok(regionalArtInfo().length===6);
  await setRegionalArchitectures(['nihon']);assert.ok(regionalReady('nihon-archer'));assert.ok(!regionalReady('industrial-horse'));
  await setRegionalArchitectures(['industrial']);assert.ok(regionalReady('industrial-horse'));
 });
 it('four locomotion phases and two recovery phases preserve attack timing',()=>{
  assert.deepEqual([0,3,6,9].map(frame=>regionalMotionColumn({anim:'walk',frame})),[0,1,2,3]);
  assert.equal(regionalMotionColumn({anim:'attack',frame:3}),null);
  assert.equal(regionalMotionColumn({anim:'attack',frame:4}),4);
  assert.equal(regionalMotionColumn({anim:'attack',frame:5}),5);
  assert.equal(regionalMotionColumn({anim:'die',frame:5}),null);
 });
 it('tower states, assault bridge and reed boat fit all eight directions',async()=>{
  await setRegionalArchitectures([null]);assert.ok(regionalReady('siege-tower'));assert.ok(regionalReady('reed-boat'));
  for(let dir=0;dir<8;dir++)for(let frame=0;frame<8;frame++)for(const dmg of [false,true]){
   const a=dir*Math.PI/4,o={dir,frame,dmg,moving:true,color:'#396e9a',shape:'square',up:true,dx:Math.round(Math.cos(a)*32),dy:Math.round(Math.sin(a)*16)};
   check(x=>paintTower(x,o),TOWER_BOX,2,'tower');check(x=>paintTower(x,{...o,destroyed:true}),TOWER_BOX,2,'wreck');
   for(const cargo of [null,'food','wood','copper'])check(x=>paintBoat(x,{...o,cargo,tradeBlocked:frame===3}),BOAT_BOX,2,'reed boat');
  }
  assert.notEqual(towerKey({dir:0,dmg:false}),towerKey({dir:0,dmg:true}));
  assert.notEqual(boatKey({dir:0}),boatKey({dir:4}));
  assert.notEqual(boatKey({shape:'star'}),boatKey({shape:'hexagon'}));
  assert.notEqual(cartKey({shape:'square'}),cartKey({shape:'triangle'}));
 });
});
function check(paint,box,scale,name){
 const c=document.createElement('canvas');c.width=c.height=280*scale;const x=c.getContext('2d',{willReadFrequently:true});
 x.translate(140*scale,140*scale);x.scale(scale,scale);paint(x);
 const d=x.getImageData(0,0,c.width,c.height).data;let ink=0,out=0;
 for(let y=0;y<c.height;y++)for(let xx=0;xx<c.width;xx++)if(d[(y*c.width+xx)*4+3]>40){ink++;if(xx<(140+box.x0)*scale-1||xx>(140+box.x1)*scale+1||y<(140+box.y0)*scale-1||y>(140+box.y1)*scale+1)out++;}
 assert.ok(ink>10,name+' empty');assert.ok(out===0,name+' clipped pixels: '+out);
}
