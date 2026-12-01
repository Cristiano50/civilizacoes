// Rodada 55: o ambiente de mapas da partida livre. Os mapas prontos (cada um um tipo, um tamanho, o relevo e ajustes do
// modelo, com o desenho tirado da semente de cada partida), o sorteio de um deles, que a pessoa não escolhe, e os mapas
// criados por ela (os mesmos campos e a semente do desenho, guardados no perfil). Nada aqui inventa terreno: o mapa sai
// dos geradores de sempre (core/map.js, map-ring.js), espelhado ou girado para as cidades começarem iguais; os ajustes só
// mudam números do modelo dentro do que os tipos de mapa já usam.
import { createRng, nextFloat, nextInt, hashString } from './rng.js';

export const MAP_SIZES = [72, 96, 128, 160];
export const MAP_VARIANTS = ['meanders', 'canal', 'marshes', 'wide', 'twoRivers', 'steppe', 'lakes'];
// Relevo: platôs e rampas (core/tactical-relief.js, o padrão da partida livre desde a v75), colinas e passos, ou plano.
export const MAP_RELIEFS = ['tactical', 'hills', 'flat'];

// Ajustes do modelo (tune), cada um em níveis; o nível "normal" deixa o modelo do tipo como está.
export const MAP_TUNE = {
  river: ['narrow', 'normal', 'wide'],              // largura do rio
  bends: ['straight', 'gentle', 'normal'],          // curvas: no máximo as do próprio tipo, para o rio não chegar às cidades
  fords: ['few', 'normal', 'many'],                 // vaus
  marsh: ['none', 'few', 'normal', 'many'],         // pântanos
  woods: ['few', 'normal', 'many'],                 // bosques ao longo do rio (mapas de duas e quatro cidades)
  hills: ['few', 'normal', 'many'],                 // colinas soltas, só com o relevo de colinas e passos
};

const fordsEven = (n) => Array.from({ length: n }, (_, i) => Math.round(((i + 1) / (n + 1)) * 1000) / 1000);

// Aplica os ajustes ao modelo já com o tamanho (scaledTemplate). Sem ajustes devolve o próprio modelo.
export function tuneTemplate(t, tune) {
  if (!tune || !t) return t;
  const out = { ...t };
  if (t.river) {
    const r = { ...t.river };
    if (tune.river === 'narrow') r.halfWidth = Math.min(r.halfWidth, 1.0);
    else if (tune.river === 'wide') r.halfWidth = Math.max(r.halfWidth, 2.2);
    if (tune.bends === 'straight') r.amp = r.amp * 0.3;
    else if (tune.bends === 'gentle') r.amp = r.amp * 0.6;
    // vaus espalhados por igual de uma ponta à outra: o espelho (e o giro) do mapa os mantém iguais para todas as cidades
    const n = (r.fords || []).length;
    if (tune.fords === 'few' && n > 2) r.fords = fordsEven(Math.max(2, n - 1));
    else if (tune.fords === 'many') r.fords = fordsEven(Math.min(6, Math.max(2, n) + 2));
    out.river = r;
  }
  if (tune.marsh && tune.marsh !== 'normal') out.marsh = tune.marsh === 'none' ? 0 : Math.max(1, Math.round((t.marsh || 0) * (tune.marsh === 'few' ? 0.5 : 2)));
  if (tune.woods && tune.woods !== 'normal') out.groves = Math.max(2, Math.round((t.groves || 6) * (tune.woods === 'few' ? 0.5 : 1.7)));
  if (tune.hills && tune.hills !== 'normal' && t.relief) out.relief = { ...t.relief, tells: Math.max(1, Math.round((t.relief.tells || 2) * (tune.hills === 'few' ? 0.5 : 2.5))) };
  return out;
}

// Os mapas prontos. O nome e a descrição vêm aqui mesmo, em português e em inglês.
export const READY_MAPS = [
  { id: 'meanders', variant: 'meanders', size: 96, relief: 'tactical', tune: {}, tags: ['river', 'plateaus'],
    name: ["Meandros de Gu'edena", "Gu'edena Meanders"], text: ['O rio serpenteia entre as duas cidades, com três vaus, a planície disputada no meio e platôs com rampas para disputar o alto. O mapa de sempre da partida livre.', 'The river winds between the two cities, with three fords, the disputed plain in the middle and plateaus with ramps to fight over the high ground. The usual free-play map.'] },
  { id: 'quick', variant: 'meanders', size: 72, relief: 'flat', tune: {}, tags: ['small', 'flat'],
    name: ['Duelo Rápido', 'Quick Duel'], text: ['O mapa pequeno, sem relevo: as cidades ficam perto e a partida é curta.', 'The small map without relief: the cities are close and the match is short.'] },
  { id: 'canal', variant: 'canal', size: 72, relief: 'hills', tune: { bends: 'straight' }, tags: ['small', 'river'],
    name: ['Canal Real', 'Royal Canal'], text: ['Um rio quase reto, como um canal, com dois vaus. Pouco espaço para manobrar.', 'An almost straight river, like a canal, with two fords. Little room to manoeuvre.'] },
  { id: 'marshes', variant: 'marshes', size: 96, relief: 'hills', tune: { marsh: 'many' }, tags: ['marsh', 'river'],
    name: ['Pântanos do Sul', 'Southern Marshes'], text: ['Juncos e lama perto das cidades: o campo fértil é menor e as travessias ficam apertadas.', 'Reeds and mud near the cities: less fertile land and tight crossings.'] },
  { id: 'woods', variant: 'meanders', size: 96, relief: 'hills', tune: { woods: 'many', marsh: 'few' }, tags: ['woods', 'river'],
    name: ['Bosques Fechados', 'Dense Groves'], text: ['Madeira farta ao longo do rio e poucos pântanos: obras grandes cedo, mas a vista é curta entre as árvores.', 'Plenty of wood along the river and few marshes: big works early, but the view is short among the trees.'] },
  { id: 'steppe', variant: 'steppe', size: 96, relief: 'hills', tune: { woods: 'few' }, tags: ['dry', 'clay'],
    name: ['Estepe Seca', 'Dry Steppe'], text: ['A terra seca chega perto do rio: pouca madeira, muito barro, e a água vale ouro.', 'Dry land comes close to the river: little wood, much clay, and water is precious.'] },
  { id: 'lake', variant: 'lakes', size: 96, relief: 'flat', tune: {}, tags: ['lake', 'twoCities'],
    name: ['Ilha do Lago', 'Lake Island'], text: ['Um lago no centro com uma ilha fértil, ligada por passagens rasas na diagonal.', 'A lake in the centre with a fertile island, reached by shallow crossings on the diagonals.'] },
  { id: 'hills', variant: 'meanders', size: 128, relief: 'hills', tune: { hills: 'many', bends: 'gentle' }, tags: ['hills', 'large'],
    name: ['Terra das Colinas', 'Hill Country'], text: ['Mapa grande com muitas colinas para vigiar os vaus e as cristas de pedra com seus passos.', 'A large map with many hills to watch the fords and the stone ridges with their passes.'] },
  { id: 'twoRivers', variant: 'twoRivers', size: 128, relief: 'hills', tune: {}, tags: ['rivers', 'large', 'twoCities'],
    name: ['Entre Dois Rios', 'Between Two Rivers'], text: ['A Mesopotâmia em miniatura: cada cidade tem o seu rio, e a terra do meio fica entre os dois.', 'Mesopotamia in miniature: each city has its own river, and the middle land lies between the two.'] },
  { id: 'wide', variant: 'wide', size: 128, relief: 'hills', tune: {}, tags: ['river', 'large'],
    name: ['Rio Largo', 'Broad River'], text: ['Um rio largo com vaus espaçados: atravessar custa caro e os barcos pesam.', 'A broad river with spaced fords: crossing is costly and boats matter.'] },
  // Rodada 55: no lugar de um mapa de rio largo com poucos vaus, que nas partidas entre IAs passou dos 30 min uma vez em
  // cinco no grande (41,8) e uma em seis no médio (39,7).
  { id: 'plain', variant: 'meanders', size: 128, relief: 'flat', tune: { marsh: 'none', woods: 'few' }, tags: ['flat', 'large'],
    name: ['Planície Aberta', 'Open Plain'], text: ['Mapa grande e plano, sem pântanos e com pouco bosque: a vista vai longe e os exércitos se encontram em campo aberto.', 'A large flat map with no marshes and few groves: you see far, and armies meet in the open.'] },
  { id: 'floodplain', variant: 'wide', size: 160, relief: 'hills', tune: { fords: 'many', marsh: 'many' }, tags: ['river', 'marsh', 'huge'],
    name: ['Grande Várzea', 'Great Floodplain'], text: ['O maior mapa: várzea larga com muitos vaus e pântanos, e terra para muitas aldeias longe de casa.', 'The largest map: a broad floodplain with many fords and marshes, and room for many villages far from home.'] },
];

// Um mapa só existe para as cidades cujo cenário tem o tipo dele (os de dois rios e do lago são só da partida de duas).
export const mapAvailable = (def, scn) => !!(def && scn && scn.mapVariants && scn.mapVariants[def.variant]);

// O tamanho que a partida usa: o do mapa, no mínimo o que o cenário pede para as suas cidades (core/state.js faz o
// mesmo), e no anel nunca menos que o tamanho do próprio cenário.
export function mapSizeFor(def, scn) {
  const min = (scn && scn.map && scn.map.minSize) || 0;
  return Math.max(Number(def && def.size) || 96, min, scn && scn.map && scn.map.ring ? scn.map.size : 0);
}

// As opções de createGame (core/state.js) para um mapa: o tipo, o tamanho, o relevo, os ajustes e, nos mapas criados, a
// semente do desenho (mapSeed; sem ela o desenho sai da semente da partida).
export function mapOptions(def, scn) {
  const o = { map: def.variant, size: mapSizeFor(def, scn), relief: MAP_RELIEFS.includes(def.relief) ? def.relief : 'hills' };
  const tune = cleanTune(def.tune);
  if (Object.keys(tune).length) o.mapTune = tune;
  if (Number.isFinite(def.seed)) o.mapSeed = def.seed >>> 0;
  return o;
}

// O sorteio do mapa que a pessoa não escolhe: um dos mapas prontos que servem às cidades, pela semente da partida (a
// mesma semente sorteia o mesmo mapa, e a revisão da partida pode dizer qual saiu).
export function randomMap(seed, scn, list = READY_MAPS) {
  const ok = list.filter((m) => mapAvailable(m, scn));
  if (!ok.length) return null;
  const rng = createRng(hashString('mapa:' + (seed >>> 0)));
  nextFloat(rng);
  return ok[nextInt(rng, ok.length)];
}

export function cleanTune(tune) {
  const out = {};
  for (const [k, levels] of Object.entries(MAP_TUNE)) if (tune && levels.includes(tune[k]) && tune[k] !== 'normal') out[k] = tune[k];
  return out;
}

// Um mapa criado, como veio do perfil: campos conhecidos, nome curto e semente inteira. Devolve null se não serve.
export function cleanMapDef(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const variant = MAP_VARIANTS.includes(raw.variant) ? raw.variant : null;
  const size = MAP_SIZES.includes(Number(raw.size)) ? Number(raw.size) : null;
  const seed = Number(raw.seed);
  if (!variant || !size || !Number.isFinite(seed)) return null;
  const name = String(raw.name || '').replace(/\s+/g, ' ').trim().slice(0, 40);
  return {
    id: String(raw.id || ''), name: name || 'Mapa', variant, size, relief: MAP_RELIEFS.includes(raw.relief) ? raw.relief : 'hills', seed: Math.abs(Math.floor(seed)) >>> 0,
    tune: cleanTune(raw.tune), created: Number(raw.created) || 0, updated: Number(raw.updated) || 0,
  };
}
