import {Sound} from '../src/audio/sound.js';
import {UnitResponses} from '../src/audio/responses.js';
import {DEFAULT_SETTINGS} from '../src/ui/profile.js';

// Fault injection exercises the production loader and real bundled audio files.
// Only the failure and cooldown clocks are controlled; no production globals change.
export async function auditNetwork(mode,onEvent=()=>{}){
 const ctx=new OfflineAudioContext(2,24000*5,24000),sound=new Sound({...DEFAULT_SETTINGS,unitVoices:true},{context:ctx}),bank=sound.samples;
 const report={mode,events:[]},emit=text=>{report.events.push(text);onEvent(text);};
 let clock=0,attempts=0;bank.loader.now=()=>clock;bank.loader.sleep=async()=>{};
 const target=url=>String(url).endsWith('tank-shot.mp3');
 if(mode==='invalid'){
  let corrupt=true;bank.loader.fetcher=async(url,options)=>{if(target(url)){attempts++;if(corrupt)return {ok:true,arrayBuffer:async()=>new ArrayBuffer(12)};}return fetch(url,options);};
  sound.play('tankShot');emit('Antes do download: disparo de reserva.');
  await bank.load(['tankShot'],[]);report.partial=bank.buffers.get('tankShot')?.length||0;
  emit('Arquivo original inválido; '+report.partial+' variantes válidas disponíveis.');
  await bank.load(['tankShot'],[]);report.protected=attempts===1;
  corrupt=false;clock=5001;await bank.load(['tankShot'],[]);
  report.recovered=bank.buffers.get('tankShot')?.length===4;report.attempts=attempts;
  emit('Após o intervalo de proteção: quatro variantes disponíveis.');
 }else if(mode==='interrupted'){
  bank.loader.fetcher=async(url,options)=>{const response=await fetch(url,options);if(target(url)&&++attempts<3)return {ok:true,arrayBuffer:async()=>{await response.arrayBuffer();throw new TypeError('Simulated interrupted response body');}};return response;};
  sound.play('tankShot');emit('Antes do download: disparo de reserva.');await bank.load(['tankShot'],[]);
  report.attempts=attempts;report.recovered=bank.buffers.get('tankShot')?.length===4;report.protected=attempts===3;
  emit('Duas transferências interrompidas; terceira tentativa recuperou a gravação.');
 }else if(mode==='partial'){
  let release,arrive;const hold=new Promise(r=>release=r),reached=new Promise(r=>arrive=r);
  bank.loader.fetcher=async(url,options)=>{if(String(url).endsWith('tank-2.ogg')){arrive();await hold;}return fetch(url,options);};
  const pending=bank.load(['tankShot'],[]);await reached;
  report.partial=bank.buffers.get('tankShot')?.length||0;report.protected=!!bank.play('tankShot',sound.sfx,.1,0);
  emit(report.partial+' variantes já reproduzíveis; última transferência ainda pendente.');release();await pending;
  report.recovered=bank.buffers.get('tankShot')?.length===4;emit('Última variante incorporada sem interromper as anteriores.');
 }else if(mode==='voices'){
  const pack=sound.voicePack,order=[];let active=0,peak=0;
  pack.loader.fetcher=async(url,options)=>{active++;peak=Math.max(peak,active);order.push(String(url).split('/').pop());try{await new Promise(r=>setTimeout(r,15));return await fetch(url,options);}finally{active--;}};
  const background=pack.load(['worker:select','worker:move','worker:work','worker:build','worker:repair','worker:gather']);
  const command=pack.load(['worker:repair'],1);await Promise.all([background,command]);
  report.maxConcurrent=peak;report.nextRequested=order[2];
  // Simulate a partially cached action; variant 1 must beat generic select-0.
  pack.buffers.delete('worker-repair-0');const specific=pack.buffers.get('worker-repair-1');
  const responses=new UnitResponses(sound.settings,sound,()=> 'pt-BR',null);responses.say('repair',{kind:'unit',type:'worker'},0);
  report.specific=responses.clip?.src.buffer===specific;report.protected=peak<=2&&order[2]?.includes('worker-repair');report.recovered=report.specific;
  emit('Máximo de '+peak+' downloads simultâneos; ordem de reparo priorizada.');emit(report.specific?'Reproduzindo fala específica disponível.':'Falha ao escolher a fala específica.');
  await Promise.all([...pack.jobs.values()]);
 }else throw Error('Unknown network audit');
 if(mode!=='voices')bank.play('tankShot',sound.sfx,2.5,.6);
 report.passed=!!(report.protected&&report.recovered);const buffer=await ctx.startRendering();
 let peak=0;for(let ch=0;ch<buffer.numberOfChannels;ch++)for(const x of buffer.getChannelData(ch))peak=Math.max(peak,Math.abs(x));
 report.peak=peak;report.passed=report.passed&&Number.isFinite(peak)&&peak<.98;
 return {report,buffer};
}
