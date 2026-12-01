// Rodada 53: o mapa de folhas de um carregador das eras 6 a 10 que pede a folha que falta na primeira vez que o desenho
// a procura. A partida baixa só as folhas do que pode mostrar (src/render/era-art.js); se outra coisa aparece (um reforço
// de roteiro, a ficha de uma unidade da era seguinte, uma peça que um desenho usa de outro), a folha é pedida aqui, uma
// vez, e o desenho por código vale até ela chegar. Só apresentação: nada aqui toca o estado da partida.
export function demandSheets(layout,load){
 const asked=new Set();
 const want=id=>{if(asked.has(id)||!Object.hasOwn(layout,id))return;asked.add(id);setTimeout(()=>load([id]),0);};
 return new class extends Map{
  get(id){const v=super.get(id);if(v===undefined)want(id);return v;}
  has(id){if(super.has(id))return true;want(id);return false;}
 }();
}
