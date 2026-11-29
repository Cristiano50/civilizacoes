import {motorGain} from '../src/audio/soundscape.js';
// Som e música, verificados sem ouvir: cada efeito é renderizado num contexto offline e
// medido (soa, termina em silêncio, não satura); a música só usa notas da escala e é
// reproduzível pela semente; volumes, silêncio, repetição rápida e som posicional.

import { describe, it, assert } from './harness.js';
import { CUES, TIERS, FOLEY } from '../src/audio/synth.js';
import { Sound, spatial, renderCue } from '../src/audio/sound.js';
import { composePiece, renderMusic, SCALE_HZ, freqOf } from '../src/audio/music.js';

function measure(buf, from = 0, to = Infinity) {
  let peak = 0, sum = 0, n = 0, bad = false;
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const d = buf.getChannelData(c);
    const a = Math.floor(from * buf.sampleRate), b = Math.min(d.length, Math.floor(to * buf.sampleRate));
    for (let i = a; i < b; i++) {
      const x = d[i];
      if (!Number.isFinite(x)) bad = true;
      peak = Math.max(peak, Math.abs(x));
      sum += x * x; n++;
    }
  }
  return { peak, rms: Math.sqrt(sum / Math.max(1, n)), bad };
}

// Volume percebido aproximado: o maior RMS em janelas de 50 ms (passo de 10 ms), em dBFS.
// Para sons curtos, representa melhor o que se ouve do que o RMS do som inteiro.
export function loudness(buf) {
  const sr = buf.sampleRate, win = Math.round(sr * 0.05), hop = Math.round(sr * 0.01);
  const chans = [...Array(buf.numberOfChannels).keys()].map((c) => buf.getChannelData(c));
  let best = 0;
  for (let s = 0; s + win <= chans[0].length; s += hop) {
    let sum = 0;
    for (const d of chans) for (let i = s; i < s + win; i++) sum += d[i] * d[i];
    best = Math.max(best, sum / (win * chans.length));
  }
  return 20 * Math.log10(Math.sqrt(best) + 1e-9);
}

const VARIANTS = (name) => (name === 'select' ? ['civil', 'military', 'building', 'other'] : name === 'hit' || name in FOLEY ? [0, 0.43, 0.86] : [0]);
const notes = (p) => p.events.filter((e) => e.kind === 'note');

describe('Som e música', () => {
  it('cada efeito soa, termina em silêncio e não satura', async () => {
    const problems = [];
    for (const [name, def] of Object.entries(CUES)) {
      for (const v of VARIANTS(name)) {
        const buf = await renderCue(name, v);
        const all = measure(buf), tail = measure(buf, def.dur + 0.25);
        if (all.bad) problems.push(`${name}: valor inválido`);
        if (all.peak < 0.01) problems.push(`${name}: mudo`);
        if (all.peak > 0.6) problems.push(`${name}: pico ${all.peak.toFixed(2)}`);
        if (tail.rms > 0.002) problems.push(`${name}: ainda soa depois de ${def.dur} s`);
      }
    }
    assert.equal(problems.length, 0, problems.join('; '));
  });

  it('cada efeito fica na faixa de volume da sua função (±2,5 dB)', async () => {
    const off = [];
    for (const [name, def] of Object.entries(CUES)) {
      assert.ok(def.tier in TIERS, `${name}: faixa desconhecida ${def.tier}`);
      for (const v of VARIANTS(name)) {
        const db = loudness(await renderCue(name, v));
        if (Math.abs(db - TIERS[def.tier]) > 2.5) off.push(`${name}${VARIANTS(name).length > 1 ? ':' + v : ''} ${db.toFixed(1)} dB (${def.tier} = ${TIERS[def.tier]})`);
      }
    }
    assert.equal(off.length, 0, off.join('; '));
    // A ordem das faixas é o que importa para o jogador: alerta acima de tudo, interface abaixo.
    assert.ok(TIERS.alert > TIERS.strong && TIERS.strong > TIERS.mid && TIERS.mid > TIERS.soft && TIERS.soft > TIERS.texture && TIERS.texture > TIERS.ui);
  });

  it('o painel de audição tem nome para cada efeito nos dois idiomas', async () => {
    const pt = await (await fetch('../data/locales/pt-BR.json')).json();
    const en = await (await fetch('../data/locales/en.json')).json();
    const missing = [];
    for (const name of Object.keys(CUES)) {
      const keys = name === 'select' ? VARIANTS('select').map((v) => 'snd.select.' + v) : ['snd.' + name];
      for (const k of keys) if (!(k in pt) || !(k in en)) missing.push(k);
    }
    assert.equal(missing.length, 0, missing.join(', '));
  });

  it('música: só notas da escala, na ordem, e a mesma semente dá a mesma peça', () => {
    const p = composePiece(5);
    assert.equal(JSON.stringify(p), JSON.stringify(composePiece(5)));
    assert.notEqual(JSON.stringify(notes(p)), JSON.stringify(notes(composePiece(6))), 'sementes diferentes deveriam variar a melodia');
    assert.ok(notes(p).length >= 30, `só ${notes(p).length} notas`);
    assert.ok(p.events.every((e, i, a) => i === 0 || a[i - 1].t <= e.t), 'eventos fora de ordem');
    for (let seed = 1; seed <= 40; seed++) {
      const q = composePiece(seed);
      for (const e of q.events) if (e.freq) assert.ok(SCALE_HZ.has(Math.round(e.freq * 100) / 100), `semente ${seed}: ${e.freq} Hz fora da escala`);
      assert.ok(notes(q).every((e) => e.freq >= freqOf(5) - 0.01 && e.freq <= freqOf(11) + 0.01), `semente ${seed}: melodia fora da faixa ré 4–fá 5`);
    }
  });

  it('música renderizada: audível, sem saturar; a tensão acrescenta o tambor', async () => {
    const calm = measure(await renderMusic(30, { seed: 3, mood: 'calm' }));
    const tense = measure(await renderMusic(30, { seed: 3, mood: 'tension' }));
    assert.ok(!calm.bad && !tense.bad, 'valor inválido');
    assert.ok(calm.rms > 0.01 && calm.rms < 0.15, `calma: rms ${calm.rms.toFixed(4)}`);
    assert.ok(calm.peak < 0.6 && tense.peak < 0.6, `picos ${calm.peak.toFixed(2)} / ${tense.peak.toFixed(2)}`);
    assert.ok(tense.rms > calm.rms, `tensão ${tense.rms.toFixed(4)} × calma ${calm.rms.toFixed(4)}`);
  });

  it('volume zero, silêncio, repetição rápida e excesso de vozes descartam o efeito', () => {
    const settings = { sfxVolume: 0.7, musicVolume: 0.45, muted: false };
    const s = new Sound(settings, { context: new OfflineAudioContext(2, 22050, 22050) });
    assert.ok(s.play('hit'), 'primeiro golpe deveria tocar');
    assert.ok(!s.play('hit'), 'repetição imediata deveria ser descartada');
    assert.ok(s.play('click'));
    settings.muted = true;
    assert.ok(!s.play('order'), 'silenciado');
    settings.muted = false; settings.sfxVolume = 0;
    assert.ok(!s.play('order'), 'volume zero');
    settings.sfxVolume = 0.7;
    assert.ok(!s.play('order', { gain: 0 }), 'longe demais da tela');
    assert.ok(!s.play('inexistente'));
    for(let i=0;i<24;i++)s.play('click',{group:'capacity-'+i});
    assert.ok(!s.play('order'), 'vozes demais');
    for(const v of s.active)v.p.disconnect();s.active=[];s.voices=0;
    assert.ok(s.play('order'));
  });

  it('som posicional: centro da tela cheio, borda mais baixa e de lado, longe some', () => {
    const cam = { w: 1000, h: 600, toScreen: (x, y) => ({ x, y }) };
    const mid = spatial(cam, 500, 300), right = spatial(cam, 1000, 300), far = spatial(cam, 2200, 300);
    assert.equal(mid.gain, 1);
    assert.equal(mid.pan, 0);
    assert.ok(right.gain < 1 && right.gain > 0.5 && right.pan > 0.5, JSON.stringify(right));
    assert.equal(far.gain, 0);
    assert.ok(spatial(cam, 0, 300).pan < -0.5);
  });
});

import {shotCue,impactCue,wreckCue} from '../src/audio/combat.js';
import {movementCue,SettlementAmbience} from '../src/audio/ambience.js';
import {MusicPlayer,THEMES,musicTheme} from '../src/audio/music.js';
import {DEFAULT_SETTINGS} from '../src/ui/profile.js';
import {updateProjectiles} from '../src/core/systems.js';
const mix=()=>new Sound({...DEFAULT_SETTINGS},{context:new OfflineAudioContext(2,22050*4,22050)});
describe('Áudio v49: integração e batalha',()=>{
  it('era 8 distingue armas, impactos e destroços',()=>{
    assert.equal(shotCue('tank','gunshot'),'tankShot');
    assert.equal(shotCue('machineGun','gunshot'),'machineBurst');
    assert.equal(shotCue('gasMortar','cannon'),'mortarShot');
    assert.equal(shotCue('bomber','bomb'),'bombFall');
    assert.equal(impactCue('bomber','bomb','building'),'shellImpact');
    assert.equal(impactCue('gasMortar','cannon','infantry'),'gasImpact');
    assert.equal(wreckCue('truck','unit','transport'),'vehicleWreck');
    assert.equal(wreckCue('wagon','unit','vehicle'),'collapse');
    assert.equal(wreckCue('bomber','unit','air'),'aircraftCrash');
  });
  it('200 pedidos de som preservam quatro vagas para avisos',()=>{
    const s=mix();let accepted=0;
    for(let i=0;i<200;i++)if(s.play('footstep',{group:'unit-'+i}))accepted++;
    assert.equal(accepted,20);assert.equal(s.active.length,20);
    assert.ok(s.play('hunger'));assert.ok(s.play('alert'));assert.ok(s.play('gasAlert'));assert.ok(!s.play('warn'));assert.equal(s.active.filter(v=>v.alertRank).length,1);
    assert.equal(s.active.length,21);
    assert.ok(s.play('victory'),'resultado substitui aviso');assert.equal(s.active.length,21);
    assert.ok(!s.play('footstep',{group:'extra'}),'efeito secundário não rouba aviso');
  });
  it('avisos, ambiente e efeitos possuem controles independentes',()=>{
    const s=mix();s.settings.sfxVolume=0;s.apply();assert.ok(s.play('alert'));assert.ok(!s.play('rifleShot'));
    s.settings.alertVolume=0;s.settings.sfxVolume=.7;s.apply();assert.ok(!s.play('gasAlert'));assert.ok(s.play('rifleShot'));
    s.settings.muted=true;assert.ok(!s.play('victory'));
  });
  it('avisos abaixam música e ambiente; modo compacto aumenta compressão',async()=>{
    const s=mix();s.play('gasAlert');assert.ok(s.alertUntil>s.ctx.currentTime);
    s.settings.compactAudio=true;s.apply();assert.equal(s.compressor.ratio.value,8);
    const b=await s.ctx.startRendering();assert.ok(measure(b).peak<.98);s.cleanup();assert.equal(s.active.length,0);assert.equal(s.alertUntil,0);
  });
  it('mistura de batalha com música não satura nem produz valores inválidos',async()=>{
    const s=mix();s.setTheme('greatwar');s.music.mood='tension';s.music.gain.gain.value=1;s.music.drums.gain.value=1;
    for(const e of composePiece(7,'greatwar').events)if(e.t<4)s.music.play(e,e.t);
    for(const n of ['rifleShot','machineBurst','tankShot','cannonShot','mortarShot','shellImpact','metalImpact','vehicleWreck','aircraftCrash','gasImpact','alert'])s.play(n);
    const m=measure(await s.ctx.startRendering());assert.ok(!m.bad&&m.peak<.98&&m.rms>.005,JSON.stringify(m));
  });
  it('as seis famílias musicais são audíveis e têm duração coerente',async()=>{
    for(const theme of Object.keys(THEMES)){
      const p=composePiece(5,theme);assert.ok(p.events.every(e=>e.t>=0&&e.t<p.length));
      const m=measure(await renderMusic(16,{theme}));assert.ok(!m.bad&&m.rms>.005&&m.peak<.6,theme+JSON.stringify(m));
    }
    assert.notEqual(composePiece(5,'japan').length,composePiece(5,'greatwar').length);
  });
  it('a mudança de tema preserva a peça atual e a fase musical',()=>{
    const s=mix(),p=composePiece(2);s.music.piece=p;s.music.i=12;s.setTheme('industrial');assert.equal(s.music.piece,p);assert.equal(s.music.i,12);
    assert.equal(musicTheme({s:{players:[null,{era:8}],scenarioId:'a'},data:{scenarios:{a:{chapter:1}}}},1),'greatwar');
  });
  it('movimentação distingue superfície, cascos, rodas e esteiras',()=>{
    assert.equal(movementCue({type:'worker'},{class:'civilian'},2),'wetStep');
    assert.equal(movementCue({type:'worker'},{class:'civilian'},0),'footstep');
    assert.equal(movementCue({type:'tank'},{class:'vehicle'},0),'trackRoll');
    assert.equal(movementCue({type:'horseman'},{class:'cavalry'},0),'hoofStep');
    assert.equal(movementCue({type:'fighter'},{air:true},0),null);
  });
  it('névoa oculta motores, passos e ambientes; pausa encerra as camadas',()=>{
    const a=new SettlementAmbience(),s=mix(),cam={w:100,h:100,toScreen:()=>({x:50,y:50}),toWorld:()=>({x:1,y:1})};
    const g={s:{tick:10,entities:new Map([[1,{id:1,kind:'unit',type:'tank',x:1,y:1}]]),map:{w:4,h:4,terrain:new Uint8Array(16).fill(1)},players:[null,{visible:new Uint8Array(16)}]},data:{units:{tank:{class:'vehicle'}},nodes:{},buildings:{}}};
    a.update(g,cam,1,s,true,false,0);g.s.entities.get(1).x=2;a.update(g,cam,1,s,true,false,200);
    assert.equal(a.scape.layers.size,0);assert.equal(s.active.length,0);
    g.s.players[1].visible.fill(1);a.update(g,cam,1,s,true,false,400);assert.ok(a.scape.layers.has('river'));
    a.update(g,cam,1,s,false,false,600);assert.equal(a.scape.layers.size,0);assert.equal(a.positions.size,0);
  });
});

import {newGame,spawn,data as gameData} from './helpers.js';
describe('Áudio v49: tempo e contexto',()=>{
 it('o impacto só é emitido no tick de chegada, separado do lançamento',async()=>{
   const g=await newGame(),a=spawn(g,'bomber',1,10,10),b=spawn(g,'worker',2,12,10);
   a.order={type:'attack',target:b.id};g.events=[];
   g.s.projectiles=[{attacker:{id:a.id,owner:1,type:'bomber',x:10,y:10},target:b.id,owner:2,damage:1,release:1,impact:4,effect:'bomb',x1:12,y1:10}];
   g.s.tick=1;updateProjectiles(g);assert.equal(g.events.filter(e=>e.type==='arrowReleased').length,1);assert.equal(g.events.filter(e=>e.type==='projectileImpact').length,0);
   g.s.tick=3;updateProjectiles(g);assert.equal(g.events.filter(e=>e.type==='projectileImpact').length,0);
   g.s.tick=4;updateProjectiles(g);const hit=g.events.find(e=>e.type==='projectileImpact');assert.ok(hit);assert.equal(hit.x,12);assert.equal(hit.sourceType,'bomber');assert.equal(g.s.projectiles.length,0);
 });
 it('campanhas do Índico e Japão recebem os perfis corretos',async()=>{
   const d=await gameData();
   for(const [id,expected] of [['ak_sargon','ancient'],['ml_kirina','sahel'],['in_diu','maritime'],['jp_sakai','japan'],['en_rainhill','industrial']]){
     assert.equal(musicTheme({s:{scenarioId:id,players:[null,{}]},data:d},1),expected,id);
   }
 });
});

import {addMotor,motorFamily} from '../src/audio/ambience.js';
import {CombatAudio,impactMaterial} from '../src/audio/combat.js';
import {SampleBank,SAMPLE_CUES} from '../src/audio/samples.js';
import {UnitResponses} from '../src/audio/responses.js';
describe('Áudio v50: motores, transições e gravações',()=>{
 it('motor parado continua audível e a posição independe da ordem das entidades',()=>{
  const a={},b={},left={gain:1,pan:-.6},right={gain:.7,pan:.6};addMotor(a,'engine',left,0);assert.ok(a.engine>0);addMotor(a,'engine',right,1);addMotor(b,'engine',right,1);addMotor(b,'engine',left,0);
  assert.ok(Math.abs(a.enginePan-b.enginePan)<1e-10);assert.ok(Math.abs(a.engineLoad-b.engineLoad)<1e-10);
  assert.equal(motorFamily({type:'tank'},{}),'tankEngine');assert.equal(motorFamily({type:'airship'},{air:true}),'airshipEngine');
 });
 it('desligar e retomar não reativa bordões da peça anterior',async()=>{
  const ctx=new OfflineAudioContext(2,22050*2,22050),m=new MusicPlayer(ctx,ctx.destination);m.setMood('calm');m.drone(0,10);const old=m.score;
  assert.equal(m.drones.size,2);m.setMood('off');m.setMood('calm');assert.notEqual(m.score,old);assert.equal(m.drones.size,0);
  const b=await ctx.startRendering();assert.ok(measure(b,.6).rms<.00001,'som antigo deve terminar');
 });
 it('os arquivos licenciados carregam, variam e terminam suavemente',async()=>{
  const ctx=new OfflineAudioContext(2,22050*2,22050),bank=new SampleBank(ctx);await bank.load();assert.equal(bank.failures.length,0,JSON.stringify(bank.failures));assert.equal(bank.buffers.size,Object.keys(SAMPLE_CUES).length);
  for(const [name,takes] of bank.buffers){assert.equal(takes.length,SAMPLE_CUES[name].files.length,name);for(const b of takes){const m=measure(b);assert.ok(!m.bad&&m.peak<=.551&&m.rms>.001,name+JSON.stringify(m));assert.equal(b.getChannelData(0)[b.length-1],0,name);}}
  const a=bank.buffers.get('rifleShot');assert.notEqual(a[0].getChannelData(0)[100],a[1].getChannelData(0)[100]);
  assert.ok(bank.play('rifleShot',ctx.destination,0,.43));assert.equal(bank.play('unknown',ctx.destination,0),false);
 });
 it('batalha com gravações mantém proteção de pico e prioridade',async()=>{
  const s=mix();await s.samples.load();
  for(let i=0;i<200;i++)s.play(i%2?'rifleShot':'machineBurst',{group:'formation-'+i,pan:i%2?-.4:.4});
  assert.ok(s.play('gasAlert'));assert.ok(s.active.length<=24);const m=measure(await s.ctx.startRendering());assert.ok(!m.bad&&m.peak<.98&&m.rms>.005,JSON.stringify(m));
 });
 it('recarga acompanha o tick, não o relógio externo, e respeita a névoa',()=>{
  const observer=new CombatAudio(),u={id:7,type:'rifleman',x:2,y:3,atkT:10},g={data:{units:{rifleman:{shot:{release:2},cooldown:2}}},s:{tick:12,entities:new Map([[7,u]])}},calls=[],sound={play:(n)=>calls.push(n)},cam={w:100,h:100,toScreen:()=>({x:50,y:50})};
  observer.release(g,{sourceId:7,sourceType:'rifleman'});observer.update(g,sound,cam,()=>true,true);assert.equal(calls.length,0);
  g.s.tick=14;observer.update(g,sound,cam,()=>true,false);assert.equal(calls.length,0);observer.update(g,sound,cam,()=>true,true);assert.equal(calls[0],'rifleBoltOpen');
  observer.release(g,{sourceId:7,sourceType:'rifleman'});g.s.tick=16;observer.update(g,sound,cam,()=>false,true);assert.equal(calls.length,1);assert.equal(observer.pending.size,0);
 });
 it('carro de guerra recebe impacto de madeira, alvenaria e metal são distintos',async()=>{
  const d=await gameData(),g={data:d};assert.equal(impactMaterial(g,'wagon','unit'),'wood');
  assert.equal(impactCue('rifleman','gunshot','vehicle','wood'),'woodImpact');assert.equal(impactCue('rifleman','gunshot','building','stone'),'stoneImpact');assert.equal(impactCue('rifleman','gunshot','vehicle','metal'),'metalImpact');
  assert.equal(movementCue({type:'locomotive'},{class:'train'},0),'railClack');
 });
 it('respostas locais não acumulam ordens nem interrompem a pronúncia ao desativar',()=>{
  let said=0,cancelled=0;const synth={speaking:false,getVoices:()=>[{localService:true,lang:'pt-BR'}],speak:()=>said++,cancel:()=>cancelled++},settings={...DEFAULT_SETTINGS},sound={duck:()=>{}},unit={kind:'unit',type:'worker'};
  const v=new UnitResponses(settings,sound,()=> 'pt-BR',synth,text=>({text}));assert.ok(v.say('select',unit,0));assert.ok(!v.say('move',unit,100));assert.equal(said,1);v.stop();assert.equal(cancelled,1);
  settings.unitVoices=false;synth.speaking=true;v.apply();assert.equal(cancelled,1,'não cancela uma voz que não pertence às respostas');
  const remote=new UnitResponses({...DEFAULT_SETTINGS},sound,()=> 'pt-BR',{...synth,getVoices:()=>[{localService:false,lang:'pt-BR'}]});assert.ok(!remote.available());
 });
 it('ambiente reproduz marcha lenta e encerra os motores ao perder visibilidade',()=>{
  const a=new SettlementAmbience(),s=mix(),cam={w:100,h:100,toScreen:()=>({x:50,y:50}),toWorld:()=>({x:1,y:1})};
  const g={s:{tick:10,entities:new Map([[1,{id:1,kind:'unit',type:'tank',x:1,y:1}]]),map:{w:4,h:4,terrain:new Uint8Array(16)},players:[null,{visible:new Uint8Array(16).fill(1)}]},data:{units:{tank:{class:'vehicle',speed:1.1}},nodes:{},buildings:{}}};
  a.update(g,cam,1,s,true,false,0);assert.ok(a.scape.layers.has('tankEngineL')&&a.scape.layers.has('tankEngineR'));assert.equal(a.positions.get(1).speed,0);
  g.s.players[1].visible.fill(0);a.update(g,cam,1,s,true,false,200);assert.equal(a.positions.size,0);g.s.players[1].visible.fill(1);g.s.entities.get(1).abroad=true;a.update(g,cam,1,s,true,false,400);assert.equal(a.positions.size,0,'portador fora do mapa fica silencioso');a.stop();assert.equal(a.scape.layers.size,0);
 });
});

import {SCENES,renderScene} from './audio-scenarios.js';
describe('Áudio v50: cenários de escuta',()=>{
 it('cidade, combate, chuva, navios e trens passam nos dois perfis de escuta',async()=>{
  for(const key of Object.keys(SCENES))for(const profile of ['full','small']){const m=measure(await renderScene(key,profile));assert.ok(!m.bad&&m.peak<.98&&m.rms>.001,key+'/'+profile+JSON.stringify(m));}
 });
});

import {reloadPose} from '../src/audio/combat.js';
import {SettlementTrails} from '../src/render/trails.js';
import {industryActive} from '../src/audio/ambience.js';
describe('Áudio v51: sincronização e superfícies',()=>{
 it('as três etapas da recarga usam quadros distintos e cancelam ao andar ou trocar ordem',()=>{
  const u={id:1,type:'rifleman',x:1,y:1,atkT:0,order:{type:'attack',target:2}},g={s:{tick:2,entities:new Map([[1,u]])},data:{units:{rifleman:{shot:{release:2},cooldown:2}}}},a=new CombatAudio(),calls=[],sound={play:n=>calls.push(n)},cam={w:100,h:100,toScreen:()=>({x:50,y:50})};
  a.release(g,{sourceId:1,sourceType:u.type});
  for(const tick of [2,4,4,8,12,16,20]){g.s.tick=tick;a.update(g,sound,cam,()=>true,true);}
  assert.equal(calls.join(','),'rifleBoltOpen,rifleClip,rifleBoltClose');assert.equal(a.pending.size,0);
  g.s.tick=2;a.release(g,{sourceId:1,sourceType:u.type});u.path=[{x:2,y:1}];a.update(g,sound,cam,()=>true,true);assert.equal(a.pending.size,0);
  u.path=null;a.release(g,{sourceId:1,sourceType:u.type});u.order={type:'move'};a.update(g,sound,cam,()=>true,true);assert.equal(a.pending.size,0);
 });
 it('recarga lenta do arcabuz acompanha gunCycle inclusive na chuva',async()=>{
  const g=await newGame(),u=spawn(g,'arquebusier',1,10,10);u.atkT=0;u.gunAttack={tick:0,mode:'shot',duration:8};u.cd=6;g.s.tick=20;
  assert.equal(reloadPose(g,u).anim,'reload');assert.equal(reloadPose(g,u).frame,0);
  g.s.tick=65;u.cd=1.5;assert.equal(reloadPose(g,u).frame,3);
 });
 it('pontes e pátios usam seus materiais sem pavimentar água nem campos',()=>{
  const trails=new SettlementTrails(),m={w:8,h:8,terrain:new Uint8Array(64),rail:new Uint8Array(64)};trails.theme='industrial';trails.yards=[{x:2,y:2,size:2,farm:false}];trails.pavers=[];
  assert.equal(trails.surfaceAt(m,1.7,2.5),'stone');m.terrain[17]=2;assert.equal(trails.surfaceAt(m,1.7,2.5),null);m.rail[17]=1;assert.equal(trails.surfaceAt(m,1.7,2.5),'wood');
  assert.equal(movementCue({type:'worker'},{},2,'wood'),'stepWood');assert.equal(movementCue({type:'worker'},{},0,'stone'),'stepStone');assert.equal(movementCue({type:'merchant'},{class:'caravan',art:'camel'},0),'hoofStep');
 });
 it('material independe do custo e indústria ociosa fica silenciosa',()=>{
  assert.equal(impactMaterial({data:{buildings:{house:{audioMaterial:'earth',cost:{wood:1000}}}}},'house','building'),'earth');
  const b={id:1,queue:[]},g={s:{tick:20,entities:new Map()}};assert.ok(!industryActive(g,b));b.queue.push({});assert.ok(industryActive(g,b));
 });
 it('fala reduz efeitos secundários e ambiente, preservando os alertas',async()=>{
  const s=mix();s.duck(true);await s.ctx.startRendering();assert.ok(s.sfx.gain.value<.5);assert.ok(s.ambience.gain.value<.2);assert.ok(s.alerts.gain.value>.8);
 });
 it('mudança musical aguarda o próximo compasso e pode ser cancelada',()=>{
  const s=mix(),m=s.music;m.mood='calm';m.piece=composePiece(2);m.start=0;m.setMood('tension');assert.equal(m.mood,'calm');assert.ok(m.pendingMood.at>0);m.setMood('calm');assert.equal(m.pendingMood,null);m.setMood('tension');m.setMood('off');assert.equal(m.pendingMood,null);
 });
 it('motor gravado possui emenda suave e alternativa procedural',async()=>{
  const s=mix();await s.samples.load();const b=s.samples.loops.get('heavyEngine');assert.ok(b);const d=b.getChannelData(0);assert.ok(Math.abs(d[0]-d[Math.round(b.loopEnd*b.sampleRate)])<.00001);assert.ok(measure(b).rms>.001);
  const a=new SettlementAmbience();a.scape.update(s,{engine:1,engineLoad:.7});assert.ok(a.scape.layers.get('engine').recorded);a.stop();
 });
 it('cenário de combate permanece audível e limitado em mono',async()=>{
  const b=await renderScene('battle','mono');const m=measure(b);assert.ok(!m.bad&&m.peak<.98&&m.rms>.001);const l=b.getChannelData(0),r=b.getChannelData(1);assert.equal(l[10000],r[10000]);
 });
});

import {industryStatus,updateIndustry} from '../src/core/mills.js';
import {place} from './helpers.js';
import {cannonCombatPose,weaponFlash} from '../src/core/weapon-pose.js';
import {addSpatialMotor} from '../src/audio/ambience.js';
import {buildingMaterial} from '../src/core/appearance.js';
import {repairCue} from '../src/audio/combat.js';
describe('Áudio v52: indústria, artilharia, vozes e materiais',()=>{
 it('fábrica automática soa sem fila, produz e silencia sem insumos ou trabalhadores',async()=>{
  const g=await newGame({scenario:'free_en'}),b=place(g,'mill',1,24,24),p=g.s.players[1];for(let i=0;i<6;i++)place(g,'house',1,30+i*2,30);
  p.resources.cotton=100;p.resources.coal=100;assert.equal(b.queue.length,0);assert.equal(industryStatus(g,b),null);assert.ok(industryActive(g,b));
  const before={...p.resources};industryActive(g,b);assert.equal(p.resources.cotton,before.cotton,'consulta não consome recursos');b.millT=11;updateIndustry(g);assert.ok(p.resources.yarn>0);assert.equal(p.resources.cotton,before.cotton-10);
  p.resources.coal=0;assert.equal(industryStatus(g,b),'input');assert.ok(!industryActive(g,b));p.resources.coal=100;assert.equal(industryStatus(g,b,false),'hands');
  for(const e of g.s.entities.values())if(e.kind==='building'&&e.owner===1&&g.data.buildings[e.type].popCap)e.complete=false;
  assert.equal(industryStatus(g,b),'hands');assert.ok(!industryActive(g,b));
 });
 it('canhão só inicia recarga após recuo e mantém as fases até o final',()=>{
  const u={id:1,type:'cannon',atkT:0,x:1,y:1},g={s:{tick:3,entities:new Map([[1,u]])},data:{units:{cannon:{shot:{release:3},cooldown:6}}}},a=new CombatAudio(),calls=[];a.release(g,{sourceId:1,sourceType:'cannon'});
  for(let tick=3;tick<60;tick++){g.s.tick=tick;const pose=cannonCombatPose(tick,3,60);assert.equal(JSON.stringify(reloadPose(g,u)),JSON.stringify(pose));a.update(g,{play:cue=>calls.push({tick,cue})},{w:100,h:100,toScreen:()=>({x:50,y:50})},()=>true,true);}
  assert.equal(calls.map(c=>c.tick).join(','),'7,21,47');assert.ok(!weaponFlash(0,1));assert.ok(weaponFlash(1,1));assert.ok(!weaponFlash(3,1));
 });
 it('formações de motores conservam esquerda e direita com orçamento fixo',async()=>{
  const s=mix(),weights={};await s.samples.load();for(let i=0;i<200;i++)addSpatialMotor(weights,'engine',{gain:1,pan:i%2?-.7:.7},.8);
  const a=new SettlementAmbience();a.scape.update(s,weights);assert.equal(a.scape.layers.size,2);const l=a.scape.layers.get('engineL'),r=a.scape.layers.get('engineR');await s.ctx.startRendering();assert.ok(l.p.pan.value<-.6);assert.ok(r.p.pan.value>.6);assert.ok((l.g.gain.value+r.g.gain.value)/motorGain('engine',.8)<=.0281);a.stop();
  assert.notEqual(s.samples.loops.get('truckEngine').length,s.samples.loops.get('armoredEngine').length);
 });
 it('29 falas portuguesas carregam sem voz de sistema, com alternância e sem fila',async()=>{
  const s=mix();await s.voicePack.load();assert.equal(s.voicePack.failures.length,0);assert.equal(s.voicePack.buffers.size,29);
  for(const [key,b]of s.voicePack.buffers){const m=measure(b);assert.ok(!m.bad&&m.rms>.005&&m.peak<=.551&&b.duration>.4&&b.duration<4,key);}
  const r=new UnitResponses({...DEFAULT_SETTINGS},s,()=> 'pt-BR',null),u={kind:'unit',type:'worker'};assert.ok(r.available());assert.ok(r.say('select',u,0));assert.ok(!r.say('move',u,100));assert.equal(r.takes.get('worker-select'),1);r.stop();assert.ok(!s.ducked);assert.ok(r.say('select',u,2400));assert.equal(r.takes.get('worker-select'),0);r.settings.unitVoices=false;r.apply();assert.equal(r.clip,null);assert.ok(!s.ducked);
 });
 it('falas passam pelo mixer e silêncio cancela a resposta imediatamente',async()=>{
  const s=mix();await s.voicePack.load();const r=new UnitResponses({...DEFAULT_SETTINGS},s,()=> 'pt-BR',null);r.say('attack',{kind:'unit',type:'spearman'},0);const m=measure(await s.ctx.startRendering());assert.ok(m.rms>.005&&m.peak<.98);assert.equal(r.clip,null);assert.ok(!s.ducked);
 });
 it('materiais acompanham donos de civilizações diferentes na mesma partida',async()=>{
  const d=await gameData(),g={data:{...d,factions:{jp:{architecture:'nihon'},en:{architecture:'industrial'},sum:{architecture:'mudbrick'}},scenarios:{mixed:{architecture:'faction'}}},s:{scenarioId:'mixed',players:[null,{faction:'jp'},{faction:'en'},{faction:'sum'}],civs:true}};
  assert.equal(buildingMaterial(g,'house',1),'wood');assert.equal(buildingMaterial(g,'house',2),'stone');assert.equal(buildingMaterial(g,'house',3),'earth');assert.equal(repairCue('wood'),'woodWork');assert.equal(repairCue('stone'),'stoneWork');assert.equal(wreckCue('house','building',null,'wood'),'collapseWood');
 });
});

import {reloadCue} from '../src/audio/combat.js';
import {texture,motorState} from '../src/audio/textures.js';
import {responseAction} from '../src/audio/voice-pack.js';
describe('Áudio v53: identidade e prioridade',()=>{
 it('cada mecanismo tem sua sequência; avião não recebe recarga manual',()=>{
  const sequences=['rifleman','machineGun','cannon','tank','gasMortar'].map(t=>[0,1,2,3].map(f=>reloadCue(t,f)).join(','));assert.equal(new Set(sequences).size,5);
  assert.equal(reloadCue('fighter',1),null);const a=new CombatAudio(),u={id:1,type:'fighter'},g={s:{entities:new Map([[1,u]])}};a.release(g,{sourceId:1,sourceType:'fighter'});assert.equal(a.pending.size,0);
 });
 it('motores alternam carga sem aumentar camadas por unidade e encerram fontes auxiliares',async()=>{
  const s=mix();await s.samples.load();const a=new SettlementAmbience();a.scape.update(s,{engine:1,engineLoad:0});const layer=a.scape.layers.get('engine');assert.ok(layer.drive);assert.equal(layer.state,'idle');a.scape.update(s,{engine:1,engineLoad:.9});assert.equal(layer.state,'idle','mudança imediata não dispara transição');a.scape.update(s,{engine:1,engineLoad:.8});a.scape.update(s,{engine:1,engineLoad:.1});assert.equal(a.scape.layers.size,1);a.stop();await s.ctx.startRendering();assert.equal(a.scape.retiring.size,0);
 });
 it('ambientes têm buffers diferentes, limitados e emendas contínuas',()=>{
  const c=new OfflineAudioContext(1,24000,24000),prints=[];
  for(const family of ['river','coast','rain','leaves','wake','rigging','industry','workshop']){const b=texture(c,family),d=b.getChannelData(0),m=measure(b);assert.ok(!m.bad&&m.peak<=.701&&m.rms>.01,family);const end=d.length-Math.round(c.sampleRate*.08);assert.ok(Math.abs(d[0]-d[end])<.00001,family+' seam');prints.push(d[12000]);}assert.equal(new Set(prints).size,8);
 });
 it('respostas contextuais carregam e navegação não usa a resposta de caminhada',async()=>{
  const s=mix();await s.voicePack.load();assert.equal(s.voicePack.failures.length,0);for(const k of ['worker-build-0','worker-repair-1','worker-gather-0','military-sail-1','military-drive-0'])assert.ok(s.voicePack.buffers.has(k),k);
  assert.equal(responseAction('move',{type:'dhow'}),'sail');assert.equal(responseAction('move',{type:'tank'}),'drive');assert.equal(responseAction('move',{type:'worker'}),'move');
 });
 it('aviso urgente reduz o canal de voz e depois restaura, sem alterar o volume escolhido',async()=>{
  const s=mix(),v=s.settings.unitVoiceVolume;s.play('gasAlert');const job=s.ctx.suspend(.2).then(()=>{assert.ok(s.unitVoice.gain.value<.35);assert.equal(s.settings.unitVoiceVolume,v);s.alertUntil=0;s.apply();return s.ctx.resume();});await s.ctx.startRendering();await job;assert.ok(s.unitVoice.gain.value>.99);
 });
});

import {MotorHistory,motorTransition} from '../src/audio/textures.js';
import {ARRANGEMENTS} from '../src/audio/music.js';
describe('Áudio v56 — equilíbrio, prioridade e carregamento',()=>{
 it('tanque gravado e reserva têm energia próxima após o filtro',async()=>{const c=new OfflineAudioContext(2,22050*4,22050),b=new SampleBank(c);await b.load(['tankShot'],[]);b.play('tankShot',c.destination,.01,.43);const recorded=await c.startRendering(),fallback=await renderCue('tankShot',.43);assert.ok(Math.abs(loudness(recorded)-loudness(fallback))<2);assert.ok(measure(recorded).peak<.6);});
 it('disparo próximo substitui distante, sem cascata no mesmo intervalo',()=>{const s=mix();assert.ok(s.play('tankShot',{gain:.25,pan:-.7}));assert.ok(s.play('tankShot',{gain:1,pan:-.5}));assert.equal(s.active.length,1);assert.equal(s.active[0].score,1);assert.ok(!s.play('tankShot',{gain:1.5,pan:-.6,important:true}));assert.ok(s.play('tankShot',{gain:1,pan:.6}));});
 it('seleção recebe preferência sobre outro disparo da mesma distância',()=>{const s=mix();assert.ok(s.play('rifleShot',{gain:.8,pan:.6}));assert.ok(s.play('rifleShot',{gain:.8,pan:.6,important:true}));assert.equal(s.active.length,1);assert.ok(s.active[0].score>1);});
 it('amostras alternam sem repetição consecutiva mesmo com variantes iguais',async()=>{const c=new OfflineAudioContext(2,22050*3,22050),b=new SampleBank(c);await b.load(['rocketLaunch'],[]);let last=-1;for(let i=0;i<8;i++){b.play('rocketLaunch',c.destination,i*.1,0);assert.notEqual(b.lastTake.get('rocketLaunch'),last);last=b.lastTake.get('rocketLaunch');}await c.startRendering();});
 it('carregamento parcial deduplica arquivos e não busca motores de outra era',async()=>{const b=new SampleBank(new OfflineAudioContext(1,22050,22050));await Promise.all([b.load(['footstep'],[]),b.load(['footstep'],[])]);assert.equal(b.buffers.size,1);assert.equal(b.loops.size,0);assert.equal(b.rawJobs.size,0);await b.load([],['rotorEngine']);assert.equal(b.loops.size,1);assert.ok(!b.loops.has('heavyEngine'));assert.equal(b.fetching,0);assert.equal(b.waiters.length,0);});
 it('falas carregam por ação sem baixar todas as outras',async()=>{const s=mix();await s.voicePack.load(['military:fly']);assert.equal(s.voicePack.buffers.size,3);assert.ok(!s.voicePack.buffers.has('worker-select-0'));await s.voicePack.load(['military:fly']);assert.equal(s.voicePack.buffers.size,3);});
 it('aeronaves usam uma gravação por setor, sem cópia defasada',async()=>{const s=mix();await s.samples.load([],['jetEngine','rotorEngine']);const a=new SettlementAmbience();a.scape.update(s,{jetEngine:1,rotorEngine:1});for(const k of ['jetEngine','rotorEngine']){assert.ok(a.scape.layers.get(k).recorded);assert.ok(!a.scape.layers.get(k).drive);}a.stop();await s.ctx.startRendering();});
});
describe('Áudio v55 — regressões de escuta e ciclo de vida',()=>{
 it('a esteira na água nunca dispara vela após longa navegação',async()=>{const s=mix(),a=new SettlementAmbience(),calls=[];s.play=n=>calls.push(n);a.scape.update(s,{wake:.8});a.scape.layers.get('wake').lastAccent=0;a.scape.update(s,{wake:.8});assert.ok(calls.includes('waterWork'));assert.ok(!calls.includes('sailFlap'));a.stop();await s.ctx.startRendering();});
 it('disparos simultâneos preservam duas frentes, mas agrupam cada região',()=>{const s=mix();assert.ok(s.play('tankShot',{pan:-.7}));assert.ok(s.play('tankShot',{pan:.7}));assert.ok(!s.play('tankShot',{pan:-.5}));for(let i=0;i<200;i++)s.play('tankShot',{pan:i%2?-.7:.7,group:'unit-'+i});assert.equal(s.active.length,2);assert.ok(s.play('alert'));});
 it('camadas sem contribuintes param e desconectam fontes após a tolerância',async()=>{const ctx=new OfflineAudioContext(2,22050*3,22050),s=new Sound({...DEFAULT_SETTINGS},{context:ctx}),a=new SettlementAmbience();a.scape.update(s,{wind:1,jetEngine:1});a.scape.update(s,{});const check=ctx.suspend(1.5).then(()=>{a.scape.update(s,{});assert.equal(a.scape.layers.size,0);return ctx.resume();});await ctx.startRendering();await check;assert.equal(a.scape.retiring.size,0);});
 it('retorno breve à tela cancela a retirada da camada',async()=>{const ctx=new OfflineAudioContext(2,22050*2,22050),s=new Sound({...DEFAULT_SETTINGS},{context:ctx}),a=new SettlementAmbience();a.scape.update(s,{wind:1});const layer=a.scape.layers.get('wind');a.scape.update(s,{});a.scape.update(s,{wind:1});assert.equal(a.scape.layers.get('wind'),layer);assert.equal(layer.silentSince,null);a.stop();await ctx.startRendering();});
 it('pilotos usam três falas incluídas mesmo sem voz de sistema',async()=>{const s=mix();await s.voicePack.load();const v=new UnitResponses({...DEFAULT_SETTINGS,unitVoices:true},s,()=> 'pt-BR',null);for(let i=0;i<3;i++){assert.ok(v.say('move',{kind:'unit',type:'jetFighter'},3000*i));assert.equal(v.clip.src.buffer,s.voicePack.buffers.get('military-fly-'+i));v.stop();}assert.equal(v.takes.get('military-fly'),0);await s.ctx.startRendering();});
 it('mudança de era agenda a próxima frase e troca arranjo, andamento e camadas',async()=>{const s=mix(),m=s.music;m.mood='development';m.theme='greatwar';m.piece=composePiece(8,'greatwar');m.start=0;m.i=4;const old=m.piece,score=m.score;m.setTheme('coldwar');assert.ok(m.pendingTheme.at<=2*old.barSeconds+.35);assert.equal(m.piece,old);const at=m.pendingTheme.at;m.setTheme('coldwar');assert.equal(m.pendingTheme.at,at);m.switchPhrase('coldwar',.1);assert.equal(m.theme,'coldwar');assert.notEqual(m.piece,old);assert.notEqual(m.score,score);assert.equal(m.pendingTheme,null);assert.ok(m.i>0);assert.notEqual(m.piece.barSeconds,old.barSeconds);m.setMood('off',true);await s.ctx.startRendering();});
 it('cancelar mudança musical mantém o tema atual sem troca pendente',()=>{const s=mix(),m=s.music;m.mood='calm';m.piece=composePiece(1);m.start=0;m.setTheme('coldwar');assert.ok(m.pendingTheme);m.setTheme('ancient');assert.equal(m.pendingTheme,null);});
 it('amostras modernas têm variantes reais e motores gravados',async()=>{const s=mix();await s.samples.load();for(const n of ['rocketLaunch','missileImpact']){const v=s.samples.buffers.get(n);assert.equal(v.length,4);assert.notEqual(v[0].getChannelData(0)[100],v[1].getChannelData(0)[100]);}const a=new SettlementAmbience();a.scape.update(s,{jetEngine:1,rotorEngine:1});assert.ok(a.scape.layers.get('jetEngine').recorded);assert.ok(a.scape.layers.get('rotorEngine').recorded);a.stop();await s.ctx.startRendering();});
 it('combate moderno conserva alertas em mono',async()=>{const m=measure(await renderScene('modernBattle','mono',12));assert.ok(!m.bad&&m.peak<.98&&m.rms>.001);});
});
import {sailingRig} from '../src/audio/ambience.js';
describe('Áudio moderno — eras 9 e 10',()=>{
 it('armas modernas nunca usam o disparo de flecha ou rifle genérico',async()=>{const d=await gameData();for(const [type,cue] of Object.entries({battleTank:'tankShot',mediumTank:'tankShot',atgm:'atgmLaunch',samBattery:'samLaunch',missileLauncher:'missileLaunch',submarine:'torpedoLaunch',frigate:'samLaunch',attackHelicopter:'rocketLaunch',jetFighter:'machineBurst',bazooka:'rocketLaunch',aaGun:'flakShot'})){assert.equal(shotCue(type,d.units[type].shot.effect),cue,type);assert.ok(CUES[cue]);}assert.equal(impactCue('battleTank','gunshot','vehicle','metal'),'shellImpact');assert.equal(impactCue('submarine','torpedo','ship','metal'),'underwaterBlast');});
 it('motores correspondem às unidades e esteiras não soam como rodas',async()=>{const d=await gameData();for(const [type,family] of Object.entries({battleTank:'tankEngine',samBattery:'tankEngine',missileLauncher:'armoredEngine',jetFighter:'jetEngine',attackHelicopter:'rotorEngine',transportHelicopter:'rotorEngine',frigate:'navalEngine',submarine:'subEngine'}))assert.equal(motorFamily({type},d.units[type]),family);for(const type of ['battleTank','mediumTank','samBattery'])assert.equal(movementCue({type},d.units[type],0),'trackRoll');});
 it('navegação moderna não produz velas e tem destroços próprios',async()=>{const d=await gameData();for(const type of ['frigate','carrier','submarine'])assert.ok(!sailingRig({type},d.units[type]));assert.ok(sailingRig({type:'dhow'},d.units.dhow));assert.equal(wreckCue('submarine','unit','ship','metal'),'submarineSink');assert.equal(wreckCue('frigate','unit','ship','metal'),'steelShipSink');});
 it('trava do SAM coincide com a reposição visual de 75% do ciclo',async()=>{const d=await gameData(),u={type:'samBattery',atkT:0},g={data:d,s:{tick:0}},cd=d.units.samBattery.cooldown*10;g.s.tick=Math.ceil(cd*.75)-1;assert.equal(reloadPose(g,u).frame,0);g.s.tick=Math.ceil(cd*.75);assert.equal(reloadPose(g,u).frame,1);assert.equal(reloadCue(u.type,1),'rackLatch');g.s.tick=cd;assert.equal(reloadPose(g,u),null);});
 it('cancelamento de ordem encerra a recarga moderna pendente',async()=>{const d=await gameData(),u={id:1,type:'atgm',atkT:0,x:1,y:1,order:{type:'attack'}},g={data:d,s:{tick:0,entities:new Map([[1,u]])}},a=new CombatAudio();a.release(g,{sourceId:1,sourceType:'atgm'});assert.equal(a.pending.size,1);u.order={type:'move'};a.update(g,{play:()=>{throw Error('recarga cancelada');}},null,()=>true,true);assert.equal(a.pending.size,0);});
 it('materiais e respostas modernas respeitam veículo, aeronave e navio',async()=>{const d=await gameData();for(const type of ['jetFighter','attackHelicopter','transportHelicopter']){assert.equal(d.units[type].audioMaterial,'metal');assert.equal(responseAction('move',{type}),'fly');}assert.equal(responseAction('move',{type:'battleTank'}),'drive');assert.equal(responseAction('move',{type:'submarine'}),'sail');});
 it('reator só contribui com som enquanto está ativo',()=>{const g={s:{tick:10,players:[null,{reactorUntil:11}]}},b={type:'nuclearPlant',owner:1};assert.ok(industryActive(g,b));g.s.tick=11;assert.ok(!industryActive(g,b));});
 it('eras finais têm música própria sem mudar campanhas antigas',()=>{const g={s:{players:[null,{era:8}],scenarioId:'free_procedural'},data:{scenarios:{}}};assert.equal(musicTheme(g,1),'greatwar');g.s.players[1].era=9;assert.equal(musicTheme(g,1),'worldwar');g.s.players[1].era=10;assert.equal(musicTheme(g,1),'coldwar');});
 it('ambiente não revela submarino inimigo não detectado',async()=>{const g=await newGame();g.s.entities.clear();g.s.players[1].visible.fill(1);const sub=spawn(g,'submarine',2,10,10);sub.atkT=-9999;const a=new SettlementAmbience();a.scape={update(){},stop(){}};const sound={running:()=>true,play:()=>{}},cam={w:100,h:100,toScreen:()=>({x:50,y:50}),toWorld:()=>({x:10,y:10})};a.update(g,cam,1,sound,true,false,100);assert.ok(!a.positions.has(sub.id));a.update(g,cam,1,sound,true,true,400);assert.ok(a.positions.has(sub.id));});
});
describe('Áudio v54: transições, vozes e arranjos',()=>{
 it('oscilação curta não dispara motor e aceleração sustentada respeita permanência',()=>{
  const h=new MotorHistory();let events=[];for(let i=0;i<20;i++){const t=i*.18,e=h.update(i%2?.15:0,t).event;if(e)events.push(e);}assert.equal(events.length,0);
  const a=new MotorHistory();for(let i=0;i<8;i++)a.update(0,i*.18);for(let i=8;i<15;i++){const e=a.update(.9,i*.18).event;if(e)events.push(e);}assert.equal(events.join(','),'accelerating');
  assert.equal(motorTransition('steam','accelerating'),'trainWhistle');assert.equal(motorTransition('propeller','accelerating'),'propellerRise');assert.equal(motorTransition('engine','decelerating'),'engineStop');
 });
 it('redução de volume tem donos independentes e não termina antes da pronúncia',()=>{const s=mix();s.duck(true,'units');s.duck(true,'education');s.duck(false,'units');assert.ok(s.ducked);s.duck(false,'education');assert.ok(!s.ducked);});
 it('voz do sistema preserva navegação e condução e espera pronúncia pendente',()=>{
  const texts=[],synth={speaking:false,pending:false,getVoices:()=>[{localService:true,lang:'en-US'}],speak:u=>texts.push(u.text),cancel:()=>{}},s={duck:()=>{}},v=new UnitResponses({...DEFAULT_SETTINGS},s,()=> 'en-US',synth,text=>({text}));
  v.say('move',{kind:'unit',type:'dhow'},0);v.stop();v.say('move',{kind:'unit',type:'truck'},3000);assert.ok(texts[0].includes('sail'));assert.ok(texts[1].includes('route')||texts[1].includes('Vehicle'));v.stop();synth.pending=true;assert.ok(!v.say('move',{kind:'unit',type:'worker'},6000));
 });
 it('indústrias em lados opostos mantêm direção e orçamento fixo',async()=>{const s=mix(),w={};for(let i=0;i<200;i++)addSpatialMotor(w,'industry',{gain:1,pan:i%2?-.7:.7},0);const a=new SettlementAmbience();a.scape.update(s,w);assert.equal(a.scape.layers.size,2);await s.ctx.startRendering();assert.ok(a.scape.layers.get('industryL').p.pan.value<-.6);assert.ok(a.scape.layers.get('industryR').p.pan.value>.6);a.stop();});
 it('temas diferem em acompanhamento, ritmos e pausas mantendo notas válidas',()=>{
  const patterns=[];for(const theme of Object.keys(ARRANGEMENTS)){const p=composePiece(3,theme);assert.equal(JSON.stringify(p),JSON.stringify(composePiece(3,theme)));assert.ok(p.events.every(e=>!e.freq||SCALE_HZ.has(Math.round(e.freq*100)/100)));patterns.push(JSON.stringify(p.events.filter(e=>e.kind==='bass'||e.kind==='drum')));for(const bar of ARRANGEMENTS[theme].rest)assert.ok(!p.events.some(e=>e.kind==='note'&&e.t>(bar+.05)*p.barSeconds&&e.t<(bar+1.95)*p.barSeconds));}assert.equal(new Set(patterns).size,Object.keys(ARRANGEMENTS).length);
 });
});

import {AudioLoader} from '../src/audio/loading.js';
describe('Áudio v57 — recuperação, lotação e primeira ordem',()=>{
 it('falha transitória recupera em três tentativas com espera limitada',async()=>{let count=0;const waits=[],loader=new AudioLoader({fetcher:async()=>{if(++count<3)throw Error('offline');return {ok:true,arrayBuffer:async()=>new ArrayBuffer(4)};},sleep:async ms=>waits.push(ms)});assert.equal((await loader.bytes('test')).byteLength,4);assert.equal(count,3);assert.equal(waits.join(','),'150,450');});
 it('pane persistente entra em espera e uma nova demanda recupera depois',async()=>{let now=0,count=0,broken=true;const loader=new AudioLoader({now:()=>now,sleep:async()=>{},fetcher:async()=>{count++;if(broken)throw Error('offline');return {ok:true,arrayBuffer:async()=>new ArrayBuffer(2)};}});await loader.bytes('x').catch(()=>{});await loader.bytes('x').catch(()=>{});assert.equal(count,3);now=5001;broken=false;assert.equal((await loader.bytes('x')).byteLength,2);assert.equal(count,4);});
 it('404 não repete três vezes e respeita espera longa',async()=>{let count=0;const l=new AudioLoader({fetcher:async()=>{count++;return {ok:false,status:404};},sleep:async()=>{}});await l.bytes('missing').catch(()=>{});await l.bytes('missing').catch(()=>{});assert.equal(count,1);});
 it('banco e falas recuperam falha sem manter promessa rejeitada',async()=>{const s=mix();for(const bank of [s.samples,s.voicePack]){const real=bank.loader.bytes.bind(bank.loader);bank.loader.bytes=async()=>{throw Error('offline');};if(bank===s.samples)await bank.load(['tankShot'],[]);else await bank.load(['worker:build']);assert.equal(bank.jobs.size,0);bank.loader.bytes=real;if(bank===s.samples){await bank.load(['tankShot'],[]);assert.ok(bank.buffers.has('tankShot'));assert.equal(bank.rawJobs.size,0);}else{await bank.load(['worker:build']);assert.ok(bank.buffers.has('worker-build-0'));}}});
 it('prioridade global substitui som distante da mesma classe e protege alertas',()=>{const s=mix();for(let i=0;i<20;i++)assert.ok(s.play('arrowShot',{gain:.1,group:'a'+i}));assert.ok(s.play('tankShot',{gain:1,important:true}));assert.equal(s.active.length,20);assert.ok(s.play('hunger'));assert.ok(s.play('alert'));assert.ok(!s.play('warn'));assert.ok(s.play('gasAlert'));assert.equal(s.active.length,21);assert.ok(s.play('cannonShot',{gain:1,important:true}));assert.equal(s.active.filter(v=>v.priority===4).length,1);assert.equal(s.active.length,21);assert.ok(!s.play('rifleShot',{gain:.05}));});
 it('primeira ordem fria tem confirmação imediata sem fala atrasada',async()=>{const s=mix(),v=new UnitResponses(s.settings,s,()=> 'pt-BR',null);assert.ok(v.say('build',{kind:'unit',type:'worker'},0));assert.ok(v.clip.ack);assert.ok(!v.say('move',{kind:'unit',type:'worker'},100));await Promise.all([...s.voicePack.jobs.values()]);await s.ctx.startRendering();assert.ok(!v.clip);assert.ok(s.voicePack.buffers.has('worker-build-0'));});
 it('silenciar ou desativar respostas também impede confirmação de reserva',()=>{for(const settings of [{muted:true},{unitVoices:false},{unitVoiceVolume:0}]){const s=mix();Object.assign(s.settings,settings);const v=new UnitResponses(s.settings,s,()=> 'pt-BR',null);assert.ok(!v.say('build',{kind:'unit',type:'worker'},0));assert.ok(!v.clip);}});
 it('consumidores compartilham preparo sem redecodificar original nem retê-lo',async()=>{const b=new SampleBank(new OfflineAudioContext(1,22050,22050));let requests=0;const real=b.loader.bytes.bind(b.loader);b.loader.bytes=async url=>{requests++;return real(url);};await b.load(['woodWork'],[]);const count=requests;await b.load(['buildWork','woodImpact'],[]);assert.equal(requests,count);assert.equal(b.rawJobs.size,0);assert.equal(b.buffers.get('woodWork')[0],b.buffers.get('buildWork')[0]);});
 it('lançamentos, impactos e trabalho oferecem quatro tomadas',async()=>{const b=new SampleBank(new OfflineAudioContext(1,22050,22050));await b.load(['rocketLaunch','missileImpact','woodWork'],[]);for(const cue of ['rocketLaunch','missileImpact','woodWork'])assert.equal(b.buffers.get(cue).length,4);const seen=new Set();for(let i=0;i<4;i++){b.play('rocketLaunch',b.ctx.destination,i*.1,0);seen.add(b.lastTake.get('rocketLaunch'));}assert.equal(seen.size,4);});
 it('comparador renderiza reserva, recuperação lenta e canal isolado sem saturar',async()=>{for(const options of [{source:'procedural',bus:'sfx'},{source:'slow',bus:'all'},{source:'recorded',bus:'alerts'}]){const m=measure(await renderScene('battle','mono',12,options));assert.ok(!m.bad&&m.peak<.98&&m.rms>.0001,JSON.stringify(m));}});
});

import {auditNetwork} from './audio-network.js';
describe('Áudio v58 — arquivos inválidos, variantes e falas',()=>{
 it('decodificação inválida usa espera progressiva e sucesso limpa a falha',async()=>{let now=0,requests=0,bad=true;const loader=new AudioLoader({now:()=>now,fetcher:async()=>{requests++;return {ok:true,arrayBuffer:async()=>new ArrayBuffer(12)};}}),ctx={decodeAudioData:async()=>{if(bad)throw Error('invalid');return 'decoded';}};await loader.decoded(ctx,'audio').catch(()=>{});assert.equal(loader.blocked.get('audio'),5000);await loader.decoded(ctx,'audio').catch(()=>{});assert.equal(requests,1);now=5001;await loader.decoded(ctx,'audio').catch(()=>{});assert.equal(loader.blocked.get('audio'),15001);now=15002;bad=false;assert.equal(await loader.decoded(ctx,'audio'),'decoded');assert.equal(loader.decodeFailures.size,0);assert.equal(loader.blocked.size,0);});
 for(const mode of ['invalid','interrupted','partial','voices'])it('recuperação real com injeção de falha: '+mode,async()=>{const {report}=await auditNetwork(mode);assert.ok(report.passed,JSON.stringify(report));if(mode==='partial')assert.equal(report.partial,3);if(mode==='invalid')assert.equal(report.attempts,2);});
 it('falha de uma fala não bloqueia a fila nem impede nova solicitação',async()=>{const s=mix(),p=s.voicePack;p.loader.bytes=async()=>{throw Error('offline');};await p.load(['worker:select','worker:move','worker:repair'],1);await new Promise(r=>setTimeout(r,0));assert.equal(p.active,0);assert.equal(p.queue.length,0);assert.equal(p.jobs.size,0);assert.equal(p.priorities.size,0);});
 it('todas as variantes de tanque e canhão têm energia consistente e cauda finita',async()=>{for(const name of ['tankShot','cannonShot']){const levels=[];for(let i=0;i<4;i++){const c=new OfflineAudioContext(2,24000*4,24000),bank=new SampleBank(c);await bank.load([name],[]);assert.equal(bank.buffers.get(name).length,4);bank.play(name,c.destination,.01,i/4);const audio=await c.startRendering(),m=measure(audio);assert.ok(!m.bad&&m.peak<.65);assert.ok(measure(audio,3.5).peak<.001);levels.push(loudness(audio));}assert.ok(Math.max(...levels)-Math.min(...levels)<2,name+': '+levels.join(','));}});
});

import {renderMotor} from './audio-motors.js';
describe('Áudio v59 — motores, transição e prioridade',()=>{
 it('motores mantêm energia próxima também entre pontos de calibração',async()=>{for(const [family,loop]of [['tankEngine','heavyEngine'],['engine','truckEngine'],['armoredEngine','armoredEngine'],['jetEngine','jetEngine'],['rotorEngine','rotorEngine']])for(const load of [.25,.75]){const levels=[];for(const recorded of [false,true]){const c=new OfflineAudioContext(2,24000*4,24000),s=new Sound({...DEFAULT_SETTINGS},{context:c}),a=new SettlementAmbience();if(recorded)await s.samples.load([],[loop]);a.scape.update(s,{[family]:1,[family+'Load']:load});const m=measure(await c.startRendering(),2);levels.push(20*Math.log10(m.rms));}assert.ok(Math.abs(levels[1]-levels[0])<2,family+'/'+load+': '+levels);}});
 it('transição coordenada não deixa silêncio nem camadas presas',async()=>{for(const family of ['tankEngine','engine','armoredEngine','jetEngine','rotorEngine']){const {buffer,report}=await renderMotor({family,load:.5});const before=measure(buffer,3,3.8).rms,during=measure(buffer,4.1,4.5).rms;assert.ok(during>before*.4,family);assert.equal(report.swaps,1);assert.equal(report.remaining,0);assert.ok(report.maxRetiring<=1);assert.ok(measure(buffer).peak<.98);}});
 it('fala do sistema encerra ao mudar volume ou soar aviso, sem fila atrasada',()=>{let cancelled=0,utterance;const s=mix(),synth={getVoices:()=>[{localService:true,lang:'en-US'}],speak:u=>utterance=u,cancel:()=>cancelled++},v=new UnitResponses(s.settings,s,()=> 'en-US',synth,text=>({text}));assert.ok(v.say('move',{kind:'unit',type:'worker'},0));s.settings.unitVoiceVolume=.1;v.apply();assert.equal(cancelled,1);assert.ok(!v.systemUtterance);assert.ok(v.say('move',{kind:'unit',type:'worker'},3000));assert.equal(utterance.volume,.1);s.play('alert');assert.equal(cancelled,2);assert.ok(!v.say('move',{kind:'unit',type:'worker'},6000));});
 it('efeito solicitado ultrapassa prefetch na fila de três downloads',async()=>{const b=new SampleBank(new OfflineAudioContext(1,24000,24000)),releases=[],started=[];b.loader.decoded=async(ctx,url)=>{started.push(String(url));await new Promise(r=>releases.push(r));return ctx.createBuffer(1,240,24000);};const jobs=['a','b','c','background','shot'].map((f,i)=>b.raw(f,i===4?1:0));await Promise.resolve();assert.equal(started.length,3);releases.shift()();await new Promise(r=>setTimeout(r,0));assert.ok(started[3].endsWith('shot'));while(releases.length){releases.shift()();await new Promise(r=>setTimeout(r,0));}await Promise.all(jobs);assert.equal(b.fetching,0);assert.equal(b.waiters.length,0);});
 it('propulsão naval permanece distinta, finita e limpa nos três perfis',async()=>{for(const family of ['navalEngine','subEngine'])for(const profile of ['full','mono','small']){const {buffer,report}=await renderMotor({family,profile,battle:true});const m=measure(buffer);assert.ok(!m.bad&&m.peak<.98&&m.rms>.001);assert.equal(report.remaining,0);}});
});

describe('Áudio v60 — suspensão, silêncio e orçamento global',()=>{
 it('ocultar encerra fala do sistema e retorno não repete ordem',()=>{const s=mix();let count=0,cancel=0;const synth={getVoices:()=>[{localService:true,lang:'en-US'}],speak:()=>count++,cancel:()=>cancel++};const v=new UnitResponses(s.settings,s,()=> 'en-US',synth,text=>({text}));v.say('move',{kind:'unit',type:'worker'},0);s.setHidden(true);assert.equal(cancel,1);assert.ok(!v.owned);assert.ok(!v.say('move',{kind:'unit',type:'worker'},3000));s.setHidden(false);assert.equal(count,1);});
 it('silêncio não cria ambientes nem solicita prefetch; retorno recria suavemente',async()=>{const s=mix(),a=new SettlementAmbience();s.offline=false;let requests=0;s.samples.load=()=>{requests++;return Promise.resolve();};s.settings.muted=true;s.apply();s.prepareScene(10);a.scape.update(s,{tankEngine:1});assert.equal(requests,0);assert.equal(a.scape.layers.size,0);s.settings.muted=false;s.apply();a.scape.update(s,{tankEngine:1});assert.equal(a.scape.layers.size,1);assert.equal(requests,1);s.settings.muted=true;s.apply();assert.equal(a.scape.layers.size,0);await s.ctx.startRendering();assert.equal(a.scape.retiring.size,0);});
 it('32 candidatos respeitam orçamento de 12 ativos e 16 com transições',async()=>{const ctx=new OfflineAudioContext(2,24000*3,24000),s=new Sound({...DEFAULT_SETTINGS},{context:ctx}),a=new SettlementAmbience(),w={};for(const family of ['engine','armoredEngine','tankEngine','propeller','airshipEngine','steam','jetEngine','rotorEngine','navalEngine','subEngine','industry','workshop','hangar','electronics','launchWorks','reactor'])for(const side of ['L','R'])w[family+side]=.5;a.scape.update(s,w);assert.equal(a.scape.layers.size,12);const task=ctx.suspend(1).then(()=>{a.scape.update(s,{wind:1,rain:1,river:1,leaves:1});assert.ok(a.scape.layers.size+a.scape.retiring.size<=16);a.stop();return ctx.resume();});await ctx.startRendering();await task;assert.equal(a.scape.retiring.size,0);});
 it('avisos agrupam repetições e perigo imediato substitui informação',()=>{const s=mix();assert.ok(s.play('complete'));assert.ok(s.play('hunger'));assert.ok(s.play('alert'));assert.ok(!s.play('warn'));assert.ok(s.play('gasAlert'));assert.ok(!s.play('hunger'));assert.ok(!s.play('gasAlert'));assert.equal(s.active.filter(v=>v.alertRank).length,1);assert.ok(s.play('victory'));assert.ok(!s.play('alert'));});
 it('confirmações por era são curtas, distintas e respeitam volume',async()=>{const result=[];for(const era of [1,10]){const s=mix();s.era=era;s.voicePack.load=()=>Promise.resolve();const v=new UnitResponses(s.settings,s,()=> 'pt-BR',null);assert.ok(v.say('move',{kind:'unit',type:'worker'},0));assert.equal(v.clip.src.type,era<8?'triangle':'sine');const audio=await s.ctx.startRendering();assert.ok(measure(audio).peak<.1);assert.ok(measure(audio,.3).peak<.001);result.push(audio.getChannelData(0)[1000]);}assert.notEqual(result[0],result[1]);});
});

import {naturalMotion} from '../src/audio/textures.js';
describe('Áudio v61 — informação, estéreo e superfícies',()=>{
 it('erro substitui conclusão, mas nunca encobre perigo imediato',()=>{const s=mix();assert.ok(s.play('complete'));assert.ok(s.play('error'));assert.equal(s.active.filter(v=>v.alertRank).length,1);assert.ok(!s.play('research'));assert.ok(s.play('gasAlert'));assert.ok(!s.play('error'));});
 it('orçamento ímpar não seleciona metade de uma família estéreo',async()=>{const s=mix(),a=new SettlementAmbience(),w={rain:1,wind:1,river:1};const families=['engine','armoredEngine','tankEngine','propeller','airshipEngine','steam','jetEngine','rotorEngine','navalEngine','subEngine','industry','workshop','hangar','electronics','launchWorks','reactor'];for(const f of families)for(const side of ['L','R']){w[f+side]=.5;w[f+side+'Sum']=.5;}a.scape.update(s,w);for(const f of families)assert.equal(a.scape.layers.has(f+'L'),a.scape.layers.has(f+'R'),f);assert.ok(a.scape.layers.size<=12);a.stop();await s.ctx.startRendering();});
 it('canais em zero evitam prefetch e reativação carrega sem esperar dez segundos',()=>{const s=mix(),calls=[];s.samples.load=(c,l)=>{calls.push({c,l});return Promise.resolve();};let voices=0;s.voicePack.load=()=>{voices++;return Promise.resolve();};Object.assign(s.settings,{sfxVolume:0,ambienceVolume:0,unitVoiceVolume:0});s.prepareScene(10);assert.equal(calls.length,0);assert.equal(voices,0);s.settings.sfxVolume=.7;s.prepareScene(10);assert.ok(calls[0].c.includes('tankShot'));assert.equal(calls[0].l.length,0);s.settings.ambienceVolume=.4;s.prepareScene(10);assert.ok(calls[1].l.includes('jetEngine'));s.settings.unitVoiceVolume=.6;s.prepareScene(10);assert.equal(voices,1);});
 it('cascos, rodas e esteiras respeitam madeira, pedra e travessia molhada',async()=>{for(const [type,def,prefix]of [['horseman',{class:'cavalry'},'hoof'],['truck',{class:'vehicle'},'wheel'],['tank',{class:'vehicle'},'track']])for(const [surface,terrain,suffix]of [['wood',2,'Wood'],['stone',0,'Stone'],[null,2,'Wet']]){const cue=movementCue({type},def,terrain,surface);assert.equal(cue,prefix+suffix);const audio=await renderCue(cue,.4);const m=measure(audio);assert.ok(!m.bad&&m.peak<.8&&m.rms>.001,cue);}});
 it('trocar superfície não contorna o intervalo da família de movimento',()=>{const s=mix();assert.ok(s.play('wheelWood',{group:'left'}));assert.ok(!s.play('wheelStone',{group:'left'}));assert.ok(s.play('wheelWet',{group:'right'}));});
 it('ambiente natural varia além do ciclo de oito segundos com parâmetros limitados',()=>{for(const family of ['wind','rain','river','coast','leaves']){assert.notEqual(naturalMotion(family,0).gain,naturalMotion(family,8).gain);for(let t=0;t<600;t+=.5){const m=naturalMotion(family,t);assert.ok(m.gain>=.72&&m.gain<=1&&m.color>=.86&&m.color<=1.14&&m.rate>=.988&&m.rate<=1.012);}}assert.equal(naturalMotion('tankEngine',0),null);});
 it('cenário cheio mantém clareza técnica nos três perfis sem saturar',async()=>{for(const profile of ['full','mono','small']){const m=measure(await renderScene('clarity',profile));assert.ok(!m.bad&&m.peak<.98&&m.rms>.001,profile);}});
});
