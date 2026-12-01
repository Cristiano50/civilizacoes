import {UnitResponses} from '../src/audio/responses.js';
import {Sound} from '../src/audio/sound.js';
import {composePiece} from '../src/audio/music.js';
import {Soundscape} from '../src/audio/soundscape.js';
import {DEFAULT_SETTINGS} from '../src/ui/profile.js';
export const SCENES={
 modernBattle:{title:'Era 10: blindados, mísseis e alerta',theme:'coldwar',layers:{tankEngine:.45,rotorEngine:.3},cues:['tankShot','atgmLaunch','missileImpact','samLaunch','airBurst','missileLaunch','alert']},
 modernSea:{title:'Fragata e submarino — sem velas',theme:'coldwar',layers:{navalEngine:.5,subEngine:.25,wake:.2},cues:['steelHull','torpedoLaunch','underwaterBlast','samLaunch','steelShipSink','submarineSink']},
 modernAir:{title:'Jato e helicóptero em lados opostos',theme:'worldwar',layers:{jetEngineL:.4,jetEngineLSum:.4,jetEngineLPan:-.65,rotorEngineR:.4,rotorEngineRSum:.4,rotorEngineRPan:.65},cues:['jetRise','rotorRise','machineBurst','rocketLaunch','jetFall','rotorFall','alert']},
 modernCity:{title:'Instalações modernas e recarga',theme:'coldwar',layers:{reactor:.25,electronics:.2,hangar:.2},cues:['tubeOpen','tubeLoad','tubeLatch','rackLatch','factoryStart','factoryStop','alert']},
 industryStereo:{title:'Indústria à esquerda e oficina à direita',theme:'industrial',layers:{industryL:.5,industryLSum:.5,industryLPan:-.7,workshopR:.5,workshopRSum:.5,workshopRPan:.7},cues:['factoryStart','woodWork','factoryStop','alert']},
 propulsion:{title:'Combustão, vapor e hélices',theme:'industrial',layers:{wind:.1},cues:['engineStart','engineStop','trainWhistle','trainBrake','propellerRise','propellerFall']},

 reloads:{title:'Recargas por armamento',theme:'greatwar',layers:{wind:.1},timeline:[[.5,'rifleBoltOpen'],[1,'rifleClip'],[1.5,'rifleBoltClose'],[2,'beltCover'],[2.5,'beltFeed'],[3,'beltLatch'],[4,'cannonSwab'],[5,'cannonCharge'],[6,'cannonRam'],[7,'tankBreech'],[8,'tankShell'],[9,'tankLock'],[10,'mortarHandle'],[11,'mortarLoad']],cues:[]},
 priority:{title:'Falas, motores e aviso urgente',theme:'greatwar',layers:{tankEngine:.6,rain:.7,industry:.3},timeline:[[.5,'voice:worker:repair'],[.9,'gasAlert'],[3,'voice:truck:move'],[3.4,'alert'],[5.5,'voice:dhow:move'],[6,'hunger'],[8,'voice:worker:build'],[10.5,'voice:worker:gather']],cues:[]},
 engineCycle:{title:'Motor: parado, aceleração e desaceleração',theme:'greatwar',layers:{wind:.1},timeline:[[.2,'motor:0'],[3,'motor:0.9'],[6,'motor:0.8'],[9,'motor:0.1']],cues:[]},
 factory:{title:'Fábrica: produção e parada',theme:'industrial',layers:{wind:.15},cues:['industryOn','woodWork','industryOff','order','industryOn','complete']},
 cannon:{title:'Canhão: disparo e recarga',theme:'industrial',layers:{wind:.15},timeline:[[.6,'cannonShot'],[1,'cannonSwab'],[2.4,'cannonCharge'],[5,'cannonRam'],[6.6,'cannonShot'],[7,'cannonSwab'],[8.4,'cannonCharge'],[11,'cannonRam']],cues:[]},
 motors:{title:'Motores: esquerda e direita',theme:'greatwar',layers:{engineL:1,engineLSum:.4,engineLPan:-.7,engineLLoad:.6,armoredEngineR:1,armoredEngineRSum:.4,armoredEngineRPan:.7,armoredEngineRLoad:.8},cues:['wheelRoll','trackRoll','order','wheelRoll','alert']},
 voices:{title:'Vozes: aldeão e militar',theme:'ancient',layers:{wind:.2},timeline:[[.6,'voice:worker:select'],[3,'voice:spearman:select'],[5.4,'voice:worker:work'],[7.8,'voice:spearman:attack'],[10.2,'voice:worker:move']],cues:[]},
 materials:{title:'Madeira, barro e alvenaria',theme:'ancient',layers:{wind:.15},cues:['woodWork','collapseWood','clayWork','collapseEarth','stoneWork','collapseStone']},
 city:{title:'Cidade e trabalho',theme:'ancient',layers:{wind:.4,leaves:.6},cues:['woodWork','footstep','buildWork','harvestWork','clayWork','complete']},
 battle:{title:'Combate e aviso',theme:'greatwar',layers:{tankEngine:.65,tankEngineLoad:.7},cues:['rifleShot','rifleReload','machineBurst','tankShot','vehicleWreck','alert']},
 rain:{title:'Chuva e passos',theme:'japan',layers:{rain:.8,river:.5},cues:['wetStep','ramrodReload','wetStep','woodWork','hunger']},
 sea:{title:'Navegação',theme:'maritime',layers:{wake:.7,rigging:.4,wind:.4},cues:['hullCreak','sailFlap','waterWork','hullCreak','shipSink']},
 rail:{title:'Ferrovia e indústria',theme:'industrial',layers:{steam:.7,steamLoad:.5,industry:.4},cues:['trainWhistle','railClack','railClack','railClack','trainBrake']},
};
SCENES.bridgeTraffic={title:'Travessias: cascos, rodas e esteiras',theme:'industrial',layers:{river:.35,wind:.2},cues:['hoofWood','hoofStone','hoofWet','wheelWood','wheelStone','wheelWet','trackWood']};
SCENES.clarity={title:'Clareza: erro, pesquisa, combate e ambiente cheio',theme:'coldwar',layers:{rain:1,wind:1,river:1},timeline:[[.5,'complete'],[.6,'error'],[1,'research'],[2,'tankShot'],[3,'trackStone'],[4,'wheelWood'],[5,'hoofWet'],[6,'gasAlert'],[6.1,'hunger'],[8,'rifleShot'],[9,'trackWet']],cues:[]};
for(const family of ['engine','armoredEngine','tankEngine','propeller','airshipEngine','steam','jetEngine','rotorEngine','navalEngine','subEngine','industry','workshop','hangar','electronics','launchWorks','reactor'])for(const side of ['L','R']){SCENES.clarity.layers[family+side]=.5;SCENES.clarity.layers[family+side+'Sum']=.5;SCENES.clarity.layers[family+side+'Pan']=side==='L'?-.6:.6;}
export async function renderScene(name,profile='full',seconds=12,{source='recorded',bus='all'}={}){
 const scene=SCENES[name],ctx=new OfflineAudioContext(2,24000*seconds,24000),sound=new Sound({...DEFAULT_SETTINGS},{context:ctx});if(source==='recorded')await sound.samples.load();if(name==='voices'||name==='priority')await sound.voicePack.load();const responses=new UnitResponses(sound.settings,sound,()=>'pt-BR',null);
 if(bus!=='all')for(const key of ['sfx','alerts','ambience','musicBus','unitVoice'])if(key!==bus){sound[key].disconnect();}
 const delayed=source==='slow';let recovered=false;
 let output=ctx.destination;
 if(profile==='mono'){const mono=ctx.createGain();mono.channelCount=1;mono.channelCountMode='explicit';mono.connect(ctx.destination);output=mono;}
 if(profile==='small'){const hp=ctx.createBiquadFilter(),lp=ctx.createBiquadFilter();hp.type='highpass';hp.frequency.value=180;lp.type='lowpass';lp.frequency.value=6000;hp.connect(lp).connect(ctx.destination);output=hp;}
 // Preserve the production mixer and ceiling; route its final output through the listening profile.
 sound.output.disconnect();sound.output.connect(output);
 let currentLayers={...scene.layers};const scape=new Soundscape();scape.update(sound,currentLayers);
 sound.music.theme=scene.theme;sound.music.mood=name==='battle'?'tension':'calm';sound.music.gain.gain.value=1;sound.music.drums.gain.value=name==='battle'?1:0;
 const music=[];for(let at=0,seed=13;at<seconds;seed++){const p=composePiece(seed,scene.theme);for(const e of p.events)if(at+e.t<seconds)music.push({...e,t:at+e.t});at+=p.length;}
 let musicIndex=0;const pumpMusic=until=>{while(musicIndex<music.length&&music[musicIndex].t<until){const e=music[musicIndex++];sound.music.play(e,e.t);}};
 const scheduled=[];for(let cycle=0;cycle<seconds;cycle+=12)for(let i=0;i<scene.cues.length;i++){const t=cycle+.6+i*1.6;if(t<seconds)scheduled.push({t,cue:scene.cues[i],variant:(i%3)/3});}
 if(scene.timeline){for(let cycle=0;cycle<seconds;cycle+=12)for(const [at,cue]of scene.timeline)if(cycle+at<seconds)scheduled.push({t:cycle+at,cue,variant:0});scheduled.sort((a,b)=>a.t-b.t);}
 const trigger=e=>{
  if(e.cue==='ambienceTick'){scape.update(sound,currentLayers);return;}
  if(e.cue.startsWith('motor:')){const load=Number(e.cue.split(':')[1]);currentLayers={engine:.7,engineLoad:load};scape.update(sound,currentLayers);}
  else if(e.cue==='industryOn'||e.cue==='industryOff')scape.update(sound,currentLayers={...scene.layers,industry:e.cue==='industryOn'?.8:0});
  else if(e.cue.startsWith('voice:')){const [,type,action]=e.cue.split(':');responses.say(action,{kind:'unit',type},ctx.currentTime*1000);}
  else sound.play(e.cue,{variant:e.variant});
 };
 for(let t=.18;t<seconds;t+=.18)scheduled.push({t,cue:'ambienceTick'});scheduled.sort((a,b)=>a.t-b.t);
 // Offline suspensions advance the actual audio clock before invoking the real mixer.
 pumpMusic(scheduled[0]?.t??seconds);
 const buckets=new Map();for(const e of scheduled){const frame=Math.floor(e.t*ctx.sampleRate/128);if(!buckets.has(frame))buckets.set(frame,[]);buckets.get(frame).push(e);}
 const groups=[...buckets.entries()];
 const jobs=groups.map(([frame,events],i)=>ctx.suspend(frame*128/ctx.sampleRate).then(async()=>{if(delayed&&!recovered&&ctx.currentTime>=4){await sound.samples.load();recovered=true;}for(const e of events)trigger(e);pumpMusic(groups[i+1]?.[0]*128/ctx.sampleRate||seconds);return ctx.resume();}));
 const buffer=await ctx.startRendering();await Promise.all(jobs);scape.stop();return buffer;
}
