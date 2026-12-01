import {AudioLoader} from './loading.js';
import {prepareSample} from './samples.js';
export const VOICE_LINES={
 worker:{select:['Estou pronto.','Pode contar comigo.'],move:['Estou a caminho.','Vamos até lá.'],work:['Vou começar o trabalho.','Pode deixar comigo.'],attack:['Vou me defender.','Vamos enfrentar o inimigo.']},
 military:{select:['Aguardando suas ordens.','Pronto para avançar.'],move:['Avançando para a posição.','Estamos a caminho.'],work:['Vamos preparar a posição.','Pode contar conosco.'],attack:['Vamos ao ataque!','Avançar contra o inimigo!']}
};
export const EXTRA_VOICE_LINES={"worker":{"build":["Vou levantar esta construção.","Vamos começar a obra."],"repair":["Vou consertar os danos.","Vamos reparar a construção."],"gather":["Vou recolher os recursos.","Vamos abastecer a cidade."]},"military":{"sail":["Preparando para navegar.","Seguimos para o destino."],"drive":["Veículo pronto para partir.","Seguindo pela rota indicada."]}};
for(const [group,actions]of Object.entries(EXTRA_VOICE_LINES))Object.assign(VOICE_LINES[group],actions);
VOICE_LINES.military.fly=['Rota confirmada. Iniciando deslocamento.','Tripulação pronta. Seguindo para a posição.','Piloto a postos. Vamos para o destino.'];
export function responseAction(action,unit){
 if(action!=='move')return action;
 if(['fighter','bomber','monoplane','heavyBomber','transportPlane','jetFighter','attackHelicopter','transportHelicopter'].includes(unit.type))return 'fly';
 if(['boat','pirogue','prau','dhow','nau','junk','seaMerchant','tradeJunk','frigate','submarine','carrier'].includes(unit.type))return 'sail';
 if(['truck','tank','armoredCar','locomotive','mediumTank','battleTank','samBattery','missileLauncher','rocketLauncher'].includes(unit.type))return 'drive';return action;
}
export const voiceGroup=unit=>['worker','caravan','merchant','seaMerchant'].includes(unit.type)?'worker':'military';
export class VoicePack{
 constructor(ctx){this.ctx=ctx;this.buffers=new Map();this.failures=[];this.jobs=new Map();this.loader=new AudioLoader();this.priorities=new Map();this.queue=[];this.active=0;}
 schedule(id,priority,task){return new Promise((resolve,reject)=>{this.queue.push({id,priority,task,resolve,reject});this.drain();});}
 drain(){while(this.active<2&&this.queue.length){this.queue.sort((a,b)=>b.priority-a.priority);const item=this.queue.shift();this.active++;Promise.resolve().then(item.task).then(item.resolve,item.reject).finally(()=>{this.active--;this.drain();});}}
 load(actions=null,priority=0){
  const jobs=[];
  for(const [group,entries]of Object.entries(VOICE_LINES))for(const [action,lines]of Object.entries(entries)){
   if(actions&&!actions.includes(group+':'+action))continue;
   const id=group+':'+action;this.priorities.set(id,Math.max(priority,this.priorities.get(id)||0));for(const item of this.queue)if(item.id===id)item.priority=Math.max(item.priority,priority);
   if(!this.jobs.has(id))this.jobs.set(id,(async()=>{for(let i=0;i<lines.length;i++){
    const key=group+'-'+action+'-'+i,version=action==='fly'?'v55':EXTRA_VOICE_LINES[group]?.[action]?'v53':'v52';
    if(this.buffers.has(key))continue;
    try{await this.schedule(id,this.priorities.get(id)||0,async()=>{const raw=await this.loader.decoded(this.ctx,new URL('../../art/audio/'+version+'/voice-pt-'+key+'.ogg',import.meta.url));this.buffers.set(key,prepareSample(this.ctx,raw,raw.duration,-18));});}
    catch(e){this.failures.push({key,error:String(e)});if(this.failures.length>64)this.failures.shift();}
   }})());jobs.push(this.jobs.get(id).finally(()=>{this.jobs.delete(id);this.priorities.delete(id);}));
  }return Promise.all(jobs).then(()=>this);
 }
}
