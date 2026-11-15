import {el} from './dom.js';
import {tradeOverview,merchantJourney} from '../render/trade-readability.js';
export function merchantLines(a,u){const j=merchantJourney(a.g,u);if(!j)return [];const en=a.i18n.primary==='en',city=id=>a.i18n.t('city.'+id);
 const reasons={loading:en?'Loading / unloading':'Carregando / descarregando',blocked:en?'Stopped by hostile troops':'Retido por tropas hostis',lowRiver:en?'Waiting for the river to rise':'Aguardando o nível do rio subir',monsoon:en?'Waiting for the monsoon to pass':'Aguardando a monção passar',moving:en?'Travelling':'Em viagem'};
 return [(en?'Route: ':'Rota: ')+city(j.origin)+' → '+city(j.destination),(en?'Next stop: ':'Próxima parada: ')+city(j.to),reasons[j.reason]+(j.wait?' · '+j.wait+' s':'')];
}
export function tradePanel(a){const o=tradeOverview(a.g,a.pid,a.revealAll);if(!o)return el('span');const en=a.i18n.primary==='en',say=(pt,eng)=>en?eng:pt;
 const route=el('div',{class:'trade-route'},...o.cities.flatMap((c,i)=>[...(i?[el('span',{'aria-hidden':'true',text:'→'})]:[]),el('span',{class:c.owned?'owned':'missing',text:(c.owned?'✓ ':'○ ')+(c.known?a.i18n.t('city.'+c.id):say('Não explorada','Unexplored'))})]));
 const section=el('section',{class:'trade-overview'},el('h3',{text:a.g.data.scenarios[a.g.s.scenarioId].region==='jp'?say('Rota do salitre','Saltpeter route'):a.g.data.scenarios[a.g.s.scenarioId].chapter===4?say('Rota da pimenta','Pepper route'):say('Rota do sal e do ouro','Salt and gold route')}),route,
 el('p',{class:'small',text:say('Minimapa: verde = cidades sob seu governo; dourado = cidades a conquistar; vermelho = retenção visível.','Minimap: green = cities you rule; gold = cities to acquire; red = visible blockade.')}));
 if(o.enabled)section.append(el('label',{text:o.startsIn?say('Contagem disponível em ','Counting starts in ')+o.startsIn+' s':say('Domínio contínuo: ','Continuous control: ')+Math.min(o.hold,o.required)+' / '+o.required+' s'},el('progress',{value:Math.min(o.hold,o.required),max:o.required,'aria-label':say('Progresso da rota comercial','Trade route progress')})),el('p',{class:'small',text:say('Governe as cidades das duas pontas e mantenha uma ligação entre elas. Perder a ligação reinicia a contagem. Uma retenção de mercador afeta o comércio, mas não quebra sozinha o domínio da rota.','Rule both endpoint cities and keep them connected. Losing the connection resets progress. A merchant blockade affects trade but does not by itself break control of the route.')}));
 return section;
}
