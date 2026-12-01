import {describe,it,assert} from './harness.js';
import {waitForArt} from '../src/render/scene-preload.js';
describe('Preparação visual da partida',()=>{
 it('aguarda todos os carregamentos antes de liberar a apresentação',async()=>{
  let release;const job=new Promise(r=>release=r);let done=false;
  const ready=waitForArt([Promise.resolve(true),job],1000).then(r=>{done=true;return r;});
  await Promise.resolve();assert.equal(done,false);release([true,[true]]);
  assert.equal((await ready).ready,true);
 });
 it('arquivo inválido oferece alternativa em vez de sucesso falso',async()=>{
  assert.equal((await waitForArt([Promise.resolve([true,[false]])])).ready,false);
 });
 it('erro de rede não rejeita a preparação inteira',async()=>{
  assert.deepEqual(await waitForArt([Promise.reject(Error('network'))]),{ready:false,timedOut:false});
 });
 it('download sem resposta tem prazo e pode continuar depois',async()=>{
  let finish;const job=new Promise(r=>finish=r);
  assert.deepEqual(await waitForArt([job],20),{ready:false,timedOut:true});finish(true);
  assert.equal((await waitForArt([job])).ready,true);
 });
});
