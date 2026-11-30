// Constantes compartilhadas pela simulação. Nenhum texto visível ao jogador aqui:
// textos ficam em data/locales.

export const SAVE_VERSION = 5;   // 2: decretos e contato por jogador; 3: diplomacia (trégua, tributo, fronteira jurada); 4: cobre e rotas do cais; 5: estações (fase em vigor e distância ao rio de origem)
export const TICK_RATE = 10;          // ticks de simulação por segundo de jogo
export const DT = 1 / TICK_RATE;

// ROCK (rodada 31): crista de rocha do relevo, que não se pisa nem recebe obra (core/map.js, carveRelief). As colinas
// não são um tipo de chão: ficam numa camada à parte (map.hill), por cima da planície, da estepe ou do pântano.
export const TERRAIN = { PLAIN: 0, WATER: 1, FORD: 2, MARSH: 3, STEPPE: 4, DESERT: 5, ROCK: 6 };

export const TERRAIN_SPEED = [1.0, 0, 0.6, 0.55, 1.0, 0.7, 0];
export const TERRAIN_BUILDABLE = [true, false, false, false, true, false, false];

// O cobre não se coleta no mapa: só chega pelas rotas do Cais (core/trade.js). Sal e ouro são do
// capítulo 3: entram pelo tributo das cidades, pelo pedágio dos mercadores e pelas rotas (core/network.js).
export const RESOURCES = ['food', 'wood', 'clay', 'copper', 'salt', 'gold', 'pepper', 'silver', 'saltpeter', 'coal', 'iron', 'cotton', 'yarn', 'pounds', 'oil', 'uranium', 'water', 'capital'];   // a água e o capital, do capítulo 8 (rodada 50); o urânio, da era 10 (rodada 44); a pimenta é do Índico; a prata e o salitre, do Japão; carvão, ferro, algodão, fio e libras, da Inglaterra (capítulo 5); o petróleo, da era 7 (rodada 40)
export const GATHERED = ['food', 'wood', 'clay'];
// Capítulo 7 (rodada 49, core/space.js): as cargas da corrida espacial e as órbitas dos satélites de comunicação.
export const PAYLOADS = ['orbit', 'comsat', 'moon'];
export const ORBIT_KINDS = ['low', 'geo', 'molniya'];

export const GAIA = 0;
export const FOG_INTERVAL = 5;        // ticks entre recálculos de visibilidade
export const UPKEEP_INTERVAL = 30;    // segundos entre consumos de ração
export const SALT_RATE = 0.5 / 480;   // sal por segundo num campo irrigado trabalhado (0,5 em 8 min)
export const SALT_RECOVER = 1 / 240;  // sal perdido por segundo em pousio (zera em 4 min)
export const SALT_YIELD = 0.5;        // perda máxima de rendimento com sal = 1
export const GUEDENA_FERTILITY = 1.2; // piso de fertilidade da planície disputada (aluvião)
export const GUEDENA_BONUS = 0.15;    // bônus nos campos de quem domina a planície
export const HUNGER_PENALTY = 0.7;    // multiplicador de coleta/produção sob fome
export const AUTO_AGGRO_RADIUS = 5;
