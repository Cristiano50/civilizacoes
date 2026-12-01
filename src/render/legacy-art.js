// Rodada 58: as folhas que a abertura esperava antes de mostrar o menu (as unidades da Suméria, de Mali, do Índico e do
// Japão, o cenário, os ofícios e os materiais do trem): 352 arquivos e 212 MB em PNG, 42 s até o menu no site público,
// sem cache. Agora o menu aparece só com os dados e as capas. A partida as pede atrás da tela de carregamento
// (scene-preload.js); a partida em rede, que não espera, as pede ao abrir a tela de criar ou de entrar numa sala
// (ui/multiplayer.js). Baixá-las em segundo plano com o menu aberto travava o menu: cada folha é aberta e medida na linha
// principal da página, e o menu chegou a ficar 5,6 s sem responder, com 8,2 s de tarefas longas em 14 s. Quem desenhar
// antes de elas chegarem tem os desenhos guardados refeitos quando elas terminam: os sprites (renderer.js), os pedaços do
// chão (terrain.js) e os retratos (ui/visual.js) olham legacyArtRevision. Só apresentação: nada aqui toca o estado da
// partida.
import {loadUnitArt} from './villager.js';
import {loadScenery} from './scenery.js';
import {loadTrainMaterials} from './train-model.js';

let job=null,revision=0;
export const legacyArtRevision=()=>revision;
// Uma vez por página. Uma folha que falta não segura a partida: os carregadores já desistem dela sozinhos, e o desenho
// por código vale no lugar, como antes.
export function loadLegacyArt(){
 return job||=Promise.all([loadUnitArt(),loadScenery(),loadTrainMaterials()]).then(()=>{revision++;return true;},e=>{revision++;console.warn('folhas da abertura',e);return true;});
}

// Cada arquivo de art/ que chega, de qualquer carregador. As folhas antigas não contam revisão a cada imagem; sem isto a
// tela de carregamento acharia que nada chega enquanto elas baixam e ofereceria os gráficos temporários antes da hora.
let arrivals=0;
try{new PerformanceObserver(list=>{for(const e of list.getEntries())if(e.name.includes('/art/'))arrivals++;}).observe({type:'resource'});}catch(e){}
export const artArrivals=()=>arrivals;
