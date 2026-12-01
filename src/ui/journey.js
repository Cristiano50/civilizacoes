import {el} from './dom.js';
const say=(a,pt,en)=>a.i18n.primary==='en'?en:pt;

export function entrance(box,a,select){
 const title=el('h1',{},el('span',{text:'Legado'}),el('strong',{text:'dos Séculos'}));
 const nav=el('nav',{'aria-label':say(a,'Começar a jogar','Start playing')});
 const resume=box.querySelector('#btn-continue');
 if(resume)nav.append(el('button',{class:'btn primary',id:'journey-continue',onclick:()=>resume.click(),text:say(a,'Continuar partida','Continue game')}));
 for(const [i,pt,en]of [[0,'Campanhas','Campaigns'],[1,'Partida livre','Skirmish'],[2,'Multijogador','Multiplayer'],[3,'Aprender a jogar','Learn to play']])nav.append(el('button',{class:'btn'+(!resume&&i===0?' primary':''),id:'journey-mode-'+i,onclick:()=>{select(i);box.querySelector('#tab-'+['campaigns','free','multi','tutorial'][i])?.focus();},text:say(a,pt,en)}));
 const extra=el('div',{class:'journey-secondary'});
 for(const key of ['ui.settings','menu.load']){const original=[...box.querySelectorAll('button')].find(b=>b.textContent===a.i18n.t(key));if(original)extra.append(el('button',{class:'btn link',onclick:()=>original.click(),text:original.textContent}));}
 const home=el('section',{class:'journey-entrance',id:'journey-entrance',hidden:true},el('div',{class:'journey-copy'},el('img',{class:'journey-emblem',src:'art/ui/legado-emblem.webp',width:64,height:64,alt:''}),el('p',{class:'journey-kicker',text:say(a,'ESTRATÉGIA ATRAVÉS DAS ERAS','STRATEGY THROUGH THE AGES')}),title,el('p',{class:'journey-lead',text:say(a,'Construa. Explore. Deixe seu legado.','Build. Explore. Leave your legacy.')}),nav,extra));
 box.prepend(home);
 const show=()=>{home.hidden=false;box.classList.add('journey-home');a.lobbyTab=-1;box.closest('#menu').scrollTop=0;home.querySelector('button')?.focus();};
 const back=el('button',{class:'btn link journey-return',id:'journey-return',onclick:show,text:say(a,'← Início','← Home')});box.insertBefore(back,home.nextSibling);
 return {home,show};
}

export function loadingPresentation(a,g){
 const scn=a.data.scenarios[g.s.scenarioId],english=a.i18n.primary==='en';
 const overlay=el('div',{class:'art-loading journey-loading'});
 const title=a.i18n.t(scn.titleKey),card=el('div',{class:'journey-loading-card'},el('img',{class:'journey-emblem',src:'art/ui/legado-emblem.webp',width:48,height:48,alt:''}),el('span',{class:'journey-kicker',text:english?'YOUR NEXT CHAPTER':'SEU PRÓXIMO CAPÍTULO'}),el('h2',{text:title}),el('strong',{text:english?'Preparing your world…':'Preparando seu mundo…'}),el('p',{role:'status','aria-live':'polite',text:english?'Preparing terrain…':'Preparando terreno…'}),el('div',{class:'journey-progress','aria-hidden':'true'}),el('small',{class:'journey-downloads',text:english?'Preparing artwork…':'Preparando as artes…'}),el('div',{class:'journey-tip',text:english?'High ground offers better sight. Look for ramps and alternative routes.':'Terreno alto amplia sua visão. Observe rampas e caminhos alternativos.'}));
 const scene=el('div',{class:'journey-loading-scene','aria-hidden':'true'});const chapter=scn.chapter||1;
 if(chapter===1){scene.style.backgroundImage='url(art/ui/lagash-loading.webp)';scene.classList.add('single-cover','wide-cover');}
 else if(chapter>=6){scene.style.backgroundImage='url('+({6:'art/ui/western-front-cover.png',7:'art/painted/space-campaign-cover.png',8:'art/ui/chips-cover.webp'}[chapter]||'art/ui/journey-panorama.webp')+')';scene.classList.add('single-cover');}
 else{overlay.classList.add('framed-loading');const index=chapter===4?(scn.region==='japan'?4:3):chapter===5?5:chapter-1;scene.style.backgroundPosition=(index%3*50)+'% '+(Math.floor(index/3)*100)+'%';}
 overlay.append(scene,card);return overlay;
}

export function welcomeToMap(a,g){
 document.querySelector('.journey-arrival')?.remove();
 if(a.net||g.s.tick>0||a.g!==g)return;
 const node=el('aside',{class:'journey-arrival','aria-label':say(a,'Início da partida','Game start')},el('span',{text:say(a,'Primeiro passo: selecione um aldeão. Depois escolha um recurso para coletar.','First step: select a worker. Then choose a resource to gather.')}),el('button',{class:'btn link','aria-label':say(a,'Fechar dica','Dismiss tip'),text:'×',onclick:()=>node.remove()}));
 document.body.append(node);setTimeout(()=>node.remove(),7000);
}

// Preview-only shading: no game simulation or per-frame terrain rendering.
export function previewRelief(ctx,map,toScreen){
 ctx.save();
 // Deterministic contour and pigment accents, strictly inside the same map.
 if(map.terrain)for(let y=1;y<map.h-1;y++)for(let x=1;x<map.w-1;x++){
  const i=y*map.w+x,t=map.terrain[i],p=toScreen(x+.5,y+.5);
  if(t===1||t===2){if(map.terrain[i-1]!==t||map.terrain[i-map.w]!==t){ctx.fillStyle='rgba(223,215,170,.60)';ctx.fillRect(p.x-1,p.y-1,2,1);}continue;}
  const e=toScreen(x+1.5,y+.5),w=Math.abs(e.x-p.x),h=Math.abs(e.y-p.y),wash=Math.sin(x*.19+Math.cos(y*.14))*.5+Math.cos(y*.21-x*.08)*.5;
  ctx.beginPath();ctx.moveTo(p.x,p.y-h);ctx.lineTo(p.x+w,p.y);ctx.lineTo(p.x,p.y+h);ctx.lineTo(p.x-w,p.y);ctx.closePath();ctx.fillStyle=wash>0?'rgba(239,218,160,'+(wash*.12)+')':'rgba(54,70,42,'+(-wash*.14)+')';ctx.fill();
  const n=((x*73856093)^(y*19349663))>>>0;if(n%5===0){ctx.fillStyle=n%2?'rgba(240,219,161,.16)':'rgba(38,56,36,.15)';ctx.fillRect(p.x,p.y,2,1);}
 }
 for(let y=1;y<map.h-1;y++)for(let x=1;x<map.w-1;x++){
  const i=y*map.w+x;if(!map.hill?.[i])continue;
  const p=toScreen(x+.5,y+.5),e=toScreen(x+1.5,y+.5),d=toScreen(x+.5,y+1.5),w=Math.abs(e.x-p.x),h=Math.abs(d.y-p.y);
  ctx.beginPath();ctx.moveTo(p.x,p.y-h);ctx.lineTo(p.x+w,p.y);ctx.lineTo(p.x,p.y+h);ctx.lineTo(p.x-w,p.y);ctx.closePath();
  const light=(map.hill[i-map.w]?0:1)+(map.hill[i-1]?0:1),shadow=(map.hill[i+map.w]?0:1)+(map.hill[i+1]?0:1);ctx.fillStyle=shadow?'rgba(62,53,35,.32)':light?'rgba(255,233,176,.27)':'rgba(188,161,100,.10)';ctx.fill();
  if(!map.hill[i-map.w]||!map.hill[i-1]){ctx.fillStyle='rgba(255,229,173,.45)';ctx.fillRect(p.x-1,p.y-1,2,1);}
  if(!map.hill[i+map.w]||!map.hill[i+1]){ctx.fillStyle='rgba(27,35,28,.48)';ctx.fillRect(p.x,p.y,2,1);}
 }
 ctx.strokeStyle='#fae4ac';ctx.lineWidth=1.5;
 for(const r of map.passes||[]){if(r.kind!=='ramp')continue;const p=toScreen(r.x,r.y);ctx.beginPath();ctx.moveTo(p.x-2,p.y+2);ctx.lineTo(p.x,p.y-2);ctx.lineTo(p.x+2,p.y+2);ctx.stroke();}
 // One ford marker per connected crossing, never an invented bridge.
 if(map.terrain){const seen=new Set();for(let i=0;i<map.terrain.length;i++){
  if(map.terrain[i]!==2||seen.has(i))continue;const cells=[i];seen.add(i);
  for(let j=0;j<cells.length;j++){const k=cells[j],x=k%map.w,y=Math.floor(k/map.w);for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){const xx=x+dx,yy=y+dy,n=yy*map.w+xx;if(xx>=0&&yy>=0&&xx<map.w&&yy<map.h&&map.terrain[n]===2&&!seen.has(n)){seen.add(n);cells.push(n);}}}
  const k=cells[Math.floor(cells.length/2)],p=toScreen(k%map.w+.5,Math.floor(k/map.w)+.5);ctx.strokeStyle='#e5d4a4';ctx.lineWidth=1.3;ctx.beginPath();ctx.moveTo(p.x-3,p.y-2);ctx.lineTo(p.x+3,p.y-2);ctx.moveTo(p.x-3,p.y+2);ctx.lineTo(p.x+3,p.y+2);ctx.stroke();
 }}
 ctx.restore();
}

export function dismissLoading(node){
 if(matchMedia('(prefers-reduced-motion: reduce)').matches){node.remove();return;}
 node.classList.add('journey-leaving');setTimeout(()=>node.remove(),180);
}
