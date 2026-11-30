// Run on the local game: await (await import('./tests/lobby-ui.js')).runLobbyCheck(__app)
export async function runLobbyCheck(app){
 const results=[],wait=ms=>new Promise(r=>setTimeout(r,ms));
 const check=(name,ok)=>{results.push({name,ok:!!ok});if(!ok)throw Error(name);};
 const q=s=>document.querySelector(s),click=s=>{const n=q(s);if(!n)throw Error(s);n.click();};
 const game=app.g,tab=app.lobbyTab;app.lobbyTab=0;app.menu.main();
 try{
  check('Quatro modos e nove campanhas, a última a do capítulo 8',q('.lobby-tabs').children.length===4&&q('#lobby-campaigns').children.length===9&&q('#lobby-campaigns').lastElementChild.id==='card-chips'&&!q('#card-next'));
  // Rodadas 48 a 50: a partir de 1280 px, as nove campanhas ficam em duas fileiras, e os capítulos 6, 7 e 8 começam dentro
  // da tela (desde a rodada 50 não há capítulo planejado, e o cartão dos próximos capítulos sai).
  const tops=new Set([...q('#lobby-campaigns').children].map(c=>Math.round(c.getBoundingClientRect().top)));
  if(innerWidth>=1280)check('Duas fileiras de cartões em tela larga',tops.size===2);
  if(innerWidth>=1280&&innerHeight>=700)check('Capítulos 6, 7 e 8 à vista sem rolar',['#card-frente','#card-espaco','#card-chips'].every(s=>q(s).getBoundingClientRect().top<innerHeight-120));
  q('#tab-campaigns').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));
  check('Abas navegam pelo teclado',q('#tab-free').getAttribute('aria-selected')==='true'&&q('#lobby-campaigns').hidden);
  const seed=q('#seed');seed.value='470123';seed.dispatchEvent(new Event('input',{bubbles:true}));await wait(600);
  check('Prévia usa a semente escolhida',q('.map-preview').textContent.includes('470123')&&!q('.map-preview').textContent.includes('indisponível'));
  const side=q('#free-side');side.value='2';side.dispatchEvent(new Event('change',{bubbles:true}));await wait(300);
  let captured;const intro=app.menu.intro;app.menu.intro=(id,opts)=>{captured={id,opts};};
  try{click('#btn-free-review');}finally{app.menu.intro=intro;}
  check('Configuração mantém semente e perspectiva',captured?.opts.seed===470123&&captured.opts.perspective===2);
  check('Prévia não substitui a partida ativa',app.g===game);
  check('Ação da partida livre cabe na tela',q('#btn-free-review').getBoundingClientRect().bottom<=innerHeight&&q('#btn-free-review').getBoundingClientRect().top>=0);
  for(const id of ['btn-campaign','btn-campaign-ak','btn-campaign-ml','btn-campaign-in','btn-campaign-jp','btn-campaign-en','btn-campaign-fr','btn-campaign-sp','btn-campaign-ch']){
   app.lobbyTab=0;app.menu.main();click('#'+id);
   check(id+': percurso e bloqueios preservados',q('.campaign-route').children.length===q('.missions').children.length&&![...document.querySelectorAll('.mission.locked')].some(m=>m.querySelector('[data-mission]')));
  }
  app.lobbyTab=0;app.menu.main();click('#btn-campaign');click('[data-mission]');await wait(20);
  check('Introdução conserva objetivos, fontes e início',!!q('.briefing-summary section')&&!!q('.briefing-details .fact-hist')&&!!q('#btn-begin'));
  check('Contexto histórico começa recolhido',!q('.briefing-details').open);
  const {commandIcon}=await import('../src/ui/command-icons.js');check('Embarcar e cargos têm silhuetas distintas',commandIcon('board').innerHTML!==commandIcon('posts').innerHTML);
  const {selectionFootprint,selectionHeight}=await import('../src/render/selection-style.js');check('Indicadores respeitam porte e postura',selectionFootprint('truck')[0]>selectionFootprint('worker')[0]&&selectionHeight('machineGun',{anim:'ready'})<selectionHeight('machineGun',{anim:'walk'}));
 }finally{app.lobbyTab=tab;app.menu.main();}
 return results;
}
