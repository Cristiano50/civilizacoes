// Rodada 58: guarda no navegador os arquivos do jogo já baixados, no site público. A lista arquivos.json, feita por
// tools/build-exe.ps1, traz o começo do SHA-256 de cada arquivo da versão; cada arquivo fica guardado com esse hash e só
// volta a ser baixado quando muda numa versão nova. Ao abrir o jogo de novo, só a lista vai à rede, e sem internet nem
// ela: o jogo abre com a última lista guardada. Arquivo que chega sem bater com o hash da lista (uma cópia velha num
// cache do caminho) é pedido mais uma vez direto do servidor e, se ainda não bater, usado sem ser guardado; assim uma
// página não guarda uma mistura de versões, o que importa para a partida em rede, em que todos rodam o mesmo código.
// Sem a lista (servidor local, exe, página de teste) o jogo não registra este trabalhador (main.js); se a lista sumir do
// site, ele apaga o que guardou e se desliga. Só transporte de arquivos: nada aqui toca o estado da partida.
const FILES='civ-arquivos-1',META='civ-lista-1';
const BASE=new URL('./',self.location.href);
const LIST=new URL('arquivos.json',BASE).href;
let current=null;
const pinned=new Map();   // página -> lista com que ela abriu: uma página não mistura duas versões

// Na instalação, o essencial da abertura: o código, os dados, os estilos e as imagens do menu (art/ui), uns 12 MB. As
// folhas das partidas são guardadas quando a partida as pede.
self.addEventListener('install',event=>{self.skipWaiting();event.waitUntil(fresh().then(list=>list&&keepShell(list)).catch(()=>{}));});
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
const shell=path=>!path.startsWith('tests/')&&(!path.startsWith('art/')||path.startsWith('art/ui/'));
async function keepShell(list){
 const cache=await caches.open(FILES),todo=Object.entries(list.arquivos).filter(([path])=>shell(path));
 const one=async([path,hash])=>{
  const url=new URL(path,BASE).href,key=url+'?h='+hash;
  if(await cache.match(key))return;
  try{const r=await fetch(url,{cache:'no-cache'});if(r.status!==200)return;const body=await r.arrayBuffer();if(await matches(body,hash))await cache.put(key,rebuilt(r,body));}catch(e){}
 };
 for(let i=0;i<todo.length;i+=6)await Promise.all(todo.slice(i,i+6).map(one));
}

async function stored(){
 if(current)return current;
 const r=await (await caches.open(META)).match(LIST);
 if(r)try{current=await r.json();}catch(e){}
 return current;
}
async function fresh(){
 let r;
 try{r=await fetch(LIST,{cache:'no-cache'});}catch(e){return stored();}   // sem rede: a última lista guardada
 if(r.status===404){await retire();return null;}
 if(!r.ok)return stored();
 let list;
 try{list=await r.clone().json();}catch(e){return stored();}
 if(!list||typeof list.arquivos!=='object')return stored();
 const old=await stored();
 current=list;
 await (await caches.open(META)).put(LIST,r);
 if(old&&old.versao!==list.versao)prune(list).then(()=>keepShell(list)).catch(()=>{});   // versão nova: o essencial dela também
 return list;
}
async function retire(){
 current=null;pinned.clear();
 await caches.delete(FILES);await caches.delete(META);
 await self.registration.unregister();
}
// Tira do guardado o que não está na lista nova: o que mudou ou saiu do jogo.
async function prune(list){
 const cache=await caches.open(FILES);
 for(const req of await cache.keys()){
  const u=new URL(req.url);
  if(list.arquivos[relative(u)]!==u.searchParams.get('h'))await cache.delete(req);
 }
}
function relative(u){
 const p=decodeURIComponent(u.pathname.slice(BASE.pathname.length));
 return p===''||p.endsWith('/')?p+'index.html':p;
}
const hex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');
const matches=async(body,hash)=>hex(await crypto.subtle.digest('SHA-256',body)).startsWith(hash);
// Uma resposta nova com o corpo já lido; só o tipo do arquivo segue junto.
const rebuilt=(r,body)=>new Response(body,{status:200,statusText:'OK',headers:{'content-type':r.headers.get('content-type')||'application/octet-stream'}});

async function serve(event,list){
 const req=event.request,u=new URL(req.url),path=relative(u),hash=list&&list.arquivos[path];
 if(!hash)return fetch(req);
 const key=new URL(path,BASE).href+'?h='+hash,cache=await caches.open(FILES);   // "/" e "/index.html" são a mesma página
 const hit=await cache.match(key);
 if(hit)return hit;
 let r=await fetch(req);
 if(r.status!==200||r.type!=='basic')return r;
 let body=await r.arrayBuffer();
 if(!(await matches(body,hash))){
  try{const again=await fetch(u.origin+u.pathname,{cache:'reload',credentials:'same-origin'});if(again.status===200){r=again;body=await again.arrayBuffer();}}catch(e){}
  if(!(await matches(body,hash)))return rebuilt(r,body);
 }
 event.waitUntil(cache.put(key,rebuilt(r,body.slice(0))).catch(()=>{}));
 return rebuilt(r,body);
}

self.addEventListener('fetch',event=>{
 const req=event.request;
 if(req.method!=='GET'||req.headers.has('range'))return;
 const u=new URL(req.url);
 if(u.origin!==self.location.origin||!u.pathname.startsWith(BASE.pathname))return;
 if(u.origin+u.pathname===LIST||u.pathname===new URL(self.location.href).pathname)return;   // a lista e este arquivo vão sempre à rede
 if(req.mode==='navigate'){
  event.respondWith(fresh().then(list=>{
   if(list&&event.resultingClientId){pinned.set(event.resultingClientId,list);if(pinned.size>40)pinned.delete(pinned.keys().next().value);}
   return serve(event,list);
  }).catch(()=>fetch(req)));
  return;
 }
 event.respondWith((async()=>serve(event,pinned.get(event.clientId)||await stored()||await fresh()))().catch(()=>fetch(req)));
});
