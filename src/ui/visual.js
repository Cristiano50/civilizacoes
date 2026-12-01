import {unitPortrait} from '../render/unit-portrait.js';
import {legacyArtRevision} from '../render/legacy-art.js';
import {modernSettlementEnabled,ownerArchitecture,spaceSettlementEnabled,chipSettlementEnabled} from '../core/appearance.js';
import {coldwarArtRevision,paintedColdwarThumbnail,settlementThumbnail} from '../render/coldwar-art.js';
import {aviationRevision} from '../render/aviation-art.js';
import {commandIcon} from './command-icons.js';
import {buildLobby} from './lobby.js';
import {modernRevision} from '../render/modern-art.js';
import {paintedThumbnail,paintedRevision,paintedUnitReady} from '../render/painted-art.js';
import {regionalUnitReady,regionalRevision,regionalReady} from '../render/regional-units.js';
import {expansionThumbnail,portraitURL} from '../render/expansion-art.js';
import {unitThumbnail} from '../render/villager.js';
import {engineThumbnail,embassyThumbnail,paintBoat} from '../render/sprites.js';
import {sahelThumbnail,bancoThumbnail} from '../render/sahel.js';
import {shipThumbnail,coastThumbnail} from '../render/coast.js';
import {nihonThumbnail} from '../render/nihon.js';
import {industrialThumbnail,paintLocomotive} from '../render/industrial.js';
import {paintPerson} from '../render/figures.js';
import {paintCannon} from '../render/cannon.js';
import {paintArmoredCar,paintTruck} from '../render/motor.js';
import {warThumbnail} from '../render/greatwar.js';
import {aviationThumbnail} from '../render/aviation.js';
import {coldwarThumbnail} from '../render/coldwar.js';
import {chipsThumbnail} from '../render/chips.js';
import {el} from './dom.js';
export const portraitRevision=()=>[paintedRevision(),regionalRevision(),modernRevision()].join(':');
let artStyle=null,artContext=null;
export function setArtContext(g,owner){artContext={g,owner};}
export function setArtStyle(style){artStyle=style||null;}
export const label=(app,pt,en)=>app.i18n.primary==='en'?en:pt;
const ART_AS={akkad:'lagash',uruk:'umma',kish:'umma',gutium:'umma',cities:'umma',mali:'lagash',sosso:'umma',gao:'umma',tuareg:'umma',towns:'umma',malacca:'lagash',siam:'umma',calicut:'lagash',portugal:'lagash',gujarat:'umma',ports:'umma',tanegashima:'lagash',nejime:'umma',oda:'lagash',miyoshi:'umma',tokugawa:'lagash',takeda:'umma',jpTowns:'umma'};   // o capítulo 2 usa as folhas de Lagash e Umma com a tinta da facção (def.dye)
// Arcabuzeiro (campanha do Japão): a figura desenhada por código (render/figures.js), uma vez por facção.
const gunnerThumbs=new Map();
function gunnerThumbnail(faction,def){
  const key=faction+':'+(def?.color||'-')+':'+(def?.dye?.h??'-');
  if(!gunnerThumbs.has(key)){
    const c=document.createElement('canvas');c.width=c.height=288;const x=c.getContext('2d');x.scale(3,3);
    x.translate(46,88);x.scale(1.75,1.75);
    paintPerson(x,'arquebusier',{faction,dye:def?.dye,color:def?.color||'#8a7a55',shape:def?.marker||'square',dir:1,anim:'idle',frame:0,compact:true});
    gunnerThumbs.set(key,c.toDataURL());
  }
  return gunnerThumbs.get(key);
}
// Capítulo 5: o operário de 1830 desenhado por código (render/figures.js), uma vez por cor de dono.
const victorianThumbs=new Map();
function victorianThumbnail(def){
  const key=paintedRevision()+':'+(def?.color||'-')+':'+(def?.marker||'-');
  if(!victorianThumbs.has(key)){
    const c=document.createElement('canvas');c.width=c.height=288;const x=c.getContext('2d');x.scale(3,3);
    x.translate(46,88);x.scale(1.75,1.75);
    paintPerson(x,'worker',{faction:'victorian',dye:def?.dye,color:def?.color||'#8a7a55',shape:def?.marker||'square',dir:1,anim:'idle',frame:0,compact:true});
    victorianThumbs.set(key,c.toDataURL());
  }
  return victorianThumbs.get(key);
}
export function artwork(type,faction='lagash',def=null,closePortrait=false) {
  if(closePortrait){const url=unitPortrait(type,{arch:artStyle,faction:artStyle==='industrial'?'victorian':artStyle==='nihon'?'nihon':faction,color:def?.color||'#406e91',dye:def?.dye,shape:def?.marker||'square'},[paintedRevision(),regionalRevision(),modernRevision(),aviationRevision(),coldwarArtRevision(),legacyArtRevision()].join(':'));if(url)return el('img',{class:'art-thumb unit-portrait',alt:'',src:url});}
  const owner=artContext&&(artContext.g.s.players[artContext.owner]?.faction===faction?artContext.owner:Object.entries(artContext.g.s.players).find(([id,p])=>p?.faction===faction)?.[0]);
  const pid=owner??artContext?.owner;
  const chips=!!artContext&&chipSettlementEnabled(artContext.g);   // capítulo 8 (rodada 51): o campus com o vidro do dono e o arrozal
  if(artContext&&modernSettlementEnabled(artContext.g,pid)){const url=settlementThumbnail(type,def?.architecture||ownerArchitecture(artContext.g,pid),def?.color,def?.marker,def?.dye,spaceSettlementEnabled(artContext.g)||chips,chips);if(url)return el('img',{class:'art-thumb',alt:'',src:url});}
  if(chips&&type==='farm'){const url=paintedThumbnail('farm','nihon');if(url)return el('img',{class:'art-thumb',alt:'',src:url});}
  const cold=paintedColdwarThumbnail(type,def?.color,def?.marker,def?.dye);if(cold)return el('img',{class:'art-thumb',alt:'',src:cold});
  if(type==='boat'&&!['industrial','coast','feitoria','nihon','banco'].includes(artStyle)&&regionalReady('reed-boat')){
    const key='reed:'+regionalRevision()+':'+(def?.color||'');
    if(!victorianThumbs.has(key)){const c=document.createElement('canvas');c.width=c.height=288;const x=c.getContext('2d');x.scale(3,3);x.translate(48,76);paintBoat(x,{dir:1,frame:0,color:def?.color,cargo:'food'});victorianThumbs.set(key,c.toDataURL());}
    return el('img',{class:'art-thumb',alt:'',src:victorianThumbs.get(key)});
  }
  const paintedUnitOptions={faction:artStyle==='industrial'?'victorian':artStyle==='nihon'?'nihon':faction,arch:artStyle,anim:'idle',dir:1,frame:0,dye:def?.dye,color:def?.color||'#406e91',shape:def?.marker||'square',compact:true};
  if(regionalUnitReady(type,paintedUnitOptions)||paintedUnitReady(type,paintedUnitOptions)){
    const key='painted:'+type+':'+paintedRevision()+':'+regionalRevision()+':'+paintedUnitOptions.faction+':'+artStyle+':'+paintedUnitOptions.color;
    if(!victorianThumbs.has(key)){const c=document.createElement('canvas');c.width=c.height=288;const x=c.getContext('2d');x.scale(3,3);x.translate(48,86);const k=type==='horseman'?1:1.7;x.scale(k,k);paintPerson(x,type,paintedUnitOptions);victorianThumbs.set(key,c.toDataURL());}
    return el('img',{class:'art-thumb',alt:'',src:victorianThumbs.get(key)});
  }
  const painted=paintedThumbnail(type,artStyle,type==='city'?4:type==='fishery'?1:type==='center'||type==='barracks'||type==='mill'?3:2);
  if(painted)return el('img',{class:'art-thumb',alt:'',src:painted});
  const victorian=def?.artAs==='victorian'||artStyle==='industrial';
  faction=ART_AS[faction]||def?.artAs||faction;   // as cidades do capítulo 1 que usam a folha de Lagash ou de Umma (artAs, data/factions.json)
  if(type==='arquebusier')return el('img',{class:'art-thumb',alt:'',src:gunnerThumbnail(faction,def)});
  if(['tank','gasMortar','fighter','airship','bomber','airfield','trench','wire'].includes(type)){const url=warThumbnail(type,def?.color,def?.marker);if(url)return el('img',{class:'art-thumb',alt:'',src:url});}   // Era 8: miniaturas pintadas, com alternativa procedural durante o carregamento.
  if(['monoplane','heavyBomber','transportPlane','carrier','mediumTank','aaGun','rocketLauncher','radar'].includes(type)){const url=aviationThumbnail(type,def?.color,def?.marker);if(url)return el('img',{class:'art-thumb',alt:'',src:url});}   // era 9 (rodada 43): desenhadas por código (render/aviation.js)
  {const url=chipsThumbnail(type,def?.color,def?.marker);if(url)return el('img',{class:'art-thumb',alt:'',src:url});}   // capítulo 8 (rodada 50): a fábrica, o reservatório e a lâmina do lote (render/chips.js)
  if(['jetFighter','attackHelicopter','transportHelicopter','battleTank','samBattery','missileLauncher','frigate','submarine','launchSite','nuclearPlant','uraniumMine','satellite'].includes(type)){const url=coldwarThumbnail(type,def?.color,def?.marker);if(url)return el('img',{class:'art-thumb',alt:'',src:url});}   // era 10 (rodada 44): desenhadas por código (render/coldwar.js)
  if(type==='rifleman'||type==='cannon'||type==='machineGun'||type==='armoredCar'||type==='truck'||type==='gasMortar'||type==='bazooka'||type==='atgm'){   // era 6 (rodada 38): o fuzileiro e o canhão; era 7 (rodada 40): a metralhadora, o carro blindado e o caminhão; era 9 (rodada 43): a bazuca; era 10 (rodada 44): o míssil anticarro; desenhados por código
    const key='steam:'+coldwarArtRevision()+':'+aviationRevision()+':'+modernRevision()+':'+type+':'+(def?.color||'');
    const car=type==='cannon'||type==='armoredCar'||type==='truck';
    if(!victorianThumbs.has(key)){const c=document.createElement('canvas');c.width=c.height=288;const x=c.getContext('2d');x.scale(3,3);x.translate(48,car?64:86);const k=car?(type==='cannon'?.82:.78):1.7;x.scale(k,k);const o={anim:'idle',dir:1,frame:0,color:def?.color||'#406e91',shape:def?.marker||'square',compact:true,noMarker:true};if(type==='cannon')paintCannon(x,o);else if(type==='armoredCar')paintArmoredCar(x,o);else if(type==='truck')paintTruck(x,o);else paintPerson(x,type,o);victorianThumbs.set(key,c.toDataURL());}
    return el('img',{class:'art-thumb',alt:'',src:victorianThumbs.get(key)});
  }
  if(artStyle==='nihon'&&nihonThumbnail(type))return el('img',{class:'art-thumb',alt:'',src:nihonThumbnail(type)});
  // Capítulo 5 (render/industrial.js): construções de tijolo, a locomotiva, a barcaça e a carroça.
  if(victorian&&type==='worker')return el('img',{class:'art-thumb',alt:'',src:victorianThumbnail(def)});
  // A estação e o trilho da era 6 (rodada 38) também são os da Inglaterra.
  if(artStyle==='industrial'||type==='locomotive'||type==='station'||type==='rail'||type==='unrail'){const url=industrialThumbnail(type==='boat'?'barge':type==='caravan'?'cart':type,def?.color);if(url)return el('img',{class:'art-thumb',alt:'',src:url});}
  if(['prau','dhow','nau','junk'].includes(type)||((type==='seaMerchant'||type==='boat')&&(artStyle==='coast'||artStyle==='feitoria')))return el('img',{class:'art-thumb',alt:'',src:shipThumbnail(type==='seaMerchant'||type==='boat'?'dhow':type,def?.color)});
  if((artStyle==='coast'||artStyle==='feitoria')&&coastThumbnail(type,artStyle))return el('img',{class:'art-thumb',alt:'',src:coastThumbnail(type,artStyle)});
  if(type==='city'&&artStyle!=='banco')type='monument';
  if(type==='ladder'||type==='siegeTower')return el('img',{class:'art-thumb',alt:'',src:engineThumbnail(type)});
  if(type==='embassy')return el('img',{class:'art-thumb',alt:'',src:embassyThumbnail(def?.color,artStyle)});   // rodada 36: a casa dos emissários, na cor do dono
  // Capítulo 3: construções de banco e figuras desenhadas por código (render/sahel.js).
  if(['horseman','merchant','pirogue'].includes(type)||type==='slinger'&&artStyle==='banco')return el('img',{class:'art-thumb',alt:'',src:sahelThumbnail(type,def?.color)});
  if((artStyle==='banco'||type==='mosque')&&bancoThumbnail(type))return el('img',{class:'art-thumb',alt:'',src:bancoThumbnail(type)});
  const thumbnail=expansionThumbnail(type);
  if(thumbnail)return el('img',{class:'art-thumb',alt:'',src:thumbnail});
  type=({clay:'barranco',canal:'canal-2'})[type]||type;
  if(['worker','spearman','wagon','archer','slinger'].includes(type)) {
    const span=el('span',{class:'art-thumb unit-thumb','aria-hidden':'true'});
    const dyed=unitThumbnail(type,faction,def?.dye);
    span.style.backgroundImage=`url("${dyed||new URL('../../art/'+(type==='archer'?'arqueiro/marcha':'direcoes/'+faction+'-'+(type==='slinger'?'worker':type))+'.png',import.meta.url)}")`;
    if(dyed){span.style.backgroundSize='contain';span.style.backgroundPosition='center';}
    return span;
  }
  const image=el('img',{class:'art-thumb',alt:'',src:new URL('../../art/cenario/'+type+'.png',import.meta.url).href});
  image.onerror=()=>image.hidden=true;return image;
}
export function commandArtwork(btn,command,app){
  const [kind,type]=command.id.split(':');
  if(command.id==='raze')btn.classList.add('danger-command');
  if(kind==='build'&&type)btn.prepend(artwork(type));
  else if(kind==='train')btn.prepend(artwork(type,app.g.s.players[app.pid].faction,app.g.data.factions[app.g.s.players[app.pid].faction]));
  else if(command.id==='build')btn.prepend(artwork('house'));
  else btn.prepend(commandIcon(command.id));
  if(!command.ok && command.reasons?.length)btn.title=command.reasons.map(r=>app.i18n.t(r.key,r.params)).join('\n');
}
export function compactObjectives(node,app){
  const objs=[...node.querySelectorAll('.obj')],note=node.lastElementChild;
  const heading=node.querySelector('h3');
  if(heading){
    const toggle=el('button',{class:'objective-toggle',type:'button','aria-label':label(app,'Expandir ou recolher objetivos','Expand or collapse objectives'),'aria-expanded':String(!node.classList.contains('collapsed')),onclick:()=>app.hud.toggleObjectives()},'⌃');heading.append(toggle);
  }
  const details=el('details',{class:'objective-details'},el('summary',{text:label(app,'Outros objetivos e regras','More objectives and rules')}));
  details.open=!!app.objectivesExpanded;
  details.ontoggle=()=>app.objectivesExpanded=details.open;
  const primary=objs.find(o=>!o.classList.contains('done')&&!o.classList.contains('failed'))||objs[0];
  objs.filter(o=>o!==primary).forEach(o=>details.append(o));
  if(note?.matches('p.small'))details.append(note);
  // Context remains available without displacing the main task.
  for(const child of [...node.children])if(child.matches('p,.mode-badge')&&child!==primary)details.append(child);
  if(details.children.length>1)node.append(details);
}
export function menuVisual(menu,app){buildLobby(menu,app);}
export function panelVisual(box,app,key){
 const body=box.querySelector('.modal-body');box.dataset.panel=key;
 if(key==='ui.settings'){
   const sections=[...body.querySelectorAll(':scope > fieldset')];const tabs=el('div',{class:'settings-tabs',role:'tablist','aria-label':app.i18n.t('ui.settings')});
   sections.forEach((s,i)=>{const id='settings-page-'+i;s.id=id;s.setAttribute('role','tabpanel');const b=el('button',{id:id+'-tab',class:'btn',role:'tab','aria-controls':id,text:s.querySelector('legend').textContent});s.setAttribute('aria-labelledby',b.id);b.onclick=()=>{app.settingsTab=i;sections.forEach((p,j)=>{p.hidden=j!==i;tabs.children[j].setAttribute('aria-selected',String(j===i));tabs.children[j].tabIndex=j===i?0:-1;});};b.onkeydown=e=>{if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){e.preventDefault();const j=e.key==='Home'?0:e.key==='End'?sections.length-1:(i+(e.key==='ArrowRight'?1:sections.length-1))%sections.length;tabs.children[j].click();tabs.children[j].focus();}};tabs.append(b);});
   body.prepend(tabs);tabs.children[Math.min(app.settingsTab||0,sections.length-1)]?.click();
   sections[1]?.append(el('p',{class:'text-preview',text:label(app,'Prévia: selecione uma unidade e escolha uma ação.','Preview: select a unit and choose an action.')}));
 }
 if(key==='ui.history'){
   const list=body.querySelector('.hist-list');if(list){const search=el('input',{type:'search',class:'history-search',placeholder:label(app,'Buscar no acervo…','Search the collection…'),'aria-label':label(app,'Buscar história','Search history')});const count=el('p',{class:'small',role:'status'});search.oninput=()=>{let n=0;const q=search.value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();for(const item of list.children){item.hidden=!item.textContent.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().includes(q);if(!item.hidden)n++;}count.textContent=label(app,n+' resultados',n+' results');};const wrap=body.querySelector('.hist-wrap');wrap.before(search,count);
     const filter=el('select',{'aria-label':label(app,'Filtrar por verificação','Filter by verification')},el('option',{value:'',text:label(app,'Todas as fichas','All entries')}),...['verified','partial','pending'].map(v=>el('option',{value:v,text:app.i18n.t('stat.'+v)})));
     search.before(filter);const searchOnly=search.oninput;search.oninput=()=>{searchOnly();let n=0;for(const item of list.children){if(filter.value&&app.data.history.entries[item.dataset.id]?.status!==filter.value)item.hidden=true;if(!item.hidden)n++;}count.textContent=label(app,n+' resultados',n+' results');};filter.onchange=search.oninput;
     const notes=[...body.children].filter(n=>n.matches('.hist-head'));if(notes.length){const details=el('details',{},el('summary',{text:label(app,'Sobre as fontes e a interpretação histórica','About sources and historical interpretation')}));notes.forEach(n=>details.append(n));body.append(details);}
   }
 }
 if(key==='ui.saveLoad'){
   const table=body.querySelector('table.saves');if(table){const cards=el('div',{class:'save-grid'});for(const row of table.rows){const parts=[...row.cells];const card=el('section',{class:'save-card'},el('h3',{text:parts[0].textContent}),el('p',{text:parts[1].textContent}));const img=parts[1].querySelector('img');if(img)card.prepend(img);else card.prepend(artwork('center'));const actions=el('div',{class:'row'});while(parts[2]?.firstChild)actions.append(parts[2].firstChild);card.append(actions);cards.append(card);}table.replaceWith(cards);}
 }
 if(key==='ui.decrees'||key==='ui.diplomacy'){
   for(const card of body.querySelectorAll('.dec-card')){
     const p=card.querySelector(':scope > p:not(.small)');if(!p)continue;
     if(card.querySelector('.decree-effects')){const details=el('details',{},el('summary',{text:label(app,'Contexto e descrição','Context and description')}));p.replaceWith(details);details.append(p);continue;}
     const clauses=p.textContent.split(/;\s*/).filter(Boolean);
     const list=el('ul',{class:'effect-list'},...clauses.map(t=>el('li',{text:t})));p.replaceWith(list);
   }
 }
}
export function decreeEffects(def,app){
 const list=el('ul',{class:'decree-effects'});
 const building=k=>k==='all'?label(app,'Todas as construções','All buildings'):app.i18n.t(app.data.buildings[k].nameKey),unit=k=>app.i18n.t(app.data.units[k].nameKey);
 for(const e of def.effects){
   let title='',value='',good=true;
   const pct=n=>(n>0?'+':'')+Math.round(n*100)+'%';
   if(e.type==='gatherMult'){title=e.resource==='all'?label(app,'Toda coleta','All gathering'):e.resource==='farm'?label(app,'Colheita','Harvest'):app.i18n.t('res.'+e.resource);value=pct(e.add);good=e.add>0;}
   if(e.type==='upkeepMult'){title=label(app,'Consumo de alimento','Food upkeep');value=pct(e.mult-1);good=e.mult<1;}
   if(e.type==='unitStat'){const names={buildRate:label(app,'Velocidade de construção','Construction speed'),trainTime:label(app,'Tempo de treino: ','Training time: ')+unit(e.unit),attack:label(app,'Ataque: ','Attack: ')+unit(e.unit),armor:label(app,'Armadura: ','Armour: ')+unit(e.unit)};title=names[e.stat]||e.stat+': '+unit(e.unit);value=e.stat==='buildRate'?pct(e.add):e.stat==='trainTime'?e.add+' s':(e.add>0?'+':'')+e.add;good=e.stat==='trainTime'?e.add<0:e.add>0;}
   if(e.type==='costGrowthMult'){title=label(app,'Sobrecusto: ','Extra cost: ')+building(e.building);value=pct(e.mult-1);good=e.mult<1;}
   if(e.type==='buildingCostMult'){title=label(app,'Custo: ','Cost: ')+building(e.building);value=pct(e.mult-1);good=e.mult<1;}
   if(e.type==='unitCostMult'){title=label(app,'Custo: ','Cost: ')+unit(e.unit);value=pct(e.mult-1);good=e.mult<1;}
   if(e.type==='researchTimeMult'){title=label(app,'Tempo de pesquisa','Research time');value=pct(e.mult-1);good=e.mult<1;}
   if(e.type==='costResMult'){const kinds={building:label(app,'obras','buildings'),unit:label(app,'unidades','units'),tech:label(app,'pesquisas','research'),decree:label(app,'decretos','decrees')};title=label(app,'Custo em ','Cost in ')+app.i18n.t('res.'+e.resource).toLowerCase()+': '+kinds[e.kind];value=pct(e.mult-1);good=e.mult<1;}
   if(e.type==='tradeMult'){title=label(app,'Trocas (Cais e Mercado)','Trades (Quay and Market)');value=pct(e.add);good=e.add>0;}
   if(e.type==='boatSpeedMult'){title=label(app,'Velocidade do barco','Boat speed');value=pct(e.mult-1);good=e.mult>1;}
   if(e.type==='workYieldMult'){const w={pasture:label(app,'Curral de ovelhas','Sheep pen'),fishery:label(app,'Pesqueiro','Fishery'),orchard:label(app,'Palmeiral','Palm grove')};title=w[e.work]||e.work;value=pct(e.add);good=e.add>0;}
   if(e.type==='decreeCostMult'){title=label(app,'Custo dos decretos','Decree cost')+(e.group&&app.data.decrees?': '+app.i18n.t(app.data.decrees.groups[e.group].nameKey):'');value=pct(e.mult-1);good=e.mult<1;}
   if(e.type==='decreeCooldownMult'){title=label(app,'Intervalo entre decretos','Decree interval');value=pct(e.mult-1);good=e.mult<1;}
   if(e.type==='buildTimeMult'){title=label(app,'Tempo de obra: ','Build time: ')+building(e.building);value=pct(e.mult-1);good=e.mult<1;}
   if(e.type==='popCapAdd'){title=label(app,'Limite de população','Population cap');value='+'+e.add;good=e.add>0;}
   if(e.type==='saltMult'){title=label(app,'Salinização','Salinisation');value=pct(e.mult-1);good=e.mult<1;}
   if(e.type==='irrigationReach'){title=label(app,'Alcance da irrigação','Irrigation reach');value='+'+e.add;good=e.add>0;}
   if(title)list.append(el('li',{class:good?'benefit':'penalty'},el('span',{text:title}),el('strong',{text:value})));
 }
 return list;
}
export function historyDetail(detail,id,app){
 const assets={'h.vultures':'stele','h.guedina':'farm','h.irrigation':'canal-3','h.salinization':'farm-salt-high','h.cuneiform':'tablethouse','h.templeHousehold':'monument'};
 if(assets[id])detail.prepend(el('figure',{class:'history-figure'},artwork(assets[id]),el('figcaption',{text:label(app,'Ilustração do jogo','Game illustration')})));
 const sources=detail.querySelector('.sources');if(sources){const heading=sources.previousElementSibling;const details=el('details',{class:'source-details'},el('summary',{text:heading.textContent}));heading.replaceWith(details);details.append(sources);}
}

export function rolePortrait(id,app) {
  return el('img',{class:'post-portrait',src:portraitURL(id),alt:label(app,'Ilustração do ofício','Illustration of the occupation'),loading:'lazy',decoding:'async',width:88,height:88});
}

