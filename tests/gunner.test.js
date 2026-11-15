import {describe,it,assert} from './harness.js';
import {newGame,spawn} from './helpers.js';
import {gunState,gunCycle,gunStatusText} from '../src/core/gun-state.js';
import {serialize,deserialize,stateHash} from '../src/core/save.js';
import {loadGunnerArt,gunnerReady,gunnerCell,gunnerArtInfo,GUNNER_BOX} from '../src/render/gunner-art.js';
import {personKey} from '../src/render/figures.js';
const setup=async()=>{const g=await newGame({scenario:'jp_sakai'}),u=spawn(g,'arquebusier',1,10,10);g.s.players[1].resources.saltpeter=10;return {g,u};};
describe('Arcabuzeiro: ciclo e leitura',()=>{
 it('repouso novo e consultas não alteram simulação',async()=>{const {g,u}=await setup(),before=stateHash(g);assert.equal(gunCycle(g,u).phase,'ready');gunStatusText(gunCycle(g,u));assert.equal(stateHash(g),before);});
 it('chuva bloqueia, caixa protege e falta de salitre tem precedência',async()=>{const {g,u}=await setup();g.s.season={index:g.data.seasons.phases.findIndex(p=>p.rain)};assert.equal(gunState(g,u),'wet');g.s.players[1].techs.lacquerBox=true;assert.equal(gunState(g,u),'slow');g.s.players[1].resources.saltpeter=0;assert.equal(gunState(g,u),'dry');});
 it('última carga mantém disparo e recarga depois de consumir salitre',async()=>{const {g,u}=await setup();g.s.players[1].resources.saltpeter=0;u.atkT=g.s.tick;u.cd=6;u.gunAttack={tick:u.atkT,mode:'shot',duration:6};assert.equal(gunCycle(g,u).phase,'fire');g.s.tick+=2;assert.equal(gunCycle(g,u).frame,2);g.s.tick+=10;u.cd=4.8;assert.equal(gunCycle(g,u).phase,'reload');assert.equal(gunCycle(g,u).state,'dry');});
 it('recarga percorre quatro poses até o fim, inclusive sob chuva',async()=>{const {g,u}=await setup();u.atkT=g.s.tick;u.gunAttack={tick:u.atkT,mode:'shot',duration:12};const frames=[];for(const age of [5,35,65,95]){g.s.tick=u.atkT+age;u.cd=12-age*.1;const c=gunCycle(g,u);assert.equal(c.phase,'reload');frames.push(c.frame);}assert.deepEqual(frames,[0,1,2,3]);g.s.tick=u.atkT+120;u.cd=0;assert.equal(gunCycle(g,u).phase,'ready');});
 it('golpe próximo não dispara nem recebe animação de recarga',async()=>{const {g,u}=await setup();u.atkT=g.s.tick;u.cd=1.6;u.gunAttack={tick:u.atkT,mode:'melee',duration:1.6};assert.equal(gunCycle(g,u).phase,'melee');g.s.tick+=6;assert.equal(gunCycle(g,u).phase,'ready');});
 it('salvar e carregar preserva ciclo e tempo restante',async()=>{const {g,u}=await setup();u.atkT=g.s.tick-25;u.cd=3.5;u.gunAttack={tick:u.atkT,mode:'shot',duration:6};const before=gunCycle(g,u),copy=deserialize(g.data,serialize(g));assert.deepEqual(gunCycle(copy,copy.s.entities.get(u.id)),before);});
 it('mensagens possuem motivo e tempo em português e inglês',()=>{const c={state:'wet',phase:'reload',remaining:2};assert.ok(gunStatusText(c).includes('2.0 s'));assert.ok(gunStatusText(c).includes('Chuva'));assert.ok(gunStatusText({...c,state:'dry'},true).includes('No saltpeter'));});
 it('poses de ataque, recarga, golpe e dano têm chaves diferentes',()=>{const keys=['attack','reload','melee','hurt'].map(anim=>personKey('arquebusier',{anim,frame:0,dir:1}));assert.equal(new Set(keys).size,4);});
 it('todas as ações preservam as oito direções sem espelhamento',()=>{for(const anim of ['idle','walk','attack','reload','melee','hurt','die'])for(let dir=0;dir<8;dir++)assert.equal(Math.floor(gunnerCell({anim,dir,frame:2}).index/4),dir);});
 it('seis folhas completas, com 192 células dentro do recorte',async()=>{await loadGunnerArt();assert.ok(gunnerReady());for(const [name,s] of Object.entries(gunnerArtInfo())){assert.equal(s.cells.length,32);for(const c of s.cells){assert.ok(c.r>c.l&&c.b>c.t,name);assert.ok(c.l>0&&c.r<c.sw-1&&c.t>0&&c.b<c.sh-1,name+' margem');assert.ok((c.l-c.sw/2)*s.scale>=GUNNER_BOX.x0&& (c.r-c.sw/2)*s.scale<=GUNNER_BOX.x1,name+' recorte');}}});
});

