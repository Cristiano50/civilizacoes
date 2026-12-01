// Rodada 53: a folha pintada que falha ao chegar (rede instável, servidor ocupado) é pedida de novo, em vez de deixar
// o desenho por código até o fim da partida. A mesma imagem e os mesmos tratadores: só a URL ganha ?tentativa=n, para
// o navegador não reaproveitar a resposta que falhou. O servidor local (tools/serve.ps1), o executável
// (tools/launcher/Launcher.cs) e o GitHub Pages ignoram a consulta e servem o mesmo arquivo.
// A folha que o servidor diz não ter não é pedida de novo: a página de teste publica o jogo sem as folhas pintadas, e lá
// cada uma esperaria as três tentativas, uns 16 s, antes de a largada abrir.
// Só apresentação: nada aqui toca o estado da partida.
export const ART_RETRY_DELAYS=[1500,4000,10000];
const stats={retried:0,gaveUp:0,missing:0};
export const artRetryStats=()=>({...stats});
const nextUrl=(base,n)=>base+(base.includes('?')?'&':'?')+'tentativa='+n;
// A folha falta quando o servidor responde um 4xx que não é de espera (408, 429) ou uma página no lugar da imagem. É um
// GET cortado no cabeçalho, porque o tools/serve.ps1 responde 500 ao HEAD. Sem resposta nenhuma, vale tentar de novo.
export function sheetGone(url){
 const stop=new AbortController();
 return fetch(url,{cache:'no-store',signal:stop.signal}).then(r=>{
  stop.abort();
  const s=r.status;
  return (s>=400&&s<500&&s!==408&&s!==429)||(r.ok&&/^text\/html/i.test(r.headers.get('content-type')||''));
 },()=>false);
}
// Uso: img.onerror=retryArt(img,()=>resolve(false)); giveUp corre depois da última tentativa, ou logo na primeira falha
// se o servidor diz não ter a folha. Só a primeira falha pergunta: depois dela, a folha existe e a falha é do caminho.
// giveUp recebe true quando a folha falta: o carregador que esquece a falha para pedir a folha outra vez mais tarde
// (pending=null) a guarda nesse caso, senão a pede a cada quadro (o terrain.js chama loadTerrainMaterials em todo setMap).
export function retryArt(img,giveUp,delays=ART_RETRY_DELAYS,next=nextUrl,gone=sheetGone){
 let tries=0,base=null;
 return ()=>{
  if(tries>=delays.length){stats.gaveUp++;giveUp(false);return;}
  base??=String(img.src).replace(/[?&]tentativa=\d+$/,'');
  const n=++tries;
  Promise.resolve(n===1&&gone(base)).then(missing=>{
   if(missing){stats.missing++;giveUp(true);return;}
   stats.retried++;
   setTimeout(()=>{img.src=next(base,n);},delays[n-1]);
  });
 };
}
