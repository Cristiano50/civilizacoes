import {entrance,previewRelief} from './journey.js';
import {el,icon} from './dom.js';
import {createGame} from '../core/state.js';
import {Minimap} from '../render/minimap.js';
import {drawRandomPreview} from './maps.js';
const tr=(a,pt,en)=>a.i18n.primary==='en'?en:pt;
const ids=['first_cities','akkad','mali','indico','teppo','vapor','frente','espaco','chips'];
const cards=['card-hist','card-akkad','card-mali','card-indico','card-teppo','card-vapor','card-frente','card-espaco','card-chips','card-next'];
// Rodada 48: o cartão de cada campanha, para o teste conferir que nenhuma fica fora do menu.
export const CAMPAIGN_CARDS=Object.fromEntries(ids.map((id,i)=>[id,cards[i]]));
// Capítulos ainda sem campanha (data/intros.json): aparecem num cartão próprio depois das campanhas, em ordem.
export function plannedChapters(intros){return (intros?.chapters||[]).filter(c=>c.status!=='playable').sort((p,q)=>p.n-q.n);}
function nextChaptersCard(a){
 const list=plannedChapters(a.data.intros),t=(k,p)=>a.i18n.t(k,p);if(!list.length)return null;
 return el('section',{class:'card next-chapters',id:'card-next'},
  el('div',{class:'mode-badge planned',text:t('menu.inPreparation')}),
  el('h2',{text:t('menu.nextChapters')}),
  el('ul',{class:'next-list'},...list.map(c=>el('li',{},el('b',{text:t('menu.chapterN',{n:c.n})}),' · '+t(c.titleKey)))),
  el('p',{class:'campaign-progress',text:t('menu.nextText')}));
}
export function cover(index,cls='',mark=null){
 if(index===0){const node=el('div',{class:'painted-cover cover-lagash '+cls,'aria-hidden':'true'});node.append(el('div',{class:'cover-art'}));return node;}
 if(index===8){const node=el('div',{class:'painted-cover cover-chips '+cls,'aria-hidden':'true'});node.append(el('div',{class:'cover-art'}));return node;}
 if(index===7){const node=el('div',{class:'painted-cover cover-space '+cls,'aria-hidden':'true'});node.append(el('div',{class:'cover-art'}));return node;}
 // Capítulo 6 (rodada 48): a folha das capas tem seis; a sétima é uma capa lisa até haver pintura própria,
 // com o número do capítulo no cartão do menu para não parecer imagem que faltou.
 if(index===6){const node=el('div',{class:'painted-cover cover-frente '+cls,'aria-hidden':'true'});node.append(el('div',{class:'cover-art'}));return node;}
 if(index>6){const node=el('div',{class:'painted-cover cover-plain '+cls,'aria-hidden':'true'});if(mark?.[0])node.append(el('div',{class:'cover-mark'},el('b',{text:mark[0]}),mark[1]?el('span',{text:mark[1]}):null));return node;}
 const node=el('div',{class:'painted-cover '+cls,'aria-hidden':'true'});
 const art=el('div',{class:'cover-art'});node.append(art);art.style.backgroundPosition=`${index%3*50}% ${Math.floor(index/3)*100}%`;return node;
}
export function buildLobby(menu,a){
 const box=menu.querySelector('.menu-box'),grid=box.querySelector('.cards');box.classList.add('main-menu','painted-lobby');
 const subtitle=box.querySelector(':scope > .subtitle');
 if(subtitle)subtitle.textContent=tr(a,'Campanhas históricas · Das primeiras cidades à corrida dos chips | Partida livre · Eras 1 a 10','Historical campaigns · From the first cities to the chip race | Free play · Eras 1–10');
 const tabs=el('div',{class:'lobby-tabs',role:'tablist','aria-label':tr(a,'Escolher modo de jogo','Choose game mode')});
 const sections=['campaigns','free','multi','tutorial'].map((id,i)=>el('section',{id:'lobby-'+id,role:'tabpanel','aria-labelledby':'tab-'+id,hidden:i!==0,class:'lobby-page'}));
 const next=nextChaptersCard(a);if(next)grid.append(next);
 const marks={'card-frente':['6','1914–1918'],'card-espaco':['7','1957–1969'],'card-chips':['8','1987–2025'],'card-next':[plannedChapters(a.data.intros).map(c=>c.n).join(' · ')]};
 cards.forEach((id,i)=>{const c=box.querySelector('#'+id);if(!c)return;c.prepend(cover(i,'',marks[id]));const progress=c.querySelector('.campaign-progress');progress?.classList.add('progress-caption');
 if(i<ids.length){const badge=c.querySelector('.mode-badge');if(badge)badge.textContent=tr(a,'Campanha histórica','Historical campaign')+' · '+(i===3?'4A':i===4?'4B':i>4?i:i+1);
 const nums=progress?.textContent.match(/(\d+)\s*\/\s*(\d+)/);if(nums){const done=Number(nums[1]),total=Number(nums[2]);c.dataset.progress=done>=total?'complete':done?'active':'available';progress.before(el('span',{class:'campaign-state',text:done>=total?tr(a,'✓ Concluída','✓ Completed'):done?tr(a,'◈ Em andamento','◈ In progress'):tr(a,'Disponível','Available')}));progress.after(el('progress',{class:'card-progress',max:total,value:done,'aria-label':tr(a,'Missões concluídas','Completed missions')}));}}
 sections[0].append(c);});
 const free=box.querySelector('#card-free'),multi=box.querySelector('#btn-mp-create')?.closest('.card'),tutorial=box.querySelector('#card-tut');
 if(free)sections[1].append(free);if(multi)sections[2].append(multi);if(tutorial){tutorial.prepend(cover(0));sections[3].append(tutorial);}
 const names=[tr(a,'Campanhas','Campaigns'),tr(a,'Partida livre','Skirmish'),tr(a,'Multijogador','Multiplayer'),tr(a,'Aprender a jogar','Learn to play')];
 const hint=el('button',{class:'btn campaign-scroll-hint',type:'button',onclick:()=>sections[0].querySelector('#card-teppo')?.scrollIntoView({block:'start',behavior:'smooth'})},tr(a,'Ir aos capítulos finais ↓','Go to later chapters ↓'));
 let opening;const initialHome=a.lobbyTab==null||a.lobbyTab===-1;
 const select=i=>{box.classList.remove('journey-home');if(opening)opening.home.hidden=true;hint.hidden=i!==0;a.lobbyTab=i;sections.forEach((s,j)=>{s.hidden=i!==j;tabs.children[j].setAttribute('aria-selected',String(i===j));tabs.children[j].tabIndex=i===j?0:-1;});if(i===1)free?.dispatchEvent(new Event('preview'));};
 sections.forEach((s,i)=>{const b=el('button',{class:'btn',id:'tab-'+['campaigns','free','multi','tutorial'][i],role:'tab','aria-controls':s.id,'aria-selected':String(i===0),tabindex:i===0?'0':'-1',onclick:()=>select(i)},names[i]);b.onkeydown=e=>{if(!['ArrowRight','ArrowLeft','Home','End'].includes(e.key))return;e.preventDefault();const j=e.key==='Home'?0:e.key==='End'?3:(i+(e.key==='ArrowRight'?1:3))%4;select(j);tabs.children[j].focus();};tabs.append(b);});
 grid.replaceWith(tabs,hint,...sections);sections[0].classList.add('campaign-grid');
 for(const c of sections[0].children){const ps=[...c.children].filter(n=>n.tagName==='P'&&!n.classList.contains('campaign-progress'));if(ps.length){const details=el('details',{class:'mode-description'},el('summary',{text:tr(a,'História e contexto','History and context')}));ps[0].before(details);ps.forEach(p=>details.append(p));}}
 const resume=box.querySelector('#btn-continue');if(resume){resume.classList.add('continue-game','primary');tabs.before(resume);}
 // Keep global controls and the historical library accessible without stretching cards.
 const heading=[...box.children].find(n=>n.tagName==='H3');if(heading){const library=el('details',{class:'menu-library'},el('summary',{text:tr(a,'Capítulos e informações do projeto','Chapters and project information')}));let n=heading.nextSibling;while(n){const next=n.nextSibling;library.append(n);n=next;}heading.replaceWith(library);}
 const demos=[...box.querySelectorAll('button')].filter(b=>[a.i18n.t('menu.fordBattle'),a.i18n.t('menu.valley')].includes(b.textContent));if(demos.length){const d=el('details',{class:'menu-demos'},el('summary',{text:tr(a,'Explorar cenários de demonstração','Explore demonstration scenarios')}),el('div',{class:'row'},...demos));box.querySelector('.menu-library')?.before(d);}
 if(free)setupFree(free,a,box);
 if(multi){multi.prepend(cover(3,'multiplayer-cover'));multi.querySelector('h2')?.insertAdjacentElement('afterend',el('p',{class:'subtitle',text:tr(a,'Uma sala para reunir aliados e adversários.','A room to gather allies and opponents.')}));}
 opening=entrance(box,a,select);
 select(Math.min(3,Math.max(0,a.lobbyTab||0)));if(initialHome)opening.show();
}
function setupFree(card,a,box){
 card.classList.add('free-setup');const start=card.querySelector(':scope > button');start.id='btn-free-review';start.textContent=tr(a,'Revisar e iniciar','Review and start');
 const options=[...card.children].find(n=>n.tagName==='DIV'&&!n.classList.contains('mode-badge'));
 options.classList.add('free-fields');
 const preview=el('aside',{class:'map-preview'}),canvas=el('canvas',{width:720,height:440,role:'img','aria-label':tr(a,'Prévia do terreno selecionado','Selected terrain preview')}),caption=el('p',{class:'small','aria-live':'polite'});
 const identity=el('div',{class:'preview-identity'});preview.append(el('h3',{text:tr(a,'Seu campo de batalha','Your battlefield')}),canvas,identity,caption);
 const layout=el('div',{class:'setup-layout'},preview,options);card.append(layout);
 const seed=card.querySelector('#seed');if(!seed.value)seed.value=String(a.previewSeed??(a.previewSeed=Math.floor(Math.random()*1e9)));
 const roll=el('button',{class:'btn',type:'button',onclick:()=>{seed.value=String(a.previewSeed=Math.floor(Math.random()*1e9));update();}},tr(a,'Sortear outro mapa','Roll another map'));
 // Rodada 55: o ambiente de mapas também se abre da prévia (o mesmo botão da linha do mapa).
 const maps=el('button',{class:'btn',type:'button',id:'free-map-open',onclick:()=>card.querySelector('#free-map-choose')?.click()},tr(a,'Escolher mapa…','Choose map…'));
 maps.prepend(icon('map'));preview.append(el('div',{class:'preview-buttons'},maps,roll));preview.append(el('p',{class:'map-key',text:tr(a,'Círculos: cidades · ∧ rampas · = vaus · Sombras: relevo','Circles: cities · ∧ ramps · = fords · Shading: elevation')}));
 const actions=el('div',{class:'setup-actions'},el('span',{class:'small',text:tr(a,'Confira as opções e escolha seu lado.','Review the settings and choose your side.')}),start);card.append(actions);const quick=el('button',{class:'btn primary setup-quick',id:'btn-free-quick',onclick:()=>start.click(),text:tr(a,'Revisar e iniciar','Review and start')});preview.append(quick);
 // Two-column fields preserve the original controls, event listeners and hidden groups.
 const labels=options.querySelectorAll('label.opt');labels.forEach(l=>l.classList.add('setup-field'));
 const originalNotes=[...options.querySelectorAll('p.small')];if(originalNotes.length){const details=el('details',{class:'setup-notes'},el('summary',{text:tr(a,'Regras e detalhes das opções','Rules and option details')}));originalNotes.filter(p=>!p.id).forEach(p=>details.append(p));options.append(details);}
 const difficulty=box.querySelector('#difficulty');if(difficulty){const l=difficulty.closest('label');if(l){options.append(l);l.classList.add('setup-field');}const desc=box.querySelector('#diff-desc');if(desc)options.append(desc);}
 const advanced=el('details',{class:'setup-advanced'},el('summary',{text:tr(a,'Opções avançadas: semente e comportamento','Advanced: seed and behaviour')}));
 for(const id of ['seed','free-conduct']){const label=card.querySelector('#'+id)?.closest('label');if(label)advanced.append(label);}
 options.append(advanced);
 const eraPreview=el('div',{class:'era-preview',hidden:true}),eraIcon=el('img',{alt:'',width:72,height:72}),eraText=el('span');eraPreview.append(eraIcon,eraText);preview.append(eraPreview);
 let timer;function update(){clearTimeout(timer);timer=setTimeout(()=>{
  if(!card.isConnected||card.closest('[hidden]'))return;
  try{
   const value=id=>card.querySelector('#'+id)?.value;const scenario=value('free-scenario')==='free_procedural'?value('free-cities'):value('free-scenario');
   const proc=value('free-scenario')==='free_procedural',sd=value('seed').trim()===''?(a.previewSeed||1):Number((value('seed')||'').replace(/\D/g,''))||1;a.previewSeed=sd;
   // Rodada 55: o mapa escolhido no ambiente de mapas (ui/maps.js); o sorteio não mostra o mapa, e o mapa criado tem o desenho fixo.
   const mo=proc&&a.freeMapOptions?a.freeMapOptions(scenario):null;roll.hidden=!!(mo&&(mo.random||Number.isFinite(mo.mapSeed)));
   if(mo&&mo.random){drawRandomPreview(canvas,a);identity.textContent=(card.querySelector('#free-civ')?.textContent||'')+' · '+(card.querySelector('#free-side option:checked')?.textContent||'');caption.textContent=tr(a,'Mapa sorteado na largada','Map drawn at the start')+' · '+tr(a,'semente ','seed ')+sd;return;}
   const opts={seed:sd,...(proc?(mo||{map:value('map-variant'),size:Number(value('map-size')),relief:value('free-relief')}):{})};
   const g=createGame(a.data,scenario,opts),m=new Minimap(canvas);m.w=720;m.h=440;m.layout(g.s.map);m.rebuild(g,1,true,true);
   const x=canvas.getContext('2d');x.clearRect(0,0,720,440);x.fillStyle='#172621';x.fillRect(0,0,720,440);x.save();x.translate(m.ox,m.oy);x.transform(m.k,m.k/2,-m.k,m.k/2,0,0);x.imageSmoothingEnabled=true;x.filter='blur(.7px)';x.drawImage(m.buf,0,0);x.filter='none';x.restore();previewRelief(x,g.s.map,(xx,yy)=>m.toMini(xx,yy));
   const summary=actions.querySelector('span');if(summary)summary.textContent=(card.querySelector('#free-side option:checked')?.textContent||'')+' · '+g.s.map.w+' × '+g.s.map.h+' · '+(card.querySelector('#difficulty option:checked')?.textContent||'');
   const side=Number(value('free-side'))||1;
   for(const e of g.s.entities.values())if(e.kind==='building'&&e.type==='center'){const p=m.toMini(e.x+1.5,e.y+1.5);x.beginPath();x.arc(p.x,p.y,e.owner===side?11:7,0,Math.PI*2);x.fillStyle=e.owner===side?'#f2d28b':'#526d75';x.fill();x.strokeStyle='#17201f';x.lineWidth=3;x.stroke();x.fillStyle='#141e20';x.textAlign='center';x.font='bold 12px sans-serif';x.fillText(String(e.owner),p.x,p.y+4);}
   identity.textContent=(card.querySelector('#free-civ')?.textContent||'')+' · '+(card.querySelector('#free-side option:checked')?.textContent||'');
   const modern=Number(value('free-era'))>=10;eraPreview.hidden=!modern;
   if(modern){eraText.textContent=tr(a,'Era 10 · Átomo e Mísseis — aviação, blindados e energia','Era 10 · Atom and Missiles — aviation, armor and energy');import('../render/coldwar-art.js').then(async m=>{await m.loadColdwarArt(['battleTank','battleTank-parts','tread-painted']);if(card.isConnected)eraIcon.src=m.paintedColdwarThumbnail('battleTank')||'';});}   // rodada 53: só as três folhas do ícone, não as 33 da era 10
   caption.textContent=tr(a,'Prévia do terreno inicial','Initial terrain preview')+' · '+g.s.map.w+' × '+g.s.map.h+' · '+tr(a,'semente ','seed ')+sd;
  }catch(e){caption.textContent=tr(a,'Prévia indisponível para esta combinação.','Preview unavailable for these settings.');}
 },180);}
 card.addEventListener('change',update);seed.addEventListener('input',update);card.addEventListener('preview',update);
 new MutationObserver(()=>{identity.textContent=(card.querySelector('#free-civ')?.textContent||'')+' · '+(card.querySelector('#free-side option:checked')?.textContent||'');}).observe(card.querySelector('#free-civ'),{childList:true,subtree:true,characterData:true});
}
export function decorateCampaign(menu,a,campId){
 const box=menu.querySelector('.menu-box');box.classList.add('painted-campaign');const index=Math.max(0,ids.indexOf(campId)),hero=cover(index,'campaign-hero');const heading=box.querySelector('h1');heading.before(hero);hero.removeAttribute('aria-hidden');hero.append(heading);
 const missions=[...box.querySelectorAll('.mission')],done=missions.filter(m=>!m.classList.contains('locked')&&!m.classList.contains('available')).length;
 const route=el('nav',{class:'campaign-route','aria-label':tr(a,'Percurso da campanha','Campaign path')});
 missions.forEach((m,i)=>{m.id='mission-step-'+i;m.prepend(el('span',{class:'mission-number','aria-hidden':'true',text:m.classList.contains('locked')?'◇':m.classList.contains('available')?String(i+1):m.classList.contains('lost')?'↻':'✓'}));const b=el('button',{class:'route-step '+(m.classList.contains('locked')?'locked':''),type:'button','aria-label':m.querySelector('b').textContent,onclick:()=>{m.scrollIntoView({block:'center',behavior:'smooth'});m.querySelector('button')?.focus();}},String(i+1));route.append(b);});
 const progress=el('div',{class:'campaign-meter'},el('span',{text:done+' / '+missions.length+' '+tr(a,'missões concluídas','missions completed')}),el('progress',{max:missions.length,value:done,'aria-label':tr(a,'Progresso da campanha','Campaign progress')}));
 box.querySelector('.missions').before(progress,route);
 const context=el('details',{class:'campaign-context'},el('summary',{text:tr(a,'História e detalhes da campanha','Campaign history and details')}));
 for(const n of [...box.children])if(n.matches('p.subtitle,p.small'))context.append(n);
 box.querySelector('.missions').after(context);
 const nextAction=box.querySelector('#btn-camp-continue');if(nextAction){nextAction.classList.add('campaign-next');hero.after(nextAction);}
 const transition=box.querySelector('#chapter-transition');if(transition){const d=el('details',{},el('summary',{text:tr(a,'Entre capítulos: o que mudou','Between chapters: what changed')}));transition.before(d);d.append(transition);}
}
export function decorateBriefing(menu,a,scn){
 const box=menu.querySelector('.menu-box');box.classList.add('painted-briefing');const index=Math.max(0,ids.indexOf(scn.campaign?.[0]||({2:'akkad',3:'mali',4:scn.region==='japan'?'teppo':'indico',5:'vapor',6:'frente',7:'espaco',8:'chips'})[scn.chapter]||'first_cities'));
 const original=[...box.children],actions=box.querySelector('#btn-begin').parentElement,lead=box.querySelector('.lead'),title=box.querySelector('h1'),subtitle=box.querySelector('.subtitle'),badge=box.querySelector('.mode-badge');
 const win=original.find(n=>n.tagName==='SECTION'&&n.querySelector('h3')?.textContent===a.i18n.t('menu.howToWin'));
 const faction=box.querySelector('.faction h3'),summary=el('div',{class:'briefing-summary'},badge,title,subtitle,lead,faction?el('p',{class:'faction-summary',text:faction.textContent}):null,win);
 const details=el('details',{class:'briefing-details'},el('summary',{text:tr(a,'Contexto histórico, governantes e regras','Historical context, rulers and rules')}));
 for(const n of original)if(n.parentNode===box&&n!==actions)details.append(n);
 actions.classList.add('setup-actions');const hero=cover(index,'briefing-hero');hero.removeAttribute('aria-hidden');hero.append(title);if(win){win.classList.add('victory-options');[...win.querySelectorAll('li')].forEach((li,i)=>li.prepend(icon(['conquest','prosperity','treaty'][i]||'scroll')));}
 box.replaceChildren(hero,summary,details,actions);actions.querySelector('#btn-begin').focus();
}

