import {softFogAlpha} from './soft-fog.js';
import {labelRect} from './visual-finish.js';
import {elevationAt} from './elevation.js';
import {chipsArtTop} from './chips-art.js';
import {waterMult as reservoirWaterMult} from '../core/chips.js';
import {waterMotion,drawShoreWaves,drawElevationCue} from './landform-detail.js';
import {trainDamageLevel} from './train-model.js';
import {TravelWear} from './travel-wear.js';
import {WORKER_SCALE,personScale,vehicleScale} from './proportions.js';
import {settlementMetrics,settlementAnchors,settlementCovers} from './coldwar-art.js';
import {loadEraArt} from './era-art.js';
import {aviationReady} from './aviation-art.js';
import {aircraftShadow,fuelIndicator} from './aviation-finish.js';
import {ownerArchitecture,buildingMaterial,modernSettlementEnabled,spaceSettlementEnabled,chipSettlementEnabled,chipPaintedSheets} from '../core/appearance.js';
import {cannonCombatPose,weaponFlash} from '../core/weapon-pose.js';
import {warReady,warHeight,paintMaskBadge} from './greatwar-art.js';
import {selectionFootprint,selectionHeight} from './selection-style.js';
import {machinePosture,smokeOpacity} from './modern-continuity.js';
import {modernReady,modernRevision} from './modern-art.js';
import {modernCombatPose,vehicleTurn,modernMuzzle} from './modern-cycle.js';
import {setPaintedArchitectures,paintedUnitReady,paintedBuildingReady,paintedBuildingMetrics,paintedBuildingCovers,paintedAnchors} from './painted-art.js';
import {setRegionalArchitectures,regionalUnitReady,regionalReady} from './regional-units.js';
import {towPose,paintTowHorse,paintWaterContact} from './transport-detail.js';
import { trainPoses, trainSocket } from './train.js';
import {TRAIN_SCALE} from './rail-geometry.js';
import { trainPartKey, paintTrainPart, TRAIN_PART_BOX } from './industrial.js';
import { paintCannon, cannonKey, CANNON_BOX } from './cannon.js';   // era 6 (rodada 38): o canhão raiado
import { paintArmoredCar, armoredCarKey, paintTruck, truckKey, MOTOR_BOX } from './motor.js';   // era 7 (rodada 40): o carro blindado e o caminhão
import { paintTank, tankKey, TANK_BOX, paintAircraft, airKey, AIR_BOX, AIR_ALT, AIR_SHADOW, WRECK_ARTS, paintGasCloud } from './greatwar.js';   // era 8 (rodada 41): o tanque, os aviões e o gás
import {
  AVIATION_AIR, AVIATION_VEHICLES, AVIATION_WRECKS, AVIATION_ALT, AVIATION_SHADOW, AVIATION_HEIGHT, PLANE_BOX, VEHICLE_BOX, CARRIER_BOX,
  RADAR_HEAD_BOX, RADAR_MAST, RADAR_TOP, RADAR_FRAMES, RADAR_SPIN_MS, CARRIER_DECK, PARA_MS, ROCKET_BLAST_MS, SALVO_GAP_MS, FLAK_BURST_MS,
  aviationAirKey, paintAviationAir, vehicleKey, paintVehicle, carrierKey, paintCarrier, paintCarrierSink, radarHeadKey, paintRadarHead,
  paintRocketShot, paintFlakShot, paintParachute,
} from './aviation.js';   // era 9 (rodada 43): os aviões, o porta-aviões, os veículos, o radar e os efeitos
import {
  COLDWAR_AIR, COLDWAR_VEHICLES, COLDWAR_SHIPS, COLDWAR_WRECKS, COLDWAR_ALT, COLDWAR_SHADOW, COLDWAR_HEIGHT, COLD_AIR_BOX, COLD_VEHICLE_BOX,
  NAVY_BOX, ROTOR_FRAMES, HELI_DROP_MS, NAVY_SINK_MS, ATGM_BLAST_MS, SAM_BURST_MS, MISSILE_BLAST_MS, TORPEDO_BLAST_MS, LAUNCH_MS, LAUNCH_ROCKET,
  LAUNCH_TOP, PLANT_STEAM, PLANT_TOP, coldAirKey, paintColdAir, coldVehicleKey, paintColdVehicle, navyKey, paintNavy, paintNavySink,
  paintAtgmShot, paintSamShot, paintMissileShot, paintTorpedoShot, paintRocketLaunch, paintRocketFailure, LAUNCH_FAIL_MS, paintSteamPlume, coldwarMuzzle,
} from './coldwar.js';   // era 10 (rodada 44): o jato, os helicópteros, os veículos, a fragata, o submarino, as obras e os efeitos
import { isVisibleTo } from '../core/systems.js';   // era 10: o submarino escondido (só leitura)
import { hostile } from '../core/teams.js';
import {residenceReady,residenceTop,RESIDENCE_ANCHORS} from './residence-art.js';
import {gunCycle} from '../core/gun-state.js';
import {gunnerReady,paintGunBadge} from './gunner-art.js';
import {QUAY_ANCHORS,quayArtTop} from './quay-art.js';
import {dhowMastHeight} from './dhow-art.js';
import {paintPassenger} from './passengers.js';
import {drawLandingGuide,drawCoastalAccess} from './landing-guide.js';
import {fleetMastHeight,FLEET_SIZE} from './fleet-art.js';
import {dhowPose,DHOW_SINK_MS} from './dhow-cycle.js';
import {paintDhowFeedback,paintDhowSink} from './dhow-feedback.js';
import {connectionMask} from './fortifications.js';
import {wagonWalkPose,wagonWreckPose,paintWagonWreck} from './wagon-cycle.js';
import {meleeCombat,hitRecoil,hasMeleePresentation,infantryWalkPose} from './melee-combat.js';
import {repairStage,repairDock} from './repair.js';
import {clayStage,clayDock} from './clay.js';
import {foodStage,foodDock} from './food.js';
import {constructionStage,constructionDock} from './construction.js';
import {woodDock,woodStage,workPose,walkPose} from './woodcutting.js';
import {productionActivity,buildingActive} from './activity.js';
import {hasExpansion} from './expansion-art.js';
import { knownFords, floodRiskReach } from './readability.js';
import { EnvironmentDetail } from './environment.js';
// Apresentação: lê o estado da simulação e desenha. Nunca altera o estado.
// O canvas tem a resolução física da tela (ajuste "Resolução de desenho"); terreno e
// figuras são desenhados na escala exata (zoom × densidade) e copiados pixel a pixel.
// As figuras têm 8 direções (figures.js): ao andar, a direção vem do deslocamento; ao
// trabalhar ou lutar, do alvo. O que se mexe por quadro — passada, trabalho, ataque,
// queda, água, vento nas árvores, bandeiras, fumaça, fogo, barco, gazelas, peixes,
// pássaros — usa um relógio visual (vt) que só anda com a partida correndo: pausar
// congela o mundo. Tudo o que é só decoração (gazelas, peixes, pássaros) vive aqui e
// não existe na simulação.

import { TERRAIN, TERRAIN_BUILDABLE } from '../core/constants.js';
import { center, entitySize } from '../core/state.js';
import { currentSeason, farmFlooded, floodSoon, seasonsOn } from '../core/seasons.js';
import { maxHpOf, fertilityContext, tileFertility, hasIrrigation, orchardMaturity } from '../core/rules.js';
import { Camera, TW, TH, iso } from './iso.js';
import { SettlementTrails } from './trails.js';
import { Terrain, rnd } from './terrain.js';
import {
  Sprites, marker, flag, paintBuilding, paintNode, buildingKey, nodeKey, NODE_BOX, buildingBox, buildingAnchors,
  WALL_H, paintRubble, rubbleKey, RUBBLE_MS, paintBoat, boatKey, BOAT_BOX, paintCaravan, caravanKey, CARAVAN_BOX,
  paintLadder, ladderKey, LADDER_BOX, paintTower, towerKey, TOWER_BOX,
} from './sprites.js';
import { paintCamel, camelKey, CAMEL_BOX, paintPirogue, pirogueKey, PIROGUE_BOX } from './sahel.js';
import { paintShip, shipKey, SHIP_BOX } from './coast.js';
import { locomotiveChimney, paintBarge, bargeKey, BARGE_BOX, paintCart, cartKey, CART_BOX, industrialAnchors } from './industrial.js';
import { flame } from './paint.js';
import {
  FRAMES, STRIDE, STRIKE, dirFromDelta, drawnDir, personBox, personKey, paintPerson,
  WAGON_BOX, wagonKey, paintWagon, ANIMAL_BOX, ANIMAL_FRAMES, animalKey, paintAnimal,
} from './figures.js';
import { drawScenery } from './scenery.js';
import { hasDirectional } from './villager.js';
import { legacyArtRevision } from './legacy-art.js';

// Soldado subindo por escada ou torre: está sobre um tile de muralha marcado para o dono.
// Capítulo 5: lado da margem onde o cavalo puxa a barcaça (1 à direita, −1 à esquerda, 0 sem margem
// por perto), conferindo o terreno a 0,8 tile de cada lado da direção de marcha. Só apresentação.

function climbing(m, e, c) {
  if (!m.scale) return false;
  const i = Math.floor(c.y) * m.w + Math.floor(c.x);
  return m.occ[i] !== 0 && m.scale[i] === e.owner;
}

export const RENDER_SCALES = { native: 3, reduced: 1.5, low: 1 };   // teto do fator de densidade por ajuste
export const CORPSE_MS = 9000;       // a figura cai em 6 quadros, fica no chão e some nos últimos 2 s
const DIE_FRAME_MS = 90;
const ATTACK_FRAME_MS = 70;
const WORK_FRAME_MS = 110;
const LOOK_FRAME_MS = 220;
const BIRD_SPEED = 3.4;              // tiles por segundo
const MAX_NEW_SPRITES = 24;          // figuras novas desenhadas por quadro; acima, usa um quadro já guardado
const FLEE_RADIUS = 4;               // gazelas fogem de unidades a menos de 4 tiles
const dyesWithSkin = new Map();
function skinDye(faction, dye, skin) {
  if (!dyesWithSkin.has(faction)) dyesWithSkin.set(faction, { ...dye, skin });
  return dyesWithSkin.get(faction);
}
const CANOPY = ['tree', 'palm', 'acacia', 'baobab'];
const COLD_SHOOTERS = new Set(['jetFighter', 'attackHelicopter', 'battleTank', 'atgm', 'samBattery', 'missileLauncher', 'frigate', 'submarine']);   // era 10 (rodada 44)
const shooter = (type) => type === 'archer' || type === 'slinger' || type === 'arquebusier' || type === 'rifleman' || type === 'cannon' || type === 'machineGun' || type === 'armoredCar' || type === 'tank' || type === 'gasMortar' || type === 'fighter' || type === 'airship' || type === 'bomber' || type === 'monoplane' || type === 'heavyBomber' || type === 'mediumTank' || type === 'bazooka' || type === 'aaGun' || type === 'rocketLauncher' || COLD_SHOOTERS.has(type);   // disparo em voo (data/units.json, shot): sem faísca nem golpe na hora
// Era 10: o tempo depois do voo de cada tiro novo (a explosão, o estouro, a coluna de água).
const COLD_AFTER = { atgm: ATGM_BLAST_MS, sam: SAM_BURST_MS, missile: MISSILE_BLAST_MS, torpedo: TORPEDO_BLAST_MS };
// Arcabuzeiro com seis folhas próprias em oito direções.
const hasDir = (type, o) => warReady(type)||modernReady(type)||regionalUnitReady(type,o)||paintedUnitReady(type,o)||(type === 'arquebusier' ? gunnerReady() : hasDirectional(type, o));
// Boca do cano medida na pose de disparo, para alinhar projétil e fumaça.
function muzzleAt(cam, f) {
  const p = cam.toScreen(f.x, f.y), dx = (f.x1 ?? f.x) - f.x, dy = (f.y1 ?? f.y) - f.y, th = Math.atan2(dx + dy, dx - dy), z = cam.zoom;
  const anchors=[[20,-35],[13,-28],[0,-24],[-12,-29],[-20,-35],[-16,-39],[-5,-42],[15,-39]],dir=dirFromDelta(dx,dy),a=modernMuzzle(f.sourceType,dir)||coldwarMuzzle(f.sourceType,dir)||anchors[dir];   // era 10: a boca do canhão longo do carro de combate
  return { x: p.x+a[0]*z*personScale(f.sourceType)*vehicleScale(f.sourceType), y:p.y+a[1]*z*personScale(f.sourceType)*vehicleScale(f.sourceType), cx:Math.cos(th),cy:Math.sin(th)*.5 };
}
// A altura do avião no ar (era 8, rodada 41; render/greatwar.js; era 9, rodada 43: render/aviation.js), pelo tipo da
// unidade; 0 para quem anda no chão.
const airAltOf = (g, type) => { const def = type && g.data.units[type]; return def && def.air ? AIR_ALT[def.art] || AVIATION_ALT[def.art] || COLDWAR_ALT[def.art] || 56 : 0; };   // era 10: o jato e os helicópteros
const BOMB_BLAST_MS = 420;
const EFFECT_MS = { atgm: 1100, sam: 1200, missile: 2800, torpedo: 1600, launch: LAUNCH_MS, launchFail: LAUNCH_FAIL_MS, navySink: NAVY_SINK_MS, rocket: 900, flak: 700, carrierSink: 3600, bomb: 1300, gunshot: 160, gunsmoke: 700, transport:500, dhowSink:DHOW_SINK_MS, arrow: 300, stone: 300, cannon: 300, clayChips:460, harvest:500, repairDone:1000, constructionDone:1000, delivery:900, lotLost:1100, ping: 700, death: 700, dust: 520, chips: 600, hit: 260, flag: 1400, fish: 750, corpse: CORPSE_MS, ruin: RUBBLE_MS };
// Luz da estação sobre o terreno (core/seasons.js): véu leve — verão seco mais quente,
// inverno e cheia mais frios. Só apresentação.
const SEASON_TINT = { sowing: 'rgba(150,110,60,0.05)', winter: 'rgba(90,130,190,0.06)', flood: 'rgba(60,120,170,0.05)', summer: 'rgba(255,190,80,0.11)', ne: 'rgba(255,220,150,0.04)', pre: 'rgba(255,190,110,0.07)', sw: 'rgba(60,90,140,0.13)', post: 'rgba(120,170,120,0.05)', niRains: 'rgba(90,130,190,0.06)', niFlood: 'rgba(60,120,170,0.05)', niFall: 'rgba(150,140,70,0.05)', niDry: 'rgba(255,190,80,0.11)' };

export class Renderer {
  constructor(canvas, i18n, settings) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.cam = new Camera();
    this.i18n = i18n;
    this.settings = settings;
    this.terrain = new Terrain(); this.trails = new SettlementTrails();
    this.sprites = new Sprites();
    this.environment = new EnvironmentDetail();
    this.effects = [];
    this.anim = new Map();       // id → estado de animação da unidade (direção, distância andada, quadros)
    this.birds = [];
    this.nextFlock = 12000;
    this.fauna = { map: null, herds: [] };
    this.nextFish = 4000;
    this.vt = 0;                 // relógio visual (ms de partida correndo)
    this.t = 0;
    this.fps = 0;
    this.dpr = 1;
    this._frames = 0;
    this._fpsT = performance.now();
  }

  // Fator de densidade: pixels físicos por px de tela, limitado pelo ajuste de resolução
  // (telas de alta densidade custam o quadrado do fator ao preencher a tela inteira).
  density() {
    if(this.settings.renderScale==='balanced')return Math.min(window.devicePixelRatio||1,Math.sqrt(3686400/Math.max(1,this.cam.w*this.cam.h)));
    const cap = RENDER_SCALES[this.settings.renderScale] || RENDER_SCALES.native;
    return Math.max(1, Math.min(window.devicePixelRatio || 1, cap));
  }

  resize() {
    const r = this.canvas.getBoundingClientRect();
    this.cam.resize(r.width,r.height);
    const dpr = this.density();
    this.canvas.width = Math.max(1, Math.round(r.width * dpr));
    this.canvas.height = Math.max(1, Math.round(r.height * dpr));
    this.dpr = dpr;
    this.cam.dpr = dpr;
    this.cam.w = r.width;
    this.cam.h = r.height;
  }

  // Efeito curto no ponto (x, y) do mundo. Uma queda ('corpse') herda a direção que a
  // unidade tinha (pelo id), para cair como estava virada.
  addEffect(type, x, y, extra = {}) {
    const f = { type, x, y, t0: this.vt, ...extra };
    if (type === 'gunshot') this.effects.push({ type: 'gunsmoke', sourceType:extra.sourceType, x, y, x1: extra.x1, y1: extra.y1, t0: this.vt });   // a fumaça dura mais que a bala
    if (type === 'bomb') { f.fall = extra.duration || 900; f.duration = f.fall + BOMB_BLAST_MS; }   // era 8: a queda e depois a explosão
    if (type === 'rocket' || type === 'flak') { f.flight = extra.duration || 200; f.duration = f.flight + (type === 'flak' ? FLAK_BURST_MS : ROCKET_BLAST_MS + 3 * SALVO_GAP_MS); }   // era 9: o voo e depois o estouro
    if (COLD_AFTER[type] !== undefined) { f.flight = extra.duration || 200; f.duration = f.flight + COLD_AFTER[type]; }   // era 10: o míssil guiado, o terra-ar, o tático e o torpedo
    if (type === 'launch' || type === 'launchFail') {   // era 10: o foguete da Base de lançamento; o mesmo lançamento chega uma vez só
      const ms = type === 'launch' ? LAUNCH_MS : LAUNCH_FAIL_MS;   // capítulo 7 (rodada 49): o que falha explode no ar
      if (this.effects.some((q) => (q.type === 'launch' || q.type === 'launchFail') && q.id === extra.id && this.vt - q.t0 < ms)) return;
      f.owner = extra.owner ?? extra.player; f.duration = ms;
    }
    if(type==='dhowSink'||type==='ancientWreck'){const a=this.anim.get(extra.id);f.dir=a?.dir??extra.dir??2;f.x=a?.x??x;f.y=a?.y??y;}
    if(type==='ruin')f.wallMask=this.fortMasks?.get(extra.id)??0;
    if (type === 'corpse' && extra.id !== undefined) { const an = this.anim.get(extra.id); if (an) {f.dir = an.dir;if(hasMeleePresentation(extra.unitType)||shooter(extra.unitType)){f.x=an.x;f.y=an.y;}} }
    this.effects.push(f);
  }

  // Era 10 (rodada 44): o satélite pronto sobe num foguete da Base de lançamento do dono. O evento 'launch' da simulação
  // (core/systems.js, updateBuilding) não passa pelo desenho, porque main.js consome os eventos antes; aqui se vê o fim
  // do treino pelo relógio da órbita do dono (satUntil), só lendo, e a subida vai para a base dele. Se main.js passar o
  // evento a addEffect('launch', x, y, { id, player }), o mesmo lançamento não se repete.
  // Capítulo 7 (rodada 49, core/space.js): o mesmo pelo número de lançamentos do programa espacial, que sobe a cada
  // tentativa; o último diz se o foguete chegou ou explodiu.
  watchLaunches(g) {
    const s = g.s;
    if (this.launchGame !== g) { this.launchGame = g; this.satSeen = new Map(); this.spaceSeen = new Map(); for (const p of s.players) if (p) { this.satSeen.set(p.id, p.satUntil || 0); this.spaceSeen.set(p.id, p.space ? p.space.launches : 0); } return; }
    const pad = (pid, type) => { for (const e of s.entities.values()) if (e.kind === 'building' && e.owner === pid && e.type === 'launchSite' && e.complete) { const n = entitySize(e) / 2; this.addEffect(type, e.x + n, e.y + n, { id: e.id, owner: pid }); break; } };
    for (const p of s.players) {
      if (!p) continue;
      if (p.space) {
        const n = p.space.launches, was = this.spaceSeen.get(p.id) ?? n;
        this.spaceSeen.set(p.id, n);
        if (n > was) pad(p.id, p.space.last && !p.space.last.ok ? 'launchFail' : 'launch');
      }
      const now = p.satUntil || 0, was = this.satSeen.get(p.id);
      this.satSeen.set(p.id, now);
      if (was === undefined || now <= was) continue;
      pad(p.id, 'launch');
    }
  }

  // Posição interpolada entre ticks (suaviza o movimento a 10 ticks/s).
  pos(e, view) {
    if(e.lean)return {x:e.lean.x,y:e.lean.y};
    let c={x:e.x,y:e.y};
    const previous=e.kind==='unit'&&view.prev?.get(e.id);
    if(previous)c={x:previous.x+(e.x-previous.x)*view.alpha,y:previous.y+(e.y-previous.y)*view.alpha};
    if(e.type==='worker'&&this.woodGame){
      let state=this.woodDocks.get(e.id);if(!state){state={};this.woodDocks.set(e.id,state);}
      c=(e.order?.type==='build'?constructionDock:e.order?.type==='repair'?repairDock:e.order?.res==='food'?foodDock:e.order?.res==='clay'?clayDock:woodDock)(this.woodGame,e,c,state,this.vt);
    }
    return c;
  }

  visibleRange(map) {
    const cam = this.cam;
    const pts = [cam.toWorld(0, 0), cam.toWorld(cam.w, 0), cam.toWorld(0, cam.h), cam.toWorld(cam.w, cam.h)];
    const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
    return {
      x0: Math.max(0, Math.floor(Math.min(...xs)) - 2), x1: Math.min(map.w - 1, Math.ceil(Math.max(...xs)) + 2),
      y0: Math.max(0, Math.floor(Math.min(...ys)) - 2), y1: Math.min(map.h - 1, Math.ceil(Math.max(...ys)) + 3),
    };
  }

  draw(g, view) {
    const ctx = this.ctx;
    const cam = this.cam;
    cam.map=g.s.map;
    // Rodada 58: as folhas que a abertura esperava (legacy-art.js) chegaram depois de algum desenho guardado (na partida
    // em rede, que não espera, ou com a tela de carregamento liberada antes): os sprites são refeitos com elas.
    {const lr=legacyArtRevision();if(lr!==this.legacyRev){if(this.legacyRev!==undefined)this.sprites.clear();this.legacyRev=lr;}}
    if (this.dpr !== this.density()) this.resize();
    this.t = performance.now();
    cam.update(this.t);
    if (view.running && view.dt) this.vt += view.dt * 1000;
    cam.snap();
    if(this.woodGame!==g){this.woodGame=g;this.woodDocks=new Map();this.workSounds=[];}
    for(const id of this.woodDocks.keys())if(!g.s.entities.has(id))this.woodDocks.delete(id);
    const s = g.s, m = s.map;
    const me = s.players[view.pid];
    const R = this.visibleRange(m);
    this.sprites.frameRenders = 0;
    this.sprites.maxPerFrame = MAX_NEW_SPRITES;

    // ---------- terreno: pedaços prontos, copiados em pixels físicos
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#16130f';
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    // Rodada 53: só as folhas das eras 6 a 10 que a partida pode mostrar (era-art.js); antes, todas as da era mais alta.
    loadEraArt(g,Object.keys(g.s.players).filter(id=>g.s.players[id]).map(id=>this.ownerStyle(g,Number(id)).arch));
    setPaintedArchitectures(Object.entries(g.s.players).filter(([,player])=>player).map(([id])=>this.ownerStyle(g,Number(id)).arch),chipPaintedSheets(g));
    setRegionalArchitectures(Object.entries(g.s.players).filter(([,player])=>player).map(([id])=>this.ownerStyle(g,Number(id)).arch));
    cam.map=m;
    this.terrain.setMap(m, this.railPalette(g), g.s.civs ? '' : this.ownerStyle(g,view.pid).arch||'');   // civilizações (rodada 37): o chão é o do mapa, não o da civilização de quem olha
    this.terrainPending = this.terrain.draw(ctx, cam, this.chunksPerFrame || 4, this.settings.lightTerrain ? .75 : 1);   // rodada 54: 1 atrás da tela de carregamento (main.js)
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.trails.draw(ctx,cam,g,view,this.t,this.terrain.theme);
    this.seasonTint(g);
    this.industrialLight(g, 'ground');
    this.environment.draw(ctx,cam,g,R,me,view.revealAll);
    if (g.s.map.guedena) this.drawGuedena(g, ctx, cam, view);
    this.waterFlow(g, R, me, view);
    drawShoreWaves(ctx,cam,m,me.visible,view.revealAll,R,this.vt);
    this.updateFish(g, R, me, view);
    this.fordWarnings(g, R, me, view);

    // ---------- sobreposição de fertilidade ao posicionar fazenda
    if (view.placement && view.placement.type === 'farm') this.fertilityOverlay(g, R, view.pid);

    // ---------- entidades (e gazelas) em ordem de profundidade
    const list = [];
    for (const e of s.entities.values()) {
      // Barco do cais fora do mapa não aparece (atracado, ele nem existe: o cais o desenha).
      if (e.kind === 'unit' && e.abroad) continue;
      const c = e.kind === 'unit' ? this.pos(e, view) : center(e);
      if (c.x < R.x0 - 3 || c.x > R.x1 + 3 || c.y < R.y0 - 3 || c.y > R.y1 + 3) continue;
      // O retângulo do mundo que circunscreve a vista isométrica inclui cantos
      // fora da tela. Exclua-os antes de ordenar, animar e gerar seus sprites.
      const p = cam.toScreen(c.x,c.y);
      const bounds = e.kind==='building' ? buildingBox(e.type,e.size)
        : e.kind==='node' ? NODE_BOX[e.type] : e.type==='wagon' ? WAGON_BOX : personBox('idle', e.type);
      if(bounds && e.kind!=='unit') {
        const width=Math.max(-bounds.x0,bounds.x1)*cam.zoom+8;
        if(p.x+width<0 || p.x-width>cam.w || p.y+bounds.y1*cam.zoom+12<0 ||
            p.y+bounds.y0*cam.zoom-30>cam.h) continue;
      }
      const vis = this.isVisible(g, me, e) || view.revealAll;
      let remembered = false;
      if (!vis) {
        if (e.kind === 'unit') continue;
        if (e.kind === 'node') { if (!me.explored[e.y * m.w + e.x]) continue; remembered = true; }
        if (e.kind === 'building') { if (!me.seen.has(e.id)) continue; remembered = true; }
      }
      // Os aviões (era 8) vêm depois de tudo, no ar; a trincheira e o arame, rentes ao chão, antes, como a fazenda.
      const depth = e.kind === 'building' ? (e.type === 'farm' || g.data.buildings[e.type].line ? -1000 + c.x + c.y : e.x + e.y + entitySize(e) * 2 - 0.5) : e.kind === 'unit' && g.data.units[e.type].air ? 1e6 + c.x + c.y : c.x + c.y + (e.kind === 'unit' && climbing(m, e, c) ? 1 : 0);   // quem sobe aparece por cima do muro
      list.push({ e, c, depth, remembered });
    }
    if (m.guedena && s.diplomacy?.treaty) {
      const spot=this.steleSpot(g), index=spot.y*m.w+spot.x;
      if (view.revealAll || me.explored[index]) list.push({stele:true,depth:spot.x+spot.y+1});
    }
    this.updateFauna(g, R, me, view, list);
    list.sort((a, b) => a.depth - b.depth || (a.e ? a.e.id : 1e9) - (b.e ? b.e.id : 1e9));
    const sel = view.selection;
    const mouse = view.pointer;
    if (mouse?.inside && (!this.hoverAt || this.t-this.hoverAt>100)) {
      this.hoverId=this.pick(g,view.pid,mouse.x,mouse.y,view)?.id;
      this.hoverAt=this.t;
    } else if (!mouse?.inside) this.hoverId=null;
    if(!this.hoverId&&!view.placement)drawElevationCue(ctx,cam,m,me.visible,view.revealAll,mouse);
    this.crowded = list.reduce((n,it)=>n+(it.e?.kind==='unit'?1:0),0)>=60;
    this.orderTargets = new Set();
    for(const id of sel){
      const target=s.entities.get(id)?.order?.target;
      if(target) this.orderTargets.add(target);
    }
    (this.travelWear ||= new TravelWear()).draw(this.ctx,this.cam,this.dpr,g,list,view.pid,view.revealAll);
    this.buildingGround(list);
    ctx.save();ctx.setTransform(this.dpr,0,0,this.dpr,0,0);
    for(const it of list){const e=it.e;
     if(e?.kind!=='unit'||e.dead||(e.type!=='worker'&&g.data.units[e.type]?.class!=='infantry')||(this.crowded&&!sel.has(e.id)&&e.id!==this.hoverId))continue;
     const p=cam.toScreen(it.c.x,it.c.y),color=g.s.players[e.owner]?.color||g.data.factions[g.s.players[e.owner]?.faction]?.color;
     if(!color)continue;
     const focused=sel.has(e.id)||e.id===this.hoverId;
     ctx.globalAlpha=focused?1:.38;
     if(focused){const shape=g.data.factions[g.s.players[e.owner]?.faction]?.marker||'circle';marker(ctx,p.x,p.y+7,shape,color,3.1);}
     ctx.beginPath();ctx.ellipse(p.x,p.y+2,Math.max(4,6*cam.zoom),Math.max(2,2.5*cam.zoom),0,0,Math.PI);
     ctx.strokeStyle='#24271f';ctx.lineWidth=3;ctx.stroke();ctx.strokeStyle=color;ctx.lineWidth=1.5;ctx.stroke();
    }ctx.restore();
    for (const it of list) if (it.e && sel.has(it.e.id)) this.selectionRing(it.e, it.c);
    for (const it of list) if (it.e?.kind === 'building' && sel.has(it.e.id) && it.e.complete && g.data.buildings[it.e.type].airSight) this.radarRange(g.data.buildings[it.e.type].airSight, it.c.x, it.c.y, 1);   // era 9: o alcance do radar
    // Era 9 (rodada 43): o porta-aviões visto há pouco que sumiu das entidades afundou; o desenho dele desce na água.
    // Era 10 (rodada 44): a fragata e o submarino também (navySink, com a arte do navio).
    if (this.carrierGame !== g) { this.carrierGame = g; this.carrierSeen = new Map(); }
    for (const [id, k] of this.carrierSeen) if (!s.entities.has(id)) { this.carrierSeen.delete(id); if (this.t - k.at < 1500) this.effects.push({ type: k.art ? 'navySink' : 'carrierSink', art: k.art, x: k.x, y: k.y, dir: k.dir, owner: k.owner, color: k.color, shape: k.shape, t0: this.vt }); }
    this.watchLaunches(g);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.drawGround(g,view);
    if (this.canopyMap !== m) {this.canopyMap=m;this.canopyFades=new Map();}
    this.prepareCanopyOcclusion(list);
    if(this.activityGame!==g || this.activityTick!==s.tick) {
      this.working=productionActivity(g);this.activityGame=g;this.activityTick=s.tick;
    }
    let gasDrawn = !s.gas;   // era 8 (rodada 41): a nuvem de gás no chão, antes dos aviões
    for (const it of list) {
      if (!gasDrawn && it.depth >= 1e6) { this.drawGas(g, view); gasDrawn = true; }
      this.drawEntity(g, it, view);
    }
    if (!gasDrawn) this.drawGas(g, view);
    this.drawHidden(g, list, view);
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    for(const it of list)if(it.e?.kind==='building'&&sel.has(it.e.id)){
      const e=it.e,sz=entitySize(e),p=this.cam.toScreen(e.x+sz,e.y+sz);ctx.save();ctx.strokeStyle='#ffe9a8';ctx.lineWidth=2;ctx.shadowColor='#171b16';ctx.shadowBlur=3;ctx.beginPath();ctx.moveTo(p.x-14,p.y-7);ctx.lineTo(p.x,p.y);ctx.lineTo(p.x+14,p.y-7);ctx.stroke();ctx.restore();
    }
    this.ambient(g, list);
    this.industrialLight(g, 'air');
    this.updateBirds(view);
    this.drawBirds();
    this.rain(g);
    if (!view.revealAll) this.drawFog(g, me);
    for (const it of list) if (it.e && (sel.has(it.e.id) || (it.e.hp !== undefined && !it.remembered && it.e.kind !== 'node' && this.damaged(g, it.e)) || (it.e.kind === 'unit' && g.data.units[it.e.type].fuel && (it.e.id===this.hoverId||fuelIndicator(it.e,g.data.units[it.e.type]).low)))) this.healthBar(g, it.e, it.c, sel.has(it.e.id));   // era 9: o avião sob o cursor mostra o combustível

    if(!g.s.valley)this.labels(g, me, view);
    this.rally(g, view);
    this.selectedRoutes(g,view);
    drawCoastalAccess(this,g,view);drawLandingGuide(this,g,view);
    // Reconstitui o trecho restante de uma flecha ao carregar durante o voo.
    for(const p of s.projectiles||[]){
      const shotId=p.attacker.id+':'+p.release;
      if(!p.launched||this.effects.some(f=>(f.type==='arrow'||f.type==='stone'||f.type==='cannon'||f.type==='gunshot'||f.type==='bomb'||f.type==='rocket'||f.type==='flak'||COLD_AFTER[f.type]!==undefined)&&f.shotId===shotId))continue;   // era 10: os mísseis e o torpedo também
      const cold=COLD_AFTER[p.effect],age=Math.max(0,(s.tick-p.release-1)*100),flight=(p.impact-p.release)*100,after=p.effect==='bomb'?BOMB_BLAST_MS:p.effect==='rocket'?ROCKET_BLAST_MS+3*SALVO_GAP_MS:p.effect==='flak'?FLAK_BURST_MS:cold??0;   // era 9: o foguete e a antiaérea também
      this.effects.push({type:p.effect||'arrow',sourceType:p.attacker.type,duration:flight+after,fall:p.effect==='bomb'?flight:undefined,flight:p.effect==='rocket'||p.effect==='flak'||cold!==undefined?flight:undefined,shotId,target:p.target,x:p.attacker.x,y:p.attacker.y,x1:p.x1,y1:p.y1,t0:this.vt-age});
      if(p.effect==='gunshot')this.effects.push({type:'gunsmoke',sourceType:p.attacker.type,x:p.attacker.x,y:p.attacker.y,x1:p.x1,y1:p.y1,t0:this.vt-age});   // tiro reconstituído também solta fumaça
    }
    this.drawEffects(g,view);
    for(const it of list){const e=it.e;if(e?.kind!=='unit'||e.owner!==view.pid||g.data.units[e.type].class!=='infantry'||!g.s.players[e.owner]?.techs.gasMask||(!sel.has(e.id)&&e.id!==this.hoverId))continue;const p=cam.toScreen(it.c.x,it.c.y);ctx.save();ctx.setTransform(this.dpr,0,0,this.dpr,0,0);paintMaskBadge(ctx,p.x+12,p.y-selectionHeight(e.type,this.anim.get(e.id)?.poseCurrent)*cam.zoom-8);ctx.restore();}
    if (view.marker) this.tutorialMarker(g, view);
    if (view.placement) this.placementGhost(g, view);
    if (view.drag) {
      const d = view.drag;
      ctx.strokeStyle = '#f4e8c8'; ctx.lineWidth = 1; ctx.setLineDash([4, 3]);
      ctx.strokeRect(Math.min(d.x0, d.x1), Math.min(d.y0, d.y1), Math.abs(d.x1 - d.x0), Math.abs(d.y1 - d.y0));
      ctx.setLineDash([]);
    }
    this._frames++;
    if (this._frames % 300 === 0) for (const id of this.anim.keys()) if (!s.entities.has(id)) this.anim.delete(id);
    if (this.t - this._fpsT >= 1000) { this.fps = this._frames; this._frames = 0; this._fpsT = this.t; }
  }

  // Textura da neblina: 1 pixel por tile com moldura opaca de 1 tile (evita fio claro na
  // borda do mapa); desenhada com a transformação isométrica e suavização bilinear.
  prepareFog(m) {
    if (this.fogFor === m) return;
    this.fogCanvas = document.createElement('canvas');
    this.fogCanvas.width = m.w + 2; this.fogCanvas.height = m.h + 2;
    this.fogImg = this.fogCanvas.getContext('2d').createImageData(m.w + 2, m.h + 2);
    const d = this.fogImg.data;
    for (let i = 0; i < d.length; i += 4) { d[i] = 22; d[i + 1] = 19; d[i + 2] = 15; d[i + 3] = 255; }
    this.fogFor = m;
    this.fogTick = -1;
  }

  drawFog(g, me) {
    const m = g.s.map;
    this.prepareFog(m);
    const img = this.fogImg, d = img.data;
    if (this.fogTick !== g.s.tick || this.fogPid !== me.id) {
      const W = m.w + 2;
      for (let y = 0; y < m.h; y++) {
        for (let x = 0; x < m.w; x++) {
          const i = y * m.w + x, j = ((y + 1) * W + x + 1) * 4;
          d[j + 3] = softFogAlpha(me,m,x,y);
        }
      }
      this.fogCanvas.getContext('2d').putImageData(img, 0, 0);
      this.fogTick = g.s.tick; this.fogPid = me.id;
    }
    const ctx = this.ctx, cam = this.cam, z = cam.zoom, k = this.dpr;
    ctx.save();
    ctx.setTransform(k * z * TW / 2, k * z * TH / 2, -k * z * TW / 2, k * z * TH / 2, -k * cam.x * z, -k * cam.y * z);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.fogCanvas, -1, -1);
    ctx.restore();
  }

  // Água viva: cristas que correm rio abaixo e espuma que escorre pelas margens.
  waterFlow(g, R, me, view) {
    if (this.cam.zoom < 0.65) return;
    const ctx = this.ctx, m = g.s.map, z = this.cam.zoom, vt = this.vt, info = this.terrain.info, motion=waterMotion(m);
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(222,240,235,0.13)'; ctx.lineWidth = Math.max(.55, .65 * z);
    ctx.beginPath();
    let shore = 0;
    for (let y = R.y0; y <= R.y1; y++) {
      for (let x = R.x0; x <= R.x1; x++) {
        const i = y * m.w + x;
        if (m.terrain[i] !== TERRAIN.WATER || (!me.visible[i] && !view.revealAll)) continue;
        if (info[i] & 15) shore++;
        if (rnd(x, y, 2) > (motion.broad[i]?.025:.14)) continue;
        const u = (vt / 2600 * (0.6 + rnd(x, y, 3) * 0.5) + rnd(x, y, 4)) % 1;
        const nx=motion.dx[i],ny=motion.dy[i];
        const p = this.cam.toScreen(x+.5+(u-.5)*nx*.5,y+.5+(u-.5)*ny*.5);
        const len = (motion.broad[i]?13+rnd(x,y,6)*12:7+rnd(x,y,6)*8) * z * Math.sin(u * Math.PI);   // nasce e some sem saltos
        const a=Math.atan2((nx+ny)*.5,nx-ny),tx=Math.cos(a)*len,ty=Math.sin(a)*len;
        ctx.moveTo(p.x-tx,p.y-ty);ctx.quadraticCurveTo(p.x-ty*.12,p.y+tx*.12,p.x+tx,p.y+ty);
      }
    }
    ctx.stroke();
    // No repeated wave stroke on each tile edge: it exposed the navigation grid.
  }

  // Um peixe salta de vez em quando na água funda à vista (só decoração).
  updateFish(g, R, me, view) {
    if (!view.running || this.vt < this.nextFish || this.cam.zoom < 0.8) return;
    const m = g.s.map, info = this.terrain.info, seed = Math.floor(this.vt);
    const cand = [];
    for (let y = R.y0; y <= R.y1; y += 2) for (let x = R.x0; x <= R.x1; x += 2) {
      const i = y * m.w + x;
      if (m.terrain[i] === TERRAIN.WATER && (info[i] & 32) && (me.visible[i] || view.revealAll)) cand.push(i);
    }
    this.nextFish = this.vt + 2200 + rnd(seed, 7, 7) * 2600;
    if (!cand.length) return;
    const i = cand[Math.floor(rnd(seed, 8, 8) * cand.length)];
    this.addEffect('fish', (i % m.w) + 0.3 + rnd(seed, 9, 9) * 0.4, Math.floor(i / m.w) + 0.3 + rnd(seed, 10, 10) * 0.4, { flip: rnd(seed, 11, 11) < 0.5 ? -1 : 1 });
  }

  // Anel tracejado em volta de Gu'edena, na cor de quem a domina (ou neutro).
  drawGuedena(g, ctx, cam, view = {}) {
    const r = g.s.map.guedena, gd = g.s.guedena;
    const col = gd && gd.owner ? g.data.factions[g.s.players[gd.owner].faction].color : '#efe3b8';
    ctx.save();
    ctx.scale(cam.zoom, cam.zoom); ctx.translate(-cam.x, -cam.y);
    ctx.beginPath();
    for (let k = 0; k <= 64; k++) {
      const a = (k / 64) * Math.PI * 2;
      const p = iso(r.x + 0.5 + Math.cos(a) * r.r, r.y + 0.5 + Math.sin(a) * r.r);
      if (k === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
    }
    ctx.closePath();
    ctx.setLineDash([7, 5]); ctx.lineWidth = 1.6 / Math.max(0.5, cam.zoom); ctx.strokeStyle = col; ctx.globalAlpha = view.placement?.type === 'farm' ? .6 : .18;
    ctx.stroke();
    ctx.restore();
  }

  drawTreatyStele(g, ctx, cam) {
    ctx.save();
    ctx.setTransform(this.dpr,0,0,this.dpr,0,0);
    ctx.scale(cam.zoom,cam.zoom);ctx.translate(-cam.x,-cam.y);
    const tr = g.s.diplomacy && g.s.diplomacy.treaty;
    if (tr) {
      const sp = this.steleSpot(g);
      const p = iso(sp.x + 0.5, sp.y + 0.5);
      ctx.setLineDash([]); ctx.globalAlpha = 1;
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.beginPath(); ctx.ellipse(p.x, p.y + 2, 9, 4, 0, 0, Math.PI * 2); ctx.fill();
      ctx.save(); ctx.translate(p.x,p.y);
      const detailed = drawScenery(ctx, 'stele', 22, 34, 3);
      ctx.restore();
      if (!detailed) {
      ctx.fillStyle = '#cfc4a6'; ctx.strokeStyle = '#4a3b2c'; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(p.x - 5, p.y); ctx.lineTo(p.x - 5, p.y - 20); ctx.quadraticCurveTo(p.x, p.y - 27, p.x + 5, p.y - 20); ctx.lineTo(p.x + 5, p.y); ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = g.data.factions[g.s.players[tr.owner].faction].color;
      ctx.fillRect(p.x - 5, p.y - 17, 10, 3);
      ctx.strokeStyle = 'rgba(74,59,44,0.6)';
      for (let k = 0; k < 4; k++) { ctx.beginPath(); ctx.moveTo(p.x - 3, p.y - 12 + k * 3); ctx.lineTo(p.x + 3, p.y - 12 + k * 3); ctx.stroke(); }
      } else {
        const faction = g.data.factions[g.s.players[tr.owner].faction];
        marker(ctx,p.x,p.y+3,faction.marker || 'square',faction.color,2.8);
      }
    }
    ctx.restore();
  }

  // Tile de terra mais perto do centro da planície (o centro pode cair no rio), guardado
  // por versão do mapa — um canal escavado pode mudar o terreno.
  steleSpot(g) {
    const m = g.s.map, r = m.guedena, v = m.version || 0;
    if (this._stele && this._stele.map === m && this._stele.v === v) return this._stele;
    let best = { x: r.x, y: r.y, v }, bestD = Infinity;
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const x = r.x + dx, y = r.y + dy;
        if (x < 0 || y < 0 || x >= m.w || y >= m.h || !TERRAIN_BUILDABLE[m.terrain[y * m.w + x]]) continue;
        const d = dx * dx + dy * dy;
        if (d < bestD) { bestD = d; best = { x, y, v }; }
      }
    }
    best.map = m;
    this._stele = best;
    return best;
  }

  fertilityOverlay(g, R, pid) {
    const ctx = this.ctx, m = g.s.map, fc = fertilityContext(g, pid), z = this.cam.zoom, risk = floodRiskReach(g,pid);
    for (let y = R.y0; y <= R.y1; y++) {
      for (let x = R.x0; x <= R.x1; x++) {
        const i = y * m.w + x;
        if (!g.s.players[pid].explored[i] || m.terrain[i] === TERRAIN.WATER || m.terrain[i] === TERRAIN.FORD) continue;
        const f = tileFertility(m, x, y, fc);
        const dots = f >= 1 ? 3 : f >= 0.6 ? 2 : 1;          // forma, não só cor
        const p = this.cam.toScreen(x + 0.5, y + 0.5);
        if (risk >= 0 && (m.riverDist || m.dist)[i] <= risk) {
          const q=[this.cam.toScreen(x,y),this.cam.toScreen(x+1,y),this.cam.toScreen(x+1,y+1),this.cam.toScreen(x,y+1)];
          ctx.beginPath();q.forEach((a,j)=>j?ctx.lineTo(a.x,a.y):ctx.moveTo(a.x,a.y));ctx.closePath();ctx.fillStyle='rgba(232,167,65,.24)';ctx.fill();
          // Only the boundary of the connected risk area is outlined.
          ctx.strokeStyle='rgba(255,204,118,.8)';ctx.lineWidth=1.2;
          for(const [j,dx,dy] of [[0,0,-1],[1,1,0],[2,0,1],[3,-1,0]]){
            const nx=x+dx,ny=y+dy,n=ny*m.w+nx;
            if(nx>=0&&ny>=0&&nx<m.w&&ny<m.h&&g.s.players[pid].explored[n]&&m.terrain[n]!==TERRAIN.WATER&&m.terrain[n]!==TERRAIN.FORD&&(m.riverDist||m.dist)[n]<=risk)continue;
            ctx.beginPath();ctx.moveTo(q[j].x,q[j].y);ctx.lineTo(q[(j+1)%4].x,q[(j+1)%4].y);ctx.stroke();
          }
          continue;
        }
        ctx.fillStyle = f >= 1 ? 'rgba(40,120,40,0.85)' : f >= 0.6 ? 'rgba(170,140,30,0.85)' : 'rgba(150,60,40,0.85)';
        for (let k = 0; k < dots; k++) { ctx.beginPath(); ctx.arc(p.x + (k - (dots - 1) / 2) * 5 * z, p.y, 1.8 * z, 0, Math.PI * 2); ctx.fill(); }
      }
    }
  }

  // Known ford tiles only: a cross means closed; a triangle means closing soon.
  fordWarnings(g, R, me, view) {
    const closed = !!g.s.map.flood, soon = floodSoon(g);
    if (!closed && !soon) return;
    const ctx = this.ctx, m = g.s.map, z = this.cam.zoom;
    ctx.save(); ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.lineWidth = Math.max(1.5, 2 * z); ctx.strokeStyle = closed ? '#ffe2cc' : '#ffda8e';
    for (const ford of knownFords(m,me.explored,view.revealAll)) {
      if(ford.x<R.x0||ford.x>R.x1+1||ford.y<R.y0||ford.y>R.y1+1)continue;
      const p = this.cam.toScreen(ford.x,ford.y), a = 4 * z;
      ctx.beginPath(); ctx.arc(p.x, p.y, 7 * z, 0, Math.PI * 2); ctx.fillStyle = '#302b28d9'; ctx.fill();
      ctx.beginPath();
      if (closed) { ctx.moveTo(p.x-a,p.y-a); ctx.lineTo(p.x+a,p.y+a); ctx.moveTo(p.x+a,p.y-a); ctx.lineTo(p.x-a,p.y+a); }
      else { ctx.moveTo(p.x,p.y-a-1); ctx.lineTo(p.x+a+1,p.y+a); ctx.lineTo(p.x-a-1,p.y+a); ctx.closePath(); }
      ctx.stroke();
    }
    ctx.restore();
  }

  // Véu da estação sobre o terreno já desenhado (ctx em px de tela; entidades vêm depois).
  buildingGround(list) {
    const ctx=this.ctx,z=this.cam.zoom;
    ctx.save();ctx.setTransform(this.dpr,0,0,this.dpr,0,0);
    for(const it of list){
      const e=it.e;
      if(e?.kind==='node'&&e.type==='tree'){
       const p=this.cam.toScreen(it.c.x,it.c.y);ctx.save();ctx.translate(p.x,p.y+2*z);ctx.scale(z,z*.42);const shade=ctx.createRadialGradient(0,0,1,0,0,15);shade.addColorStop(0,'rgba(32,39,24,.24)');shade.addColorStop(1,'rgba(32,39,24,0)');ctx.fillStyle=shade;ctx.fillRect(-15,-15,30,30);ctx.restore();
      }
      if(!e||e.kind!=='building'||['farm','canal','quay','trench','wire','airfield'].includes(e.type))continue;
      const p=this.cam.toScreen(it.c.x,it.c.y),w=(e.size*24+10)*z,h=(e.size*12+5)*z;
      const level=elevationAt(this.cam.map,it.c.x,it.c.y);
      if(level>2){
        const corners=[[e.x,e.y],[e.x+e.size,e.y],[e.x+e.size,e.y+e.size],[e.x,e.y+e.size]];
        const top=corners.map(([x,y])=>({x:((x-y)*32-this.cam.x)*z,y:((x+y)*16-level-this.cam.y)*z}));
        const ground=corners.map(([x,y])=>this.cam.toScreen(x,y));
        for(const [a,b] of [[1,2],[2,3]]){
          if(Math.max(ground[a].y-top[a].y,ground[b].y-top[b].y)<1)continue;
          ctx.fillStyle=a===1?'#807356':'#9c8964';ctx.beginPath();ctx.moveTo(top[a].x,top[a].y);ctx.lineTo(top[b].x,top[b].y);ctx.lineTo(ground[b].x,Math.max(top[b].y,ground[b].y)+2*z);ctx.lineTo(ground[a].x,Math.max(top[a].y,ground[a].y)+2*z);ctx.closePath();ctx.fill();
          ctx.save();ctx.clip();ctx.strokeStyle='rgba(58,49,35,.27)';ctx.lineWidth=.65;
          const rise=Math.max(ground[a].y-top[a].y,ground[b].y-top[b].y);
          for(let d=4*z;d<rise;d+=4*z){ctx.beginPath();ctx.moveTo(top[a].x,top[a].y+d);ctx.lineTo(top[b].x,top[b].y+d);ctx.stroke();}
          ctx.restore();ctx.strokeStyle='rgba(221,202,157,.45)';ctx.lineWidth=.7;ctx.beginPath();ctx.moveTo(top[a].x,top[a].y);ctx.lineTo(top[b].x,top[b].y);ctx.stroke();
        }
      }
      ctx.save();ctx.translate(p.x,p.y+2*z);ctx.scale(1,h/w);
      const grad=ctx.createRadialGradient(0,0,w*.45,0,0,w);
      grad.addColorStop(0,'rgba(81,59,33,.26)');grad.addColorStop(.78,'rgba(156,118,63,.23)');grad.addColorStop(1,'rgba(156,118,63,0)');
      ctx.fillStyle=grad;ctx.fillRect(-w,-w,w*2,w*2);ctx.restore();
    }
    ctx.restore();
  }

  seasonTint(g) {
    const se = currentSeason(g);
    let col = se && (SEASON_TINT[se.phase.id] || (se.phase.rain ? 'rgba(45,62,88,0.16)' : null));   // estação das chuvas: céu fechado
    if (!col) return;
    // Clima do ano: o verão do ano seco é mais quente; a cheia grande, mais azul.
    if (se.climate === 'dry' && se.phase.dry) col = se.streak >= 3 ? 'rgba(255,150,50,0.27)' : se.streak === 2 ? 'rgba(255,160,55,0.22)' : 'rgba(255,170,60,0.17)';   // seca seguida: mais quente a cada ano
    else if (se.climate === 'wet' && se.phase.flood) col = 'rgba(60,120,170,0.10)';
    const ctx = this.ctx, cam = this.cam;
    ctx.fillStyle = col;
    ctx.fillRect(0, 0, cam.w, cam.h);
  }

  // Campo alagado pela cheia: lâmina d'água translúcida sobre o losango do campo, com duas
  // ondulações que correm (ctx em px físicos).
  floodOverlay(e) {
    const ctx = this.ctx, cam = this.cam, k = this.dpr, z = cam.zoom * k, sz = e.size;
    const P = (x, y) => { const p = cam.toScreen(x, y); return { x: p.x * k, y: p.y * k }; };
    const a = P(e.x, e.y), b = P(e.x + sz, e.y), c = P(e.x + sz, e.y + sz), d = P(e.x, e.y + sz);
    ctx.save();
    // Vertices are already in device pixels; blit leaves a translated transform.
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(c.x, c.y); ctx.lineTo(d.x, d.y); ctx.closePath();
    ctx.fillStyle = 'rgba(70,130,165,0.5)'; ctx.fill();
    ctx.clip();
    ctx.strokeStyle = 'rgba(225,242,250,0.45)'; ctx.lineWidth = Math.max(1, 0.9 * z); ctx.lineCap = 'round';
    const m = P(e.x + sz / 2, e.y + sz / 2);
    for (let i = 0; i < 2; i++) {
      const u = ((this.vt / 2400 + i * 0.5 + e.id * 0.13) % 1), len = 7 * z * Math.sin(u * Math.PI);
      const x = m.x + (u - 0.5) * 24 * z, y = m.y + (i - 0.5) * 7 * z;
      ctx.beginPath(); ctx.moveTo(x - len, y); ctx.quadraticCurveTo(x, y - 1.6 * z, x + len, y); ctx.stroke();
    }
    ctx.restore();
  }

  isVisible(g, me, e) {
    const m = g.s.map;
    if (e.abroad) return false;   // barco fora do mapa
    if (e.owner === me.id) return true;
    // Era 10 (rodada 44): o submarino inimigo (stealth em data/units.json) só aparece detectado (core/systems.js, isVisibleTo).
    if (e.kind === 'unit') return me.visible[Math.floor(e.y) * m.w + Math.floor(e.x)] === 1 && (!g.data.units[e.type]?.stealth || isVisibleTo(g, me.id, e));
    const sz = entitySize(e);
    for (let y = e.y; y < e.y + sz; y++) for (let x = e.x; x < e.x + sz; x++) if (me.visible[y * m.w + x]) return true;
    return false;
  }

  damaged(g, e) {
    if (e.kind === 'unit') return e.hp < g.data.units[e.type].hp;
    if (e.kind === 'building') return e.complete && e.hp < g.data.buildings[e.type].hp;
    return false;
  }

  ownerStyle(g, owner) {
    const p = g.s.players[owner];
    const f = g.data.factions[p.faction];
    const scn = g.data.scenarios[g.s.scenarioId];
    // Civilizações (rodada 37; core/civs.js): cada dono com a arquitetura da facção dele; a da Suméria é a de sempre.
    const arch = ownerArchitecture(g,owner);
    const chips = chipSettlementEnabled(g);   // capítulo 8 (rodada 51): o campus do capítulo 7, com a cor do dono nos vidros
    return { spaceSettlement:spaceSettlementEnabled(g)||chips, chipSettlement:chips, sign:chips&&f.sign||null, modernSettlement:modernSettlementEnabled(g,owner), faction:f.architecture==='nihon'?'nihon':f.artAs||p.faction, color: f.color, shape: f.marker, stage: p.stage, dye: scn.skin && !f.noSkin ? skinDye(p.faction, f.dye, scn.skin) : f.dye, arch };   // artAs: facções dos capítulos 2 e 3 usam as folhas de Lagash e Umma; scn.skin: tom das folhas no capítulo 3
  }

  // Estado de animação da unidade: direção (8), distância percorrida (escolhe o quadro
  // da passada, para os pés não deslizarem), instantes do ataque e do olhar.
  animState(e, c, view) {
    let st = this.anim.get(e.id);
    if (!st) {
      st = { dist: 0, x: c.x, y: c.y, ax: 0, ay: 0, dir: e.face === -1 ? 3 : 2, workF: -1, atkT: -1, atk0: 0, look0: -1e9, lookNext: this.vt + 2500 + (e.id % 7) * 900 };
      this.anim.set(e.id, st);
    }
    if (view.running) {
      const dx = c.x - st.x, dy = c.y - st.y;
      st.dist += Math.hypot(dx, dy);
      st.ax += dx; st.ay += dy;
      if (Math.hypot(st.ax, st.ay) > 0.12) { st.dir = dirFromDelta(st.ax, st.ay); st.ax = st.ay = 0; }
    }
    st.x = c.x; st.y = c.y;
    return st;
  }

  // Posição em pixels físicos (inteira fora do zoom animado, para a cópia ser exata).
  transportDirection(an){
    if(an.transportDir==null)an.transportDir=an.dir;
    if(an.turnCandidate!==an.dir){an.turnCandidate=an.dir;an.candidateSince=this.vt;}
    const delta=((an.dir-an.transportDir+12)%8)-4;
    if(delta&&this.vt-an.candidateSince>=65&&this.vt>=(an.turnAt||0)){an.transportDir=(an.transportDir+Math.sign(delta)+8)%8;an.turnAt=this.vt+85;}
    return an.transportDir;
  }
  waterContact(sp,o){
    const x=this.ctx;x.save();x.setTransform(this.dpr,0,0,this.dpr,0,0);x.translate(sp.x,sp.y);x.scale(this.cam.zoom,this.cam.zoom);paintWaterContact(x,{...o,zoom:this.cam.zoom});x.restore();
  }

  device(sp) {
    const k = this.dpr;
    return this.cam.animating ? { x: sp.x * k, y: sp.y * k } : { x: Math.round(sp.x * k), y: Math.round(sp.y * k) };
  }

  // Ferramenta do trabalhador conforme a ordem: machado (madeira), picareta (barro), foice
  // (fazenda), maço (obra), mãos (tâmaras). Só apresentação.
  toolFor(e, target) {
    const o = e.order;
    if (!o || e.type !== 'worker') return null;
    if (o.type === 'build' || o.type === 'repair') return 'mallet';
    if (o.type === 'gather') {
      if (target && target.kind === 'building') return ['orchard','pasture','fishery'].includes(target.type)?'harvest':'sickle';
      if (target && target.kind === 'node' && (target.type === 'coalSeam' || target.type === 'ironstone')) return 'pick';   // capítulo 5: picareta no carvão e no minério
      if (o.res === 'coal' || o.res === 'iron' || o.res === 'uranium') return 'pick';   // era 10: a picareta também na mina de urânio
      if (o.res === 'wood') return 'axe';
      if (o.res === 'clay') return 'pick';
      if (o.res === 'food') return 'harvest';
    }
    return null;
  }

  // Copia uma figura; se ela ainda não está guardada e o limite de desenhos novos do
  // quadro acabou, tenta as alternativas (quadro 0, parada) e por fim desenha mesmo assim.
  blit(key, box, paint, sp, face, alpha, xf, alts = [], history = null) {
    const S = this.cam.scale, sprites = this.sprites;
    const draw = (id, bounds, painter) => {
      if (!sprites.draw(this.ctx,id,S,bounds,painter,sp.x,sp.y,face,alpha,xf)) return false;
      if (history) history.lastSprite = {id, bounds, scale:S, time:this.t};
      return true;
    };
    if (draw(key,box,paint)) return;
    for (const alt of alts) if (draw(alt.key,alt.box || box,alt.paint)) return;

    // Na mudança de zoom, segure brevemente a pose anterior enquanto a nova entra na fila.
    const last = history?.lastSprite;
    if (last && this.t-last.time<120 && sprites.has(last.id,last.scale)) {
      const k=(xf?.k || 1)*S/last.scale;
      sprites.draw(this.ctx,last.id,last.scale,last.bounds,paint,sp.x,sp.y,face,alpha,{...xf,k});
      return;
    }
    const keep = sprites.maxPerFrame;
    sprites.maxPerFrame = Infinity;
    try { draw(key,box,paint); } finally { sprites.maxPerFrame=keep; }
  }

  // Copia a figura da entidade (ctx em pixels físicos). Cada figura é desenhada uma vez
  // por variação e escala (ver sprites.js); aqui só se escolhe a variação e a posição.
  // Índice espacial só das unidades visíveis: árvores nunca revelam tropas sob neblina.
  prepareCanopyOcclusion(list) {
    this.canopyUnits = new Map();
    this.woodTargets = new Set();
    for (const it of list) if (it.e?.kind === 'unit' && !it.remembered) {
      if(this.woodGame&&woodStage(this.woodGame,it.e)==='cut')this.woodTargets.add(it.e.order.target);
      const p = iso(it.c.x,it.c.y), key = Math.floor(p.x/64)+','+Math.floor(p.y/64);
      if (!this.canopyUnits.has(key)) this.canopyUnits.set(key,[]);
      this.canopyUnits.get(key).push(p);
    }
  }

  canopyObscures(e) {
    if (!this.canopyUnits || !CANOPY.includes(e.type)) return false;
    const p = iso(e.x+.5,e.y+.5);
    for (let x=Math.floor((p.x-32)/64);x<=Math.floor((p.x+32)/64);x++)
      for (let y=Math.floor((p.y-60)/64);y<=Math.floor(p.y/64);y++)
        for (const u of this.canopyUnits.get(x+','+y) || [])
          if (Math.abs(u.x-p.x)<30 && u.y<p.y && u.y>p.y-60) return true;
    return false;
  }

  canopyOpacity(e) {
    if (!CANOPY.includes(e.type)) return 1;
    if (!this.canopyFades) this.canopyFades=new Map();
    const target=this.canopyObscures(e) ? (this.woodTargets?.has(e.id) ? .68 : .38) : 1, now=this.vt || 0;
    const old=this.canopyFades.get(e.id);
    if (!old) {this.canopyFades.set(e.id,{value:target,time:now});return target;}
    const step=Math.min(1,Math.max(0,now-old.time)/160);
    const value=old.value+(target-old.value)*step;
    const alpha=target===1 && value>.995 ? 1 : value;
    this.canopyFades.set(e.id,{value:alpha,time:now});return alpha;
  }

  drawEntity(g, it, view) {
    const cam = this.cam, S = cam.scale;
    const xf = cam.animating ? { k: cam.display } : null;
    if (it.stele) return this.drawTreatyStele(g,this.ctx,cam);
    if (it.fauna) return this.drawFauna(it, xf);
    const { e, c, remembered } = it;
    if(e.kind==='unit'&&this.effects.some(f=>f.type==='transport'&&!f.boarding&&f.id===e.id&&this.vt-f.t0<(f.duration||500)))return;   // era 9: o paraquedista só aparece no chão
    if (e.kind === 'node') {
      const offset=e.type==='clay'?.26:.38;
      const sp=this.device(cam.toScreen(e.x+.5+(rnd(e.x,e.y,70)-.5)*offset,e.y+.5+(rnd(e.x,e.y,72)-.5)*offset));
      const o = { theme:this.terrain.theme, frac: e.amount / g.data.nodes[e.type].amount, variant: (Math.floor(rnd(e.x,e.y,143)*9)+Math.floor(e.x)+Math.floor(e.y)*2)%9 };
      // vento: copa inclina devagar; cada árvore na sua fase
      const sway = e.type === 'tree' ? Math.sin(this.vt / 1150 + e.id * 1.7) * 0.03 : e.type === 'palm' ? Math.sin(this.vt / 900 + e.id * 1.3) * 0.045 : 0;
      const art = g.data.nodes[e.type].art || e.type;   // Japão: o nó de comida é desenhado como árvores de fruto (data/nodes.json, bloco jp)
      this.blit(nodeKey({ type: art }, o), NODE_BOX[art] || NODE_BOX.clay, (x) => paintNode(x, art, o), sp, 1, remembered ? 0.7 : this.canopyOpacity(e), { ...(xf || {}), k:(xf?.k || 1)*(CANOPY.includes(e.type) ? .84+rnd(Math.floor(e.x/4),Math.floor(e.y/4),98)*.14+rnd(e.x,e.y,98)*.18 : e.type==='clay'?.92+rnd(e.x,e.y,98)*.16:1), shear:sway });
      return;
    }
    const st = this.ownerStyle(g, e.owner);
    const p = g.s.players[e.owner];
    if (e.kind === 'building') {
      const def = g.data.buildings[e.type];
      const frac = e.hp / (e.city?maxHpOf(g,e):def.hp);
      const o = {
        ...st, hideMarker: (!settlementMetrics(e.type,e.size,st)&&!!paintedAnchors(e.type,e.size,st.arch,0,e.city?.kind)?.flag || (e.type==='wall'||def.line)&&(e.owner===view.pid||(e.x+e.y)%4!==0)) && !view.selection?.has(e.id) && this.hoverId!==e.id, complete: e.complete, progress: e.progress / def.buildTime,
        farmTone:e.type==='farm'?Math.abs(Math.floor(e.x)*3+Math.floor(e.y)*7)%3:0,
        irrigated: e.type === 'farm' && hasIrrigation(g, e.owner), tradeBlocked: !!((e.tradeBlocked || e.aground) && e.route),
        salt: e.type === 'farm' ? Math.round(Math.max(0,Math.min(1,e.salt || 0)) * 8) / 8 : 0,   // nove níveis visuais com cache limitado
        young: e.type === 'orchard' && (orchardMaturity(g, e) ?? 1) < 1,   // palmeiras jovens (chave do sprite)
        dmg: e.complete ? (frac < 0.3 ? 2 : frac < 0.6 ? 1 : 0) : 0,
      };
      if(e.type==='reservoir'){
        if(this.reservoirGame!==g){this.reservoirGame=g;this.reservoirBands=new Map();}
        if(!remembered){const m=reservoirWaterMult(g,e.owner);this.reservoirBands.set(e.id,m<.65?0:m<1?1:2);}
        o.waterBand=this.reservoirBands.get(e.id)??2;
      }
      if(['wall','gate'].includes(e.type)){
        if(this.fortGame!==g||this.fortPid!==view.pid){this.fortGame=g;this.fortPid=view.pid;this.fortMasks=new Map();}
        if(!remembered){o.wallMask=connectionMask(g,e,n=>view.revealAll||this.isVisible(g,g.s.players[view.pid],n));this.fortMasks.set(e.id,o.wallMask);}
        else o.wallMask=this.fortMasks.get(e.id)??0;
      }
      if (def.line) {   // era 8 (rodada 41): a trincheira e o arame emendam com os vizinhos do mesmo tipo que se veem
        const m = g.s.map, me = g.s.players[view.pid];
        o.wallMask = 0;
        [[1, 0], [0, 1], [-1, 0], [0, -1]].forEach(([dx, dy], k) => {
          const x = e.x + dx, y = e.y + dy;
          if (x < 0 || y < 0 || x >= m.w || y >= m.h) return;
          const n = g.s.entities.get(m.walk[y * m.w + x]);
          if (n && n.type === e.type && (view.revealAll || !me || this.isVisible(g, me, n) || me.seen.has(n.id))) o.wallMask |= 1 << k;
        });
      }
      if (e.city) {o.razed=!!e.city.razed;o.cityVariant=[...e.city.id].reduce((n,c)=>n+c.charCodeAt(0),0)%3+(st.arch==='industrial'?({colliery:10,port:20})[e.city.kind]||0:0);}   // capítulo 5: a mina e o porto têm desenho próprio (render/industrial.js)
      const sp = this.device(cam.toScreen(c.x, c.y));
      if(e.type==='radar'&&aviationReady('radar'))o.radarFrame=remembered?0:(Math.floor(this.vt/800)+e.id*5)%8;
      if (e.type === 'radar' && e.complete && !remembered&&!aviationReady('radar')) o.headless = true;   // era 9 (rodada 43): a antena gira à parte, por cima do mastro
      if (e.type === 'launchSite' && e.complete && !remembered && this.effects.some((f) => (f.type === 'launch' || f.type === 'launchFail') && f.id === e.id && this.vt - f.t0 < f.duration)) o.noRocket = true;   // era 10: o foguete subiu (drawEffects); capítulo 7: ou explodiu
      this.blit(buildingKey(e, o), buildingBox(e.type, e.size), (x) => paintBuilding(x, e, o), sp, 1, remembered ? 0.65 : 1, xf);
      if (o.headless) {
        const s0 = cam.toScreen(c.x, c.y), spin = (Math.floor(this.vt / RADAR_SPIN_MS) + e.id * 5) % RADAR_FRAMES, ho = { dmg: o.dmg };
        this.blit(radarHeadKey(spin, ho), RADAR_HEAD_BOX, (x) => paintRadarHead(x, spin, ho), this.device({ x: s0.x + RADAR_MAST.x * cam.zoom, y: s0.y + RADAR_MAST.y * cam.zoom }), 1, 1, xf);
      }
      if (def.farm && e.complete && !remembered && farmFlooded(g, e) && (!def.work || (def.work.flooded ?? 0) < 1)) this.floodOverlay(e);   // campo alagado pela cheia (o pesqueiro rende mais nela)
      if (e.type === 'quay' && e.complete && !paintedBuildingReady('quay',st.arch)) {
        // Barco de junco balançando junto ao cais — só enquanto atracado (em viagem, ele é a
        // própria unidade na água); um cais rival fora de vista mostra o barco de sempre.
        const boat = e.boatId ? g.s.entities.get(e.boatId) : null;
        // O cais pintado fica livre; embarcações reais continuam no desenho das unidades.
        if ((!boat || boat.dead || remembered) && st.arch === 'industrial') {   // capítulo 5: a barcaça atracada, sem o cavalo
          const an = industrialAnchors('quay', e.size).boat, q0 = cam.toScreen(c.x, c.y);
          const bo = { dir: 1, side: 0, frame: 0, moving: false, color: st.color, cargo: null, held: o.tradeBlocked };
          this.blit(bargeKey(bo), BARGE_BOX, (x) => paintBarge(x, bo), this.device({ x: q0.x + an.x * cam.zoom, y: q0.y + an.y * cam.zoom }), 1, remembered ? 0.65 : 1, xf);
        } else if ((!boat || boat.dead || remembered) && !['coast','feitoria'].includes(st.arch)) {
          const an = buildingAnchors(e.type, e.size).boat, z = cam.zoom;
          const bob = Math.sin(this.vt / 900 + e.id) * 1.4, tiltK = Math.sin(this.vt / 1300 + e.id) * 0.015;
          const bp = this.device({ x: cam.toScreen(c.x, c.y).x + an.x * z, y: cam.toScreen(c.x, c.y).y + (an.y + bob) * z });
          const bo = { tradeBlocked: o.tradeBlocked, cargo: 'food', color: null,dir:0,frame:0,moving:false };
          this.blit(boatKey(bo), BOAT_BOX, (x) => paintBoat(x, bo), bp, 1, remembered ? 0.65 : 1, { ...(xf || {}), shear: tiltK });
        }
      }
      return;
    }
    // Capítulo 3: camelos e pirogas (mercadores da rede e portadores do jogador).
    const artKind = g.data.units[e.type].art;
    if (artKind === 'camel') {
      const T = e.net || e.trade || {};
      const cargo = e.net ? e.net.cargo : T.cargo ? Object.keys(T.cargo)[0] : null;
      const sp0 = cam.toScreen(c.x, c.y), bp = this.device({ x: sp0.x, y: sp0.y }), an = this.animState(e, c, view);
      const moving = !T.held && !T.waiting;
      const co = { held: !!T.held, waiting: !!T.waiting, cargo, color: e.net ? null : st.color, shape: e.net ? null : st.shape, dye:e.net?null:st.dye, dir: an.dir, frame: moving ? Math.floor(an.dist / .85 * 8) % 8 : 1 };
      this.blit(camelKey(co), CAMEL_BOX, (x) => paintCamel(x, co), bp, 1, 1, xf);
      return;
    }
    if (['prau', 'dhow', 'nau', 'junk'].includes(artKind)) {   // capítulo 4 (render/coast.js)
      const T = e.net || e.trade, cargo = T ? (e.net ? e.net.cargo : T.cargo ? Object.keys(T.cargo)[0] : null) : null;
      const an = this.animState(e, c, view), sp0 = cam.toScreen(c.x, c.y);
      const pose=dhowPose(g,e,an,this.vt);
      const bob = Math.sin(this.vt / 900 + e.id) * (pose?.wake?1.1:.45), tilt = Math.sin(this.vt / 1300 + e.id) * 0.012+(pose?.hit||0)*.025;
      const passengerIds=(e.cargo||[]).filter(id=>!this.effects.some(f=>f.type==='transport'&&f.boarding&&f.id===id&&this.vt-f.t0<500));
      const so = { kind: artKind, dir: an.dir, color: e.net ? null : st.color, cross: artKind === 'nau' && p.faction === 'portugal', cargo, held: !!(T && T.held), wake: !!(e.path && e.path.length) || (e.net && !e.net.wait && !e.net.held), troops: passengerIds.length, passengers:passengerIds.map(id=>g.s.entities.get(id)?.type||'spearman'),faction:st.faction,dye:st.dye, ...pose };
      this.blit(shipKey(so), SHIP_BOX, (x) => paintShip(x, {...so,wake:false}), this.device({ x: sp0.x, y: sp0.y + bob*cam.zoom }), 1, 1, { ...(xf || {}), shear: tilt });
      if(pose){const x=this.ctx;x.save();x.setTransform(this.dpr,0,0,this.dpr,0,0);x.translate(sp0.x,sp0.y+bob*cam.zoom);x.scale(cam.zoom,cam.zoom);paintDhowFeedback(x,so,this.vt,view.selection?.has(e.id));x.restore();}
      return;
    }
    if (artKind === 'pirogue' && (e.net || e.trade)) {
      const T = e.net || e.trade, cargo = e.net ? e.net.cargo : T.cargo ? Object.keys(T.cargo)[0] : null;
      const bob = Math.sin(this.vt / 900 + e.id) * 1.2, sp0 = cam.toScreen(c.x, c.y), bp = this.device({ x: sp0.x, y: sp0.y + bob });
      const boatAnim=this.animState(e,c,view);const co = { held: !!T.held, cargo, color: e.net ? null : st.color, dir:boatAnim.dir,frame:T.held?0:Math.floor(this.vt/350)%2 };
      this.blit(pirogueKey(co), PIROGUE_BOX, (x) => paintPirogue(x, co), bp, 1, 1, xf);
      return;
    }
    // Capítulo 5 (render/industrial.js): a locomotiva nos trilhos, com a fumaça; a barcaça do canal com o
    // cavalo na margem; a carroça. As 8 direções são desenhadas, sem espelho.
    if (artKind === 'locomotive' || artKind === 'barge' || artKind === 'cart') {
      const T = e.trade || e.net || {}, an = this.animState(e, c, view), sp0 = cam.toScreen(c.x, c.y);
      if (an.dist !== an.lastDist) { an.lastDist = an.dist; an.movedAt = this.vt; }
      const moving = !T.held && !T.waiting && this.vt - (an.movedAt ?? -1e9) < 450;
      const cargo = e.net ? e.net.cargo : T.cargo ? Object.keys(T.cargo)[0] || null : null;
      if (artKind === 'locomotive') {
        const lo = { dir: an.dir, frame: Math.floor(an.dist / 0.3) % 4, color: st.color, cargo, held: !!T.held, damage:trainDamageLevel(e.hp,g.data.units[e.type].hp) };
        const cars=trainPoses(c,T,an.dir);
        const ctx=this.ctx;ctx.save();ctx.setTransform(this.dpr,0,0,this.dpr,0,0);ctx.strokeStyle='#302820';ctx.lineWidth=1.2*cam.zoom;
        for(let i=1;i<cars.length;i++){
          const a=trainSocket(cars[i-1],false),b=trainSocket(cars[i],true),p=cam.toScreen(a.x,a.y),q=cam.toScreen(b.x,b.y);
          ctx.beginPath();ctx.moveTo(p.x,p.y-4.4*TRAIN_SCALE*cam.zoom);ctx.lineTo(q.x,q.y-4.4*TRAIN_SCALE*cam.zoom);ctx.stroke();
        }ctx.restore();
        for(const car of [...cars].sort((a,b)=>a.x+a.y-b.x-b.y)){
          const opts={...lo,part:car.part,dir:car.dir};
          this.blit(trainPartKey(opts),TRAIN_PART_BOX,x=>paintTrainPart(x,opts),this.device(cam.toScreen(car.x,car.y)),1,1,xf);
        }
        this.trainSmoke(cam.toScreen(cars[0].x,cars[0].y),cars[0].dir,moving,e.id);
      } else if (artKind === 'barge') {
        const bo = { dir: this.transportDirection(an), side: 0, frame: Math.floor(an.dist / 0.3) % 4, moving, color: st.color, shape:st.shape, cargo, held: !!T.held };
        if(this.towMap!==g.s.map){this.towMap=g.s.map;this.towTracks=new Map();}
        const old=this.towTracks.get(e.id),tow=towPose(g.s.map,c,an.dir,old,view.running?(view.dt||.016):0);
        if(tow)this.towTracks.set(e.id,tow);else this.towTracks.delete(e.id);
        this.waterContact(sp0,{...bo,phase:an.dist/.3});
        const hp=tow?cam.toScreen(tow.x,tow.y):null,ctx=this.ctx,z=cam.zoom;
        if(hp){ctx.save();ctx.setTransform(this.dpr,0,0,this.dpr,0,0);ctx.strokeStyle='rgba(58,45,30,.85)';ctx.lineWidth=Math.max(.7,z*.6);ctx.beginPath();ctx.moveTo(sp0.x,sp0.y-z);ctx.quadraticCurveTo((sp0.x+hp.x)/2,(sp0.y+hp.y)/2-3*z,hp.x,hp.y-13*z);ctx.stroke();ctx.restore();}
        const drawHorse=()=>{if(!hp)return;ctx.save();ctx.setTransform(this.dpr,0,0,this.dpr,0,0);ctx.translate(hp.x,hp.y);ctx.scale(z,z);paintTowHorse(ctx,tow.dir,Math.floor(tow.dist/.16)%4);ctx.restore();};
        if(tow&&tow.x+tow.y<c.x+c.y)drawHorse();
        this.blit(bargeKey(bo), BARGE_BOX, (x) => paintBarge(x, bo), this.device(sp0), 1, 1, xf);
        if(tow&&tow.x+tow.y>=c.x+c.y)drawHorse();
      } else {
        const co = { dir: this.transportDirection(an), frame: moving ? Math.floor(an.dist / 0.22) % 8 : 0, color: st.color, shape:st.shape, cargo, held: !!T.held, waiting: !!T.waiting };
        this.blit(cartKey(co), CART_BOX, (x) => paintCart(x, co), this.device(sp0), 1, 1, xf);
      }
      return;
    }
    if (artKind === 'cannon') {
      const an = this.animState(e, c, view), sp0 = cam.toScreen(c.x, c.y), age = e.atkT != null ? g.s.tick - e.atkT : 99;
      const target=e.order?.target?g.s.entities.get(e.order.target):null;
      if(target&&!e.path&&age>=0&&age<g.data.units[e.type].cooldown*10){const tc=center(target);an.dir=dirFromDelta(tc.x-c.x,tc.y-c.y);}
      const shotAge=age-g.data.units[e.type].shot.release,cycle=cannonCombatPose(age,g.data.units[e.type].shot.release,g.data.units[e.type].cooldown*10);
      const co = { ...st, moving:!!e.path?.length, walkFrame:Math.floor(an.dist/.76*4)%4, servicing:cycle?.anim==='reload', serviceFrame:cycle?.frame||0, dmg:e.hp<g.data.units[e.type].hp*.5, dir: an.dir, recoil: shotAge >= 0 && shotAge < 4 ? 4 - shotAge : 0, color: st.color, shape: st.shape };
      this.blit(cannonKey(co), CANNON_BOX, (x) => paintCannon(x, co), this.device(sp0), 1, 1, xf);
      return;
    }
    if (artKind === 'armoredCar' || artKind === 'truck') {
      const an = this.animState(e, c, view), sp0 = cam.toScreen(c.x, c.y), age = e.atkT != null ? g.s.tick - e.atkT : 99;
      const moving = !!(e.path && e.path.length);
      const target=e.order?.target?g.s.entities.get(e.order.target):null;
      if(target&&!moving&&artKind==='armoredCar'&&age>=0&&age<8){const tc=center(target);an.dir=dirFromDelta(tc.x-c.x,tc.y-c.y);}
      const co = { ...st, integrity:e.hp/g.data.units[e.type].hp, compact:!this.settings.fullMarkers&&!view.selection?.has(e.id)&&e.id!==this.hoverId, dmg:e.hp<g.data.units[e.type].hp*.5, dir: this.transportDirection(an), moving, frame: moving ? Math.floor(an.dist / 0.3) % 4 : 0, fire: artKind === 'armoredCar' && weaponFlash(age,g.data.units[e.type].shot.release), load: !!(e.cargo && e.cargo.length), color: st.color, shape: st.shape };   // parado desde que saiu, de três quartos: de frente, o carro parece uma torre
      const turn=vehicleTurn(an,co.dir,this.vt),paint=artKind==='truck'?paintTruck:paintArmoredCar,key=artKind==='truck'?truckKey:armoredCarKey;
      if(turn.mix<1){const old={...co,dir:turn.previous};this.blit(key(old),MOTOR_BOX,x=>paint(x,old),this.device(sp0),1,1-turn.mix,xf);}
      if(turn.mix>0)this.blit(key(co),MOTOR_BOX,x=>paint(x,co),this.device(sp0),1,turn.mix,xf);
      return;
    }
    if (artKind === 'tank') {   // era 8 (rodada 41): desenhado por código (render/greatwar.js); as sapatas correm ao andar
      const an = this.animState(e, c, view), sp0 = cam.toScreen(c.x, c.y), age = e.atkT != null ? g.s.tick - e.atkT : 99;
      const moving = !!(e.path && e.path.length);
      const target=g.s.entities.get(e.order?.targetId??e.order?.target);if(target&&age>=0&&age<g.data.units[e.type].cooldown*10){const q=center(target);an.dir=dirFromDelta(q.x-c.x,q.y-c.y);}
      const release=g.data.units[e.type].shot.release,co={...st,integrity:e.hp/g.data.units[e.type].hp,dir:an.dir??1,moving,frame:moving?Math.floor(an.dist/.25)%4:0,fire:weaponFlash(age,release)};
      const turn=vehicleTurn(an,co.dir,this.vt);if(turn.mix<1){const old={...co,dir:turn.previous};this.blit(tankKey(old),TANK_BOX,x=>paintTank(x,old),this.device(sp0),1,1-turn.mix,xf);}if(turn.mix>0)this.blit(tankKey(co),TANK_BOX,x=>paintTank(x,co),this.device(sp0),1,turn.mix,xf);
      return;
    }
    if (artKind === 'fighter' || artKind === 'bomber' || artKind === 'airship') {   // era 8: no ar, com a sombra no chão; balança de leve
      const an = this.animState(e, c, view), sp0 = cam.toScreen(c.x, c.y), z = cam.zoom, age = e.atkT != null ? g.s.tick - e.atkT : 99;
      const sh = AIR_SHADOW[artKind], alt = AIR_ALT[artKind] + Math.sin(this.vt / 700 + e.id) * 1.6, ctx = this.ctx;
      ctx.save(); ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      ctx.fillStyle = 'rgba(20,18,12,0.2)'; ctx.beginPath(); ctx.ellipse(sp0.x, sp0.y, sh[0] * z, sh[1] * z, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      const release=g.data.units[e.type].shot.release,co={...st,integrity:e.hp/g.data.units[e.type].hp,dir:an.dir??1,frame:artKind==='airship'?0:Math.floor(this.vt/70)%2,fire:artKind==='fighter'&&weaponFlash(age,release)};
      const turn=vehicleTurn(an,co.dir,this.vt),bank=artKind==='airship'?0:Math.sin(turn.mix*Math.PI)*.045,tx={...(xf||{}),rot:bank},ap=this.device({x:sp0.x,y:sp0.y-alt*z});
      if(turn.mix<1){const old={...co,dir:turn.previous};this.blit(airKey(artKind,old),AIR_BOX,x=>paintAircraft(x,artKind,old),ap,1,1-turn.mix,tx);}if(turn.mix>0)this.blit(airKey(artKind,co),AIR_BOX,x=>paintAircraft(x,artKind,co),ap,1,turn.mix,tx);
      return;
    }
    // Era 9 (rodada 43; render/aviation.js): o caça monoplano, o bombardeiro pesado e o avião de transporte, no ar como os
    // da era 8, com a sombra no chão; balançam de leve e inclinam na curva.
    if (AVIATION_AIR.includes(artKind)) {
      const def = g.data.units[e.type], an = this.animState(e, c, view), sp0 = cam.toScreen(c.x, c.y), z = cam.zoom, age = e.atkT != null ? g.s.tick - e.atkT : 99;
      const alt = AVIATION_ALT[artKind] + Math.sin(this.vt / 700 + e.id) * 1.6, ctx = this.ctx;
      ctx.save(); ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      aircraftShadow(ctx,sp0,artKind,an.dir??1,z);
      ctx.restore();
      const co = { ...st, compact:!this.settings.fullMarkers&&!view.selection?.has(e.id)&&e.id!==this.hoverId, integrity: e.hp / def.hp, dir: an.dir ?? 1, frame: Math.floor(this.vt / 60) % 2, fire: !!def.shot && weaponFlash(age, def.shot.release), deploying:artKind==='transportPlane'&&this.effects.some(f=>f.type==='transport'&&!f.boarding&&this.vt-f.t0<500&&Math.hypot(f.x-c.x,f.y-c.y)<4) };
      const turn = vehicleTurn(an, co.dir, this.vt), tx = { ...(xf || {}), rot: Math.sin(turn.mix * Math.PI) * 0.045 }, ap = this.device({ x: sp0.x, y: sp0.y - alt * z });
      co.banking=turn.mix<1;
      if (turn.mix < 1) { const old = { ...co, dir: turn.previous }; this.blit(aviationAirKey(artKind, old), PLANE_BOX, (x) => paintAviationAir(x, artKind, old), ap, 1, 1 - turn.mix, tx); }
      if (turn.mix > 0) this.blit(aviationAirKey(artKind, co), PLANE_BOX, (x) => paintAviationAir(x, artKind, co), ap, 1, turn.mix, tx);
      return;
    }
    // Era 9: o tanque médio, com a torre virada para o alvo; o canhão antiaéreo, com os canos para o avião que persegue; o
    // lança-foguetes, que vira o caminhão para o alvo e mostra os trilhos vazios até recarregar.
    if (AVIATION_VEHICLES.includes(artKind)) {
      const def = g.data.units[e.type], an = this.animState(e, c, view), sp0 = cam.toScreen(c.x, c.y), age = e.atkT != null ? g.s.tick - e.atkT : 99;
      const moving = !!(e.path && e.path.length), release = def.shot?.release ?? 1, cd = (def.cooldown || 1) * 10;
      const target = g.s.entities.get(e.order?.target ?? e.order?.targetId), q = target ? center(target) : null;
      const aim = q && (e.order?.type === 'attack' || (age >= 0 && age < cd + 20)) ? dirFromDelta(q.x - c.x, q.y - c.y) : null;
      if (aim != null && artKind === 'rocketLauncher' && !moving) an.dir = aim;
      const co = { ...st, compact:!this.settings.fullMarkers&&!view.selection?.has(e.id)&&e.id!==this.hoverId, integrity: e.hp / def.hp, dir: an.dir ?? 1, moving, frame: moving ? Math.floor(an.dist / 0.25) % 4 : 0, fire: weaponFlash(age, release), loaded: artKind !== 'rocketLauncher' || !(age >= release && age < cd * 0.75) };   // só o lança-foguetes mostra os trilhos vazios
      co.aim = aim ?? co.dir;
      const turn = vehicleTurn(an, co.dir, this.vt);
      if (turn.mix < 1) { const old = { ...co, dir: turn.previous, aim: aim ?? turn.previous }; this.blit(vehicleKey(artKind, old), VEHICLE_BOX, (x) => paintVehicle(x, artKind, old), this.device(sp0), 1, 1 - turn.mix, xf); }
      if (turn.mix > 0) this.blit(vehicleKey(artKind, co), VEHICLE_BOX, (x) => paintVehicle(x, artKind, co), this.device(sp0), 1, turn.mix, xf);
      return;
    }
    // Era 9: o porta-aviões na água, balançando devagar, com os aviões a bordo estacionados no convés.
    if (artKind === 'carrier') {
      const def = g.data.units[e.type], an = this.animState(e, c, view), sp0 = cam.toScreen(c.x, c.y), frac = e.hp / def.hp;
      const bob = Math.sin(this.vt / 1100 + e.id) * 0.7, tilt = Math.sin(this.vt / 1500 + e.id) * 0.006;
      const planes = (e.cargo || []).filter((id) => !this.effects.some((f) => f.type === 'transport' && f.boarding && f.id === id && this.vt - f.t0 < 500)).length;
      const co = { ...st, dir: this.transportDirection(an), planes, wake: !!(e.path && e.path.length), dmg: frac < 0.3 ? 2 : frac < 0.6 ? 1 : 0 };
      this.blit(carrierKey(co), CARRIER_BOX, (x) => paintCarrier(x, co), this.device({ x: sp0.x, y: sp0.y + bob * cam.zoom }), 1, 1, { ...(xf || {}), shear: tilt });
      (this.carrierSeen ||= new Map()).set(e.id, { x: c.x, y: c.y, dir: co.dir, owner: e.owner, color: st.color, shape: st.shape, at: this.t });
      return;
    }
    // Era 10 (rodada 44; render/coldwar.js): o caça a jato, mais alto que os aviões da era 9, e os dois helicópteros, bem
    // mais baixos, que pairam balançando devagar, com o rotor girando em quatro quadros e a poeira do rotor no chão; o de
    // ataque vira para o alvo enquanto atira, parado no ar. A sombra no chão vai à parte, como a dos aviões.
    if (COLDWAR_AIR.includes(artKind)) {
      const def = g.data.units[e.type], an = this.animState(e, c, view), sp0 = cam.toScreen(c.x, c.y), z = cam.zoom, age = e.atkT != null ? g.s.tick - e.atkT : Infinity;
      const heli = artKind !== 'jetFighter', moving = !!(e.path && e.path.length), cd = (def.cooldown || 1) * 10;
      const target = heli && def.shot ? g.s.entities.get(e.order?.target ?? e.order?.targetId) : null;
      if (target && !moving && age >= 0 && age < cd + 10) { const q = center(target); an.dir = dirFromDelta(q.x - c.x, q.y - c.y); }
      const sh = COLDWAR_SHADOW[artKind], alt = COLDWAR_ALT[artKind] + Math.sin(this.vt / (heli ? 950 : 700) + e.id) * (heli ? 2.4 : 1.6), ctx = this.ctx;
      ctx.save(); ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      ctx.fillStyle = 'rgba(20,18,12,0.2)'; ctx.beginPath(); ctx.ellipse(sp0.x, sp0.y, sh[0] * z, sh[1] * z, 0, 0, Math.PI * 2); ctx.fill();
      if (heli && !moving) { const ph = (this.vt / 650 + e.id * 0.37) % 1; ctx.strokeStyle = `rgba(214,204,170,${(0.3 * (1 - ph)).toFixed(3)})`; ctx.lineWidth = Math.max(1, 1.1 * z); ctx.beginPath(); ctx.ellipse(sp0.x, sp0.y, (sh[0] + ph * 12) * z, (sh[1] + ph * 5) * z, 0, 0, Math.PI * 2); ctx.stroke(); }
      ctx.restore();
      const co = { ...st, compact:!this.settings.fullMarkers&&!view.selection?.has(e.id)&&e.id!==this.hoverId, integrity: e.hp / def.hp, dir: an.dir ?? 1, frame: heli ? Math.floor(this.vt / 40) % ROTOR_FRAMES : Math.floor(this.vt / 60) % 2, moving: heli && moving, fire: !!def.shot && weaponFlash(age, def.shot.release) };
      const turn = vehicleTurn(an, co.dir, this.vt), tx = { ...(xf || {}), rot: heli ? 0 : Math.sin(turn.mix * Math.PI) * 0.045 }, ap = this.device({ x: sp0.x, y: sp0.y - alt * z }), box = COLD_AIR_BOX[artKind];
      if (turn.mix < 1) { const old = { ...co, dir: turn.previous }; this.blit(coldAirKey(artKind, old), box, (x) => paintColdAir(x, artKind, old), ap, 1, 1 - turn.mix, tx); }
      if (turn.mix > 0) this.blit(coldAirKey(artKind, co), box, (x) => paintColdAir(x, artKind, co), ap, 1, turn.mix, tx);
      return;
    }
    // Era 10: o carro de combate, com a torre virada para o alvo; a bateria antiaérea, que gira e ergue os trilhos para o
    // avião e mostra um míssil a menos logo depois do tiro; o lança-mísseis, que vira para o alvo, ergue o míssil até ficar
    // de pé antes do tiro (o braço sobe no estado do desenho, an.erect) e fica sem ele enquanto recarrega.
    if (COLDWAR_VEHICLES.includes(artKind)) {
      const def = g.data.units[e.type], an = this.animState(e, c, view), sp0 = cam.toScreen(c.x, c.y), age = e.atkT != null ? g.s.tick - e.atkT : Infinity;
      const moving = !!(e.path && e.path.length), release = def.shot?.release ?? 1, cd = (def.cooldown || 1) * 10;
      const target = g.s.entities.get(e.order?.target ?? e.order?.targetId), q = target ? center(target) : null;
      const engaged = !!q && (e.order?.type === 'attack' || (age >= 0 && age < cd + 20));
      const aim = engaged ? dirFromDelta(q.x - c.x, q.y - c.y) : null;
      if (aim != null && artKind === 'missileLauncher' && !moving) an.dir = aim;
      const co = { ...st, compact:!this.settings.fullMarkers&&!view.selection?.has(e.id)&&e.id!==this.hoverId, integrity: e.hp / def.hp, dir: an.dir ?? 1, moving, frame: moving ? Math.floor(an.dist / 0.25) % 4 : 0, fire: weaponFlash(age, release) };
      co.aim = aim ?? co.dir;
      if (artKind === 'samBattery') { co.raised = engaged && !moving; co.loaded = !(age >= release && age < cd * 0.75); }
      if (artKind === 'missileLauncher') {
        const fired = age >= release && age < cd * 0.85, dt = view.running ? view.dt || 0 : 0, want = !fired && engaged && !moving ? 1 : 0, rate = age >= 0 && age < release ? 4 : 1.1;
        if (an.erect == null) an.erect = want;
        an.erect += Math.max(-rate * dt, Math.min(rate * dt, want - an.erect));
        if (age >= 0 && age < release) an.erect = Math.max(an.erect, Math.min(1, (age + (view.alpha || 0)) / release));   // o tiro nunca sai antes de o míssil ficar de pé
        co.erect = Math.round(an.erect * 4); co.missile = !fired;
      }
      const turn = vehicleTurn(an, co.dir, this.vt);
      if (turn.mix < 1) { const old = { ...co, dir: turn.previous, aim: aim ?? turn.previous }; this.blit(coldVehicleKey(artKind, old), COLD_VEHICLE_BOX, (x) => paintColdVehicle(x, artKind, old), this.device(sp0), 1, 1 - turn.mix, xf); }
      if (turn.mix > 0) this.blit(coldVehicleKey(artKind, co), COLD_VEHICLE_BOX, (x) => paintColdVehicle(x, artKind, co), this.device(sp0), 1, turn.mix, xf);
      return;
    }
    // Era 10: a fragata e o submarino na água, balançando devagar, com a esteira ao andar. O submarino vai quase todo sob a
    // água: o dono e os aliados o veem meio apagado; o inimigo só o vê detectado (isVisible), e um pouco mais nítido.
    if (COLDWAR_SHIPS.includes(artKind)) {
      const def = g.data.units[e.type], an = this.animState(e, c, view), sp0 = cam.toScreen(c.x, c.y), frac = e.hp / def.hp, sub = artKind === 'submarine', age = e.atkT != null ? g.s.tick - e.atkT : Infinity;
      const bob = Math.sin(this.vt / 1050 + e.id) * (sub ? 0.35 : 0.6), tilt = Math.sin(this.vt / 1450 + e.id) * (sub ? 0.003 : 0.006);
      const co = { ...st, compact:!this.settings.fullMarkers&&!view.selection?.has(e.id)&&e.id!==this.hoverId, dir: this.transportDirection(an), wake: !!(e.path && e.path.length), dmg: frac < 0.3 ? 2 : frac < 0.6 ? 1 : 0, fire: !!def.shot && weaponFlash(age, def.shot.release) };
      const alpha = sub ? (view.pid == null || e.owner === view.pid || !hostile(g, view.pid, e.owner) ? 0.62 : 0.9) : 1;
      this.blit(navyKey(artKind, co), NAVY_BOX[artKind], (x) => paintNavy(x, artKind, co), this.device({ x: sp0.x, y: sp0.y + bob * cam.zoom }), 1, alpha, { ...(xf || {}), shear: tilt });
      (this.carrierSeen ||= new Map()).set(e.id, { x: c.x, y: c.y, dir: co.dir, owner: e.owner, color: st.color, shape: st.shape, at: this.t, art: artKind });
      return;
    }
    if (g.data.units[e.type].class === 'caravan') {
      // Caravana de burros em viagem (core/trade.js): a carga nos alforjes e a flâmula do dono;
      // × quando retida, … quando parada por caminho fechado.
      const T = e.trade || {};
      const sp0 = cam.toScreen(c.x, c.y);
      const bp = this.device({ x: sp0.x, y: sp0.y });
      const cargo = T.cargo ? Object.keys(T.cargo)[0] : null;
      const an = this.animState(e,c,view);
      const moving = !T.held && !T.waiting && (T.state==='out'||T.state==='back');
      const co = { held: !!T.held, waiting: !!T.waiting, cargo, color: st.color, shape:st.shape,
        dir:an.dir, walking:moving, frame:moving?Math.floor(an.dist/.85*8)%8:1 };
      this.blit(caravanKey(co), CARAVAN_BOX, (x) => paintCaravan(x, co), bp, regionalReady('trade-caravan')||hasExpansion('caravan')?1:e.face || 1, 1, xf);
      return;
    }
    if (g.data.units[e.type].class === 'boat') {
      // Barco em viagem: balança na água, com a carga a bordo e a flâmula do dono; × quando retido.
      const T = e.trade || {};
      const bob = Math.sin(this.vt / 900 + e.id) * 1.4, tiltK = Math.sin(this.vt / 1300 + e.id) * 0.015;
      const anBoat=this.animState(e,c,view),moving=!T.held&&!T.waiting&&(T.state==='out'||T.state==='back');
      const sp0 = cam.toScreen(c.x, c.y);
      const bp = this.device({ x: sp0.x, y: sp0.y + bob * cam.zoom });
      const cargo = T.cargo ? Object.keys(T.cargo)[0] : null;
      const bo = { ...st,tradeBlocked: !!T.held, cargo,dir:this.transportDirection(anBoat),frame:moving?Math.floor(anBoat.dist/.09)%8:0,moving,dmg:e.hp<g.data.units[e.type].hp*.5 };
      this.waterContact(sp0,{...bo,phase:anBoat.dist/.18,rowing:true,length:34});
      this.blit(boatKey(bo), BOAT_BOX, (x) => paintBoat(x, bo), bp, regionalReady('reed-boat')?1:e.face || 1, 1, { ...(xf || {}), shear: tiltK });
      return;
    }
    if (g.data.units[e.type].class === 'siege') {
      // Escada e torre (core/systems.js, updateScale): carregada ou rolando, o quadro segue a distância
      // andada; encostada, a ponta aponta para o tramo (c é o pé; e.x, e.y é o centro do tile do muro).
      const anE = this.animState(e, c, view), tower = e.type === 'siegeTower', up = !!e.lean;
      const eo = { color: st.color, shape: st.shape, up, faction: st.faction, dye: st.dye, arch: st.arch,dmg:e.hp<g.data.units[e.type].hp*.5, dir: up?dirFromDelta(e.x-c.x,e.y-c.y):this.transportDirection(anE), moving: !!e.path, frame: e.path ? Math.floor(anE.dist / (tower ? (0.88/7) : 0.7)) % (tower?7:4) : 0,
        dx: up ? Math.round(((e.x - c.x) - (e.y - c.y)) * TW / 2) : 0, dy: up ? Math.round(((e.x - c.x) + (e.y - c.y)) * TH / 2) : 0 };
      this.blit(tower ? towerKey(eo) : ladderKey(eo), tower ? TOWER_BOX : LADDER_BOX, (x) => (tower ? paintTower : paintLadder)(x, eo), this.device(cam.toScreen(c.x, c.y)), tower || up ? 1 : e.face || 1, 1, xf);
      return;
    }
    const sp0 = cam.toScreen(c.x, c.y);
    if (climbing(g.s.map, e, c)) sp0.y -= WALL_H.wall * cam.zoom * Math.max(0, 1 - 2 * Math.hypot(c.x - Math.floor(c.x) - 0.5, c.y - Math.floor(c.y) - 0.5));   // no alto do muro, no meio do tile
    const an = this.animState(e, c, view);
    const melee=hasMeleePresentation(e.type),combat=melee?meleeCombat(g,e,an,this.vt):null;
    const o = e.order;
    const target = o && o.target ? g.s.entities.get(o.target) : null;
    const wood = woodStage(g,e),construction=constructionStage(g,e),food=foodStage(g,e),clay=clayStage(g,e),repair=repairStage(g,e);
    const walking = !!e.path || !!this.woodDocks?.get(e.id)?.moving, working = repair ? repair==='work' : clay ? clay==='work' : food ? food==='work' : construction ? construction==='work' : wood ? wood==='cut' : !!e.order && e.workT !== undefined && g.s.tick - e.workT >= 0 && g.s.tick - e.workT < 3, attacking = melee?combat?.frame!=null:(!shooter(e.type)||!walking)&&e.atkT !== undefined && g.s.tick - e.atkT >= 0 && g.s.tick - e.atkT < (shooter(e.type)?(g.data.units[e.type].shot?.impact??6)+1:4);
    if ((!e.path && (wood==='cut'||construction==='work'||food==='work'||clay==='work'||repair==='work') || !walking && (working || attacking)) && target) {
      // de frente para o alvo (salvo dentro da própria fazenda)
      const inside = target.kind === 'building' && c.x >= target.x && c.x < target.x + target.size && c.y >= target.y && c.y < target.y + target.size;
      if (!inside) { const tc = center(target); an.dir = dirFromDelta(tc.x - c.x, tc.y - c.y); an.ax = an.ay = 0; }
    }
    if(!working||walking)an.workKey=null;
    const theta = an.dir * Math.PI / 4;
    const workerFrame=e.type==='worker'?walkPose(an,an.dist,e.carry?.amt>.5):(e.type==='spearman'||e.type==='horseman')?infantryWalkPose(an,e.type==='horseman'?an.dist*.76/1.15:an.dist):e.type==='wagon'?wagonWalkPose(an,an.dist):0;
    let anim = 'idle', frame = 0;
    if (e.type === 'wagon' && !attacking) {
      if(!walking && (st.faction==='lagash'||st.faction==='umma')) frame=Math.floor((this.vt+e.id*97)/650)%3;
      if (walking) { anim = 'walk'; frame = workerFrame; }
    } else if (attacking && melee) {
      anim='attack';frame=combat.frame;
    } else if (attacking) {
      if (an.atkT !== e.atkT) {
        an.atkT = e.atkT; an.atk0 = this.vt;
        // faísca no alvo quando a lança chega (quadro 3)
        if (target && !shooter(e.type)) { const tc = center(target); this.effects.push({ type: 'hit', x: tc.x, y: tc.y, t0: this.vt + STRIKE.axe * ATTACK_FRAME_MS, unit: target.kind === 'unit', dir: an.dir }); }
      }
      anim = 'attack'; frame = shooter(e.type) ? Math.min(5,Math.max(0,g.s.tick-e.atkT)) : Math.min(FRAMES.attack - 1, Math.floor((this.vt - an.atk0) / ATTACK_FRAME_MS));
    } else if (walking) {
      const stride = (e.type==='arquebusier'||e.type==='rifleman'||e.type==='machineGun'||e.type==='gasMortar'?.76:STRIDE[e.type]||.76) * (e.carry?.amt > .5 ? .82 : 1);
      anim = 'walk';
      frame = melee?workerFrame:(Math.floor(an.dist / stride * FRAMES.walk) + e.id % FRAMES.walk) % FRAMES.walk;
    } else if (working) {
      anim = 'work'; frame = Math.floor((this.vt + e.id * 97) / WORK_FRAME_MS) % FRAMES.work;
      const tool = this.toolFor(e, target) || 'hoe';
      const pose=(tool==='axe'||tool==='mallet'&&construction==='work'||food==='work'||clay==='work'||repair==='work')?workPose(an,`${target?.id}:${tool}`,this.vt,WORK_FRAME_MS):null;
      if(pose)frame=pose.frame;
      if ((pose?pose.impact:frame === STRIKE[tool] && an.workF !== frame) && !(food && ['pasture','fishery'].includes(target?.type))) {
        // a ferramenta bate: lascas (machado), poeira (enxada, maço) na ponta
        const reach = (tool === 'axe' ? 15 : 14)*WORKER_SCALE, h = (tool === 'axe' ? -3 : tool === 'mallet' ? -12 : -2)*WORKER_SCALE;
        this.addEffect(clay ? 'clayChips' : food ? 'harvest' : tool === 'axe' ? 'chips' : 'dust', c.x, c.y, { ox: Math.cos(theta) * reach, oy: Math.sin(theta) * reach * 0.5 + h });
        if((tool==='axe'||tool==='mallet'&&construction==='work'||food==='work'||clay==='work'||repair==='work') && view.running){
          this.workSounds ||= [];
          if(this.workSounds.length<16)this.workSounds.push({x:c.x,y:c.y,t:this.vt,material:repair==='work'&&target?buildingMaterial(g,target.type,target.owner):null,cue:repair==='work'?'repairWork':tool==='axe'?'woodWork':food==='work'?'harvestWork':clay==='work'?'clayWork':'buildWork'});
        }
      }
      an.workF = frame;
    } else {
      // parada: respira; de vez em quando olha em volta
      if (this.vt >= an.lookNext) { an.look0 = this.vt; an.lookNext = this.vt + 6000 + (e.id % 5) * 1300; }
      if (this.vt - an.look0 < FRAMES.look * LOOK_FRAME_MS) { anim = 'look'; frame = Math.floor((this.vt - an.look0) / LOOK_FRAME_MS); }
      else frame = Math.floor((this.vt + e.id * 97) / 900) % FRAMES.idle;
    }
    // O ciclo do arcabuz acompanha o disparo real e todo o tempo de recarga.
    if((e.type==='rifleman'||e.type==='machineGun'||e.type==='gasMortar'||e.type==='bazooka'||e.type==='atgm')&&!walking){   // era 9: a bazuca aponta, atira e recarrega no mesmo relógio; era 10: o míssil anticarro, ajoelhado
      const age=e.atkT==null?Infinity:g.s.tick-e.atkT+(view.running?(view.alpha||0):0),def=g.data.units[e.type];
      const pose=modernCombatPose(age,def.shot.release,def.cooldown*10);
      if(pose){anim=pose.anim;frame=pose.frame;}
      if(this.vt-(an.damageStart??-1e9)<180){anim='hurt';frame=0;}
    }
    if(e.type==='machineGun'||e.type==='gasMortar'||e.type==='atgm'){
      const age=e.atkT==null?Infinity:g.s.tick-e.atkT+(view.running?(view.alpha||0):0);
      const def=g.data.units[e.type],posture=machinePosture(an,walking,this.vt,age<def.cooldown*10?age:Infinity,def.shot.release);
      if(posture&&anim!=='hurt'&&(posture.anim==='deploy'||!['attack','reload'].includes(anim))){anim=e.type==='atgm'&&walking&&posture.anim==='deploy'?'rise':posture.anim;frame=anim==='rise'?3-posture.frame:posture.frame;}
    }
    const gc=e.type==='arquebusier'?gunCycle(g,e):null;
    if(gc&&!walking){
      if(gc.phase==='fire'){anim='attack';frame=gc.frame;}
      else if(gc.phase==='reload'){anim='reload';frame=gc.frame;}
      else if(gc.phase==='melee'){anim='melee';frame=gc.frame;}
    }
    if(gc&&e.hitT!=null&&g.s.tick-e.hitT>=0&&g.s.tick-e.hitT<2){anim='hurt';frame=0;}
    if(['worker','spearman'].includes(e.type)&&this.vt-(an.damageStart??-1e9)<180&&paintedUnitReady(e.type,{...st,anim:'hurt'})){anim='hurt';frame=0;}
    if(regionalUnitReady(e.type,st)&&this.vt-(an.damageStart??-1e9)<180){anim='hurt';frame=0;}
    // golpe recebido: a figura recua um instante
    if(melee||shooter(e.type)){const kick=hitRecoil(an,this.vt)*(e.type==='wagon'?.55:1);sp0.x+=(an.damageX||0)*kick*cam.zoom;sp0.y+=(an.damageY||0)*kick*cam.zoom;}
    if (!melee && !shooter(e.type) && e.hitT !== undefined && g.s.tick - e.hitT < 2) { sp0.x -= Math.cos(theta) * 1.8 * cam.zoom; sp0.y -= Math.sin(theta) * 0.9 * cam.zoom; }
    if(e.type==='wagon'&&anim==='attack'){const thrust=frame===3?3:frame===4?1.5:frame<3?-.5:0;sp0.x+=Math.cos(theta)*thrust*cam.zoom;sp0.y+=Math.sin(theta)*thrust*.5*cam.zoom;}
    const sp = this.device(sp0);
    const carry = !combat && anim!=='attack' && anim!=='work' && e.carry && e.carry.amt > 0.5 ? e.carry.res : null;
    const compact = e.id!==this.hoverId && !this.settings.fullMarkers && !view.selection.has(e.id) && !this.orderTargets?.has(e.id);
    const fo = { ...st, compact, quietBadge:e.type==='worker'&&compact&&e.owner===view.pid&&!['attack','hurt'].includes(anim), hurt:e.type==='horseman'&&this.vt-(an.damageStart??-1e9)<240, line: e.stance === 'line', bronze: !!p.techs.bronze, anim, frame, carry, tool: anim==='attack'?null:anim === 'work' || !carry ? this.toolFor(e, target) : null };
    // Folha de 8 direções: direção real, sem espelho. Senão, as cinco desenhadas e o espelho.
    const dd = e.type === 'horseman' || (fo.line && hasExpansion(fo.faction==='umma'?'formation-umma':'formation') && anim!=='die') || hasDir(e.type, fo) || e.type==='wagon'&&hasDirectional(e.type,{...fo,anim:'idle'}) ? { d: an.dir, face: 1 } : drawnDir(an.dir);
    fo.dir = dd.d;
    if (e.type === 'wagon') {
      an.poseCurrent=fo;
      this.blit(wagonKey(fo), WAGON_BOX, (x) => paintWagon(x, fo), sp, dd.face, 1, xf, [this.alt({ ...fo, anim: 'idle', frame: 0 }, 'wagon')], an);
    } else {
      const alts = anim === 'idle' ? [] : [this.alt({ ...fo, frame: 0 }, e.type), this.alt({ ...fo, anim: 'idle', frame: 0 }, e.type)];
      // Short pose blend at action boundaries; no new intermediate atlas/cache entries.
      const action=anim+':'+(carry||'')+':'+(e.stance||'');
      if((melee||e.type==='gasMortar')&&an.poseAction!==action){
        an.poseFrom=anim==='attack'?null:an.poseCurrent;an.poseStart=this.vt;an.poseAction=action;
      }
      const k=Math.min(1,Math.max(0,(this.vt-(an.poseStart??-1000))/140));
      const previous=an.poseFrom;
      let blended=false;
      if((melee||e.type==='gasMortar')&&previous&&k<1&&previous.dir===fo.dir){
        const pk=personKey(e.type,previous);
        if(this.sprites.has(pk,this.cam.scale)){
          blended=this.sprites.draw(this.ctx,pk,this.cam.scale,personBox(previous.anim, e.type),()=>{},sp.x,sp.y,dd.face,1-k,xf);
        }
      }
      this.blit(personKey(e.type, fo), personBox(anim, e.type), (x) => paintPerson(x, e.type, fo), sp, dd.face, blended?k:1, xf, alts, an);
      an.poseCurrent=fo;
    }
    if(gc&&e.owner===view.pid&&view.selection.has(e.id))paintGunBadge(this.ctx,sp0,gc,cam.zoom,this.dpr);
  }

  selectedRoutes(g,view) {
    const ctx=this.ctx,cam=this.cam,me=g.s.players[view.pid];let shown=0;
    ctx.save();ctx.setTransform(this.dpr,0,0,this.dpr,0,0);ctx.strokeStyle='rgba(244,226,168,.65)';ctx.lineWidth=1.2;ctx.setLineDash([4,5]);
    for(const id of view.selection||[]) {
      const u=g.s.entities.get(id);
      if(u?.net&&g.s.network){const n=g.s.network,t=u.net,step=n.flows[t.flow]?.route[t.step],l=step&&n.links[step[0]];if(l){ctx.beginPath();let pen=false;for(const i of l.path){if(!view.revealAll&&!me.explored[i]){pen=false;continue;}const p=cam.toScreen(i%g.s.map.w+.5,Math.floor(i/g.s.map.w)+.5);if(pen)ctx.lineTo(p.x,p.y);else ctx.moveTo(p.x,p.y);pen=true;}ctx.stroke();}continue;}
      if(!u||u.owner!==view.pid||!u.path?.length||shown++>=8)continue;
      const c=this.pos(u,view),start=cam.toScreen(c.x,c.y);ctx.beginPath();ctx.moveTo(start.x,start.y);
      let end=null,atDestination=false;
      for(const wp of u.path.slice(u.pathIdx||0,(u.pathIdx||0)+24)) {
        if(!view.revealAll&&!me.explored[Math.floor(wp.y)*g.s.map.w+Math.floor(wp.x)])break;
        end=cam.toScreen(wp.x,wp.y);ctx.lineTo(end.x,end.y);atDestination=wp===u.path.at(-1);
      }
      ctx.stroke();if(end&&atDestination){ctx.setLineDash([]);ctx.beginPath();ctx.ellipse(end.x,end.y,4,2,0,0,Math.PI*2);ctx.stroke();ctx.setLineDash([4,5]);}
    }
    ctx.restore();
  }

  alt(fo, type) {
    return type === 'wagon'
      ? { key: wagonKey(fo), paint: (x) => paintWagon(x, fo) }
      : { key: personKey(type, fo), box: personBox(fo.anim, type), paint: (x) => paintPerson(x, type, fo) };
  }

  // Unidades escondidas atrás de construções aparecem em transparência (como os
  // contornos do Age of Empires), para não sumirem atrás de um templo.
  drawHidden(g, list, view) {
    const cam = this.cam, z = cam.zoom;
    const blds = [];
    for (const it of list) {
      if (!it.e || it.e.kind !== 'building' || it.e.type === 'farm' || g.data.buildings[it.e.type].line) continue;   // a trincheira e o arame não escondem ninguém
      const b = buildingBox(it.e.type, it.e.size), p = cam.toScreen(it.c.x, it.c.y);
      const e=it.e,def=g.data.buildings[e.type],frac=e.hp/(e.city?maxHpOf(g,e):def.hp);
      const options={...this.ownerStyle(g,e.owner),complete:e.complete,progress:e.progress/def.buildTime,dmg:e.complete?(frac<.3?2:frac<.6?1:0):0,cityKind:e.city?.kind,razed:!!e.city?.razed};
      blds.push({ e,options,p,depth: it.depth, x0: p.x + b.x0 * z, x1: p.x + b.x1 * z, y0: p.y + b.y0 * z, y1: p.y + (b.y1 - it.e.size * TH / 2) * z });
    }
    if (!blds.length) return;
    for (const it of list) {
      if (!it.e || it.e.kind !== 'unit' || ['boat', 'caravan', 'siege', 'train', 'air'].includes(g.data.units[it.e.type].class)) continue;   // o trem (capítulo 5) não tem silhueta de pessoa; o avião (era 8) está sempre por cima
      if(!view.selection.has(it.e.id)&&it.e.id!==this.hoverId&&!this.orderTargets?.has(it.e.id))continue;
      const p = cam.toScreen(it.c.x, it.c.y), hx = p.x, hy = p.y - 18 * z;
      let covered = false;
      for (const b of blds) if (b.depth > it.depth && hx > b.x0 && hx < b.x1 && hy > b.y0 && hy < b.y1) {
        const hit=settlementCovers(b.e.type,b.e.size,b.options,(hx-b.p.x)/z,(hy-b.p.y)/z)??paintedBuildingCovers(b.e.type,b.e.size,b.options,(hx-b.p.x)/z,(hy-b.p.y)/z);
        if(hit!==false){covered=true;break;}
      }
      if (!covered) continue;
      const e = it.e, st = this.ownerStyle(g, e.owner), an = this.anim.get(e.id);
      const compact= e.id!==this.hoverId && !this.settings.fullMarkers && !view.selection.has(e.id) && !this.orderTargets?.has(e.id);
      const fo = { ...st, compact:true, line: e.stance === 'line', bronze: !!g.s.players[e.owner].techs.bronze, anim: an?.anim||'idle', frame: an?.frame||0, carry: null, tool: null };
      const art9 = g.data.units[e.type].art, cold = COLDWAR_VEHICLES.includes(art9) ? 'vehicle' : COLDWAR_SHIPS.includes(art9) ? 'ship' : null, machine9 = AVIATION_VEHICLES.includes(art9) || art9 === 'carrier' || !!cold;   // era 9: o contorno do veículo, não de uma pessoa; era 10 também
      const dd = machine9 || hasDir(e.type, fo) ? { d: an ? an.dir : 2, face: 1 } : drawnDir(an ? an.dir : 2);
      fo.dir = dd.d;
      const sp = this.device(p), xf = cam.animating ? { k: cam.display } : null;
      const vo = machine9 ? { ...st, dir: fo.dir, aim: fo.dir, noMarker: true, planes: 0 } : null;
      const box=cold==='vehicle'?COLD_VEHICLE_BOX:cold==='ship'?NAVY_BOX[art9]:machine9?(art9==='carrier'?CARRIER_BOX:VEHICLE_BOX):e.type==='wagon'?WAGON_BOX:personBox(fo.anim,e.type);
      const paint=x=>cold==='vehicle'?paintColdVehicle(x,art9,vo):cold==='ship'?paintNavy(x,art9,vo):machine9?(art9==='carrier'?paintCarrier(x,vo):paintVehicle(x,art9,vo)):e.type==='wagon'?paintWagon(x,fo):paintPerson(x,e.type,fo);
      const key=cold==='vehicle'?coldVehicleKey(art9,vo):cold==='ship'?navyKey(art9,vo):machine9?(art9==='carrier'?carrierKey(vo):vehicleKey(art9,vo)):e.type==='wagon'?wagonKey(fo):personKey(e.type,fo);
      // Só o contorno aparece sobre a fachada; não um personagem opaco no telhado.
      this.blit('hidden-outline:'+key,box,x=>{
       const c=document.createElement('canvas');c.width=box.x1-box.x0;c.height=box.y1-box.y0;
       const mask=c.getContext('2d');mask.translate(-box.x0,-box.y0);paint(mask);
       mask.globalCompositeOperation='source-in';mask.fillStyle=st.color||'#e8d9a1';mask.fillRect(box.x0,box.y0,c.width,c.height);
       for(const [dx,dy] of [[-1,0],[1,0],[0,-1],[0,1]])x.drawImage(c,box.x0+dx,box.y0+dy);
       x.globalCompositeOperation='destination-out';x.drawImage(c,box.x0,box.y0);x.globalCompositeOperation='source-over';
      },sp,dd.face,view.selection.has(e.id)?.8:.48,xf);
    }
  }

  // Chão: unidades caídas (6 quadros de queda, depois deitadas, somem) e ruínas de
  // construções (a construção afunda em 700 ms; o entulho fica e esmaece). ctx em px físicos.
  drawGround(g,view={}) {
    const cam = this.cam, z = cam.zoom;
    for (const f of this.effects) {
      if(f.type==='ancientWreck'){
        if(!view.revealAll&&view.pid!=null&&!g.s.players[view.pid].visible[Math.floor(f.y)*g.s.map.w+Math.floor(f.x)])continue;
        const age=this.vt-f.t0,tower=f.unitType==='siegeTower',duration=tower?5000:1400;
        if(age>=duration||!g.s.players[f.owner])continue;
        const o={...this.ownerStyle(g,f.owner),dir:f.dir,frame:0,dmg:true,destroyed:true,noMarker:true,cargo:null};
        const p=cam.toScreen(f.x,f.y);if(!tower)p.y+=age/duration*10*z;
        const alpha=tower?Math.min(1,(duration-age)/1500):1-age/duration;
        this.blit(tower?towerKey(o):boatKey(o),tower?TOWER_BOX:BOAT_BOX,x=>tower?paintTower(x,o):paintBoat(x,{...o,color:null}),this.device(p),1,alpha);
        continue;
      }
      if (f.type === 'carrierSink') {   // era 9 (rodada 43; render/aviation.js): o porta-aviões desce na água, adernando, e some
        const age = this.vt - f.t0;
        if (age >= EFFECT_MS.carrierSink || (!view.revealAll && view.pid != null && !g.s.players[view.pid]?.visible[Math.floor(f.y) * g.s.map.w + Math.floor(f.x)])) continue;
        const p = cam.toScreen(f.x, f.y), x = this.ctx;
        x.save(); x.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); x.translate(p.x, p.y); x.scale(z, z);
        paintCarrierSink(x, { dir: f.dir, color: f.color, shape: f.shape }, age / EFFECT_MS.carrierSink);
        x.restore();
        continue;
      }
      if (f.type === 'navySink') {   // era 10 (rodada 44; render/coldwar.js): a fragata e o submarino descem na água e somem
        const age = this.vt - f.t0;
        if (age >= NAVY_SINK_MS || (!view.revealAll && view.pid != null && !g.s.players[view.pid]?.visible[Math.floor(f.y) * g.s.map.w + Math.floor(f.x)])) continue;
        const p = cam.toScreen(f.x, f.y), x = this.ctx;
        x.save(); x.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); x.translate(p.x, p.y); x.scale(z, z);
        paintNavySink(x, f.art, { dir: f.dir, color: f.color, shape: f.shape }, age / NAVY_SINK_MS);
        x.restore();
        continue;
      }
      if (f.type !== 'corpse' && f.type !== 'ruin') continue;
      if((hasMeleePresentation(f.unitType)||shooter(f.unitType)||AVIATION_WRECKS.has(g.data.units[f.unitType]?.art)||COLDWAR_WRECKS.has(g.data.units[f.unitType]?.art))&&!view.revealAll&&view.pid!=null&&!g.s.players[view.pid].visible[Math.floor(f.y)*g.s.map.w+Math.floor(f.x)])continue;
      const age = this.vt - f.t0;
      if (!g.s.players[f.owner]) continue;
      const st = this.ownerStyle(g, f.owner);
      const xf0 = cam.animating ? { k: cam.display } : null;
      if (f.type === 'corpse') {
        if (age > CORPSE_MS) continue;
        const sp = this.device(cam.toScreen(f.x, f.y));
        const alpha = age < CORPSE_MS - 2000 ? 1 : Math.max(0, (CORPSE_MS - age) / 2000);
        const dd = drawnDir(f.dir !== undefined ? f.dir : f.face === -1 ? 3 : 1);
        const o = { ...st, bronze: !!g.s.players[f.owner].techs.bronze, dir: dd.d, anim: 'idle', frame: 0, carry: null, tool: null };
        const wart = g.data.units[f.unitType]?.art;
        if (['cannon','armoredCar','truck'].includes(f.unitType)) {
          const wo={...st,dir:f.dir??1,dying:true,destroyed:true,noMarker:true};
          const box=f.unitType==='cannon'?CANNON_BOX:MOTOR_BOX;
          this.blit('modern-wreck:'+modernRevision()+':'+f.unitType+':'+wo.dir+':'+st.color,box,x=>f.unitType==='cannon'?paintCannon(x,wo):f.unitType==='truck'?paintTruck(x,wo):paintArmoredCar(x,wo),sp,1,alpha,xf0);
        } else if (WRECK_ARTS.has(wart)) {   // era 8 (rodada 41): o tanque e os aviões deixam destroço, não corpo; o avião cai do alto
          const air = !!g.data.units[f.unitType].air, k = air ? Math.min(1, age / (wart === 'airship' ? 1600 : 700)) : 1;
          const wo = {...st,dir:f.dir??1,frame:0,integrity:.1,falling:air&&k<1,dying:!air||k>=1,noMarker:true};
          const pos = { x: sp.x, y: sp.y - (air ? (1 - k * k) * AIR_ALT[wart] * z * this.dpr : 0) };
          if (wart === 'tank') this.blit(tankKey(wo), TANK_BOX, (x) => paintTank(x, wo), pos, 1, alpha, xf0);
          else this.blit(airKey(wart, wo), AIR_BOX, (x) => paintAircraft(x, wart, wo), pos, 1, alpha, xf0);
        } else if (AVIATION_WRECKS.has(wart)) {   // era 9 (rodada 43): o avião cai em chamas, seguindo em frente, e fica em destroço; o tanque, o canhão e o caminhão queimam no lugar
          const air = !!g.data.units[f.unitType].air, k = air ? Math.min(1, age / 900) : 1, th = (f.dir ?? 1) * Math.PI / 4, kz = z * this.dpr;
          const wo = { ...st, dir: f.dir ?? 1, aim: f.dir ?? 1, frame: air && k < 1 ? Math.floor(age / 60) % 2 : 0, integrity: 0.1, falling: air && k < 1, dying: !air || k >= 1, noMarker: true };
          const pos = air ? { x: sp.x + Math.cos(th) * 22 * k * kz, y: sp.y + Math.sin(th) * 11 * k * kz - (1 - k * k) * AVIATION_ALT[wart] * kz } : sp;
          if (air) this.blit(aviationAirKey(wart, wo), PLANE_BOX, (x) => paintAviationAir(x, wart, wo), pos, 1, alpha, xf0);
          else this.blit(vehicleKey(wart, wo), VEHICLE_BOX, (x) => paintVehicle(x, wart, wo), pos, 1, alpha, xf0);
        } else if (COLDWAR_WRECKS.has(wart)) {   // era 10 (rodada 44): o jato cai em chamas, seguindo em frente; o helicóptero cai girando, quase no lugar; os veículos queimam no lugar
          const air = !!g.data.units[f.unitType].air, heli = air && wart !== 'jetFighter', k = air ? Math.min(1, age / (heli ? 1100 : 800)) : 1, th = (f.dir ?? 1) * Math.PI / 4, kz = z * this.dpr, fwd = heli ? 5 : 26;
          const wo = { ...st, dir: heli && k < 1 ? ((f.dir ?? 1) + Math.floor(age / 110)) & 7 : f.dir ?? 1, aim: f.dir ?? 1, frame: air && k < 1 ? Math.floor(age / 60) % 4 : 0, integrity: 0.1, falling: air && k < 1, dying: !air || k >= 1, noMarker: true };
          const pos = air ? { x: sp.x + Math.cos(th) * fwd * k * kz, y: sp.y + Math.sin(th) * fwd * 0.5 * k * kz - (1 - k * k) * COLDWAR_ALT[wart] * kz } : sp;
          if (air) this.blit(coldAirKey(wart, wo), COLD_AIR_BOX[wart], (x) => paintColdAir(x, wart, wo), pos, 1, alpha, xf0);
          else this.blit(coldVehicleKey(wart, wo), COLD_VEHICLE_BOX, (x) => paintColdVehicle(x, wart, wo), pos, 1, alpha, xf0);
        } else if (f.unitType === 'wagon') {
          const w=wagonWreckPose(age);o.dir=f.dir??(f.face===-1?3:1);o.wrecking=true;
          if(w.live>0)this.blit(wagonKey(o),WAGON_BOX,x=>paintWagon(x,o),{x:sp.x,y:sp.y+w.sink*z*this.dpr},1,alpha*w.live,{...(xf0||{}),rot:w.tilt});
          this.blit('wreck:'+o.faction+':'+o.dir,WAGON_BOX,x=>paintWagonWreck(x,o),sp,1,alpha*w.wreck,xf0);
        } else {
          o.anim = 'die';
          if (f.unitType==='horseman'||hasDir(f.unitType, o)) { o.dir = f.dir ?? (f.face === -1 ? 3 : 1); dd.face = 1; }
          o.frame = Math.min(FRAMES.die - 1, Math.floor(age / DIE_FRAME_MS));
          this.blit(personKey(f.unitType, o), personBox('die', f.unitType), (x) => paintPerson(x, f.unitType, o), sp, dd.face, alpha, xf0);
        }
      } else {
        if (age > RUBBLE_MS || !g.data.buildings[f.building]) continue;
        const type = f.building, size = g.data.buildings[type].size;
        st.wallMask=f.wallMask??0;
        const sp = this.device(cam.toScreen(f.x, f.y));
        if (age < 700) {
          const k = age / 700, b = { type, size }, o = { ...st, complete: true, progress: 1, irrigated: false, tradeBlocked: false, dmg: 2, ruin:type==='embassy'||type==='airfield' };
          this.blit(buildingKey(b, o), buildingBox(type, size), (x) => paintBuilding(x, b, o), { x: sp.x, y: sp.y + k * k * 16 * z * this.dpr }, 1, 1 - k * k, xf0);
        } else {
          const alpha = age < RUBBLE_MS - 6000 ? 1 : Math.max(0, (RUBBLE_MS - age) / 6000);
          this.blit(rubbleKey(type, size, st), buildingBox(type, size), (x) => paintRubble(x, type, size, st), sp, 1, alpha, xf0);
        }
      }
    }
  }

  // Bandeiras ondulando, fumaça, braseiro do templo e fogo nas construções danificadas (px de tela).
  ambient(g, list) {
    const ctx = this.ctx, cam = this.cam, z = cam.zoom, vt = this.vt;
    for (const it of list) {
      const e = it.e;
      if (!e || e.kind !== 'building' || !e.complete || g.data.buildings[e.type].line) continue;   // a trincheira e o arame não queimam nem têm bandeira
      const arch=this.ownerStyle(g,e.owner).arch,painted=paintedAnchors(e.type,e.size,arch,e.hp/g.data.buildings[e.type].hp<.3?2:e.hp/g.data.buildings[e.type].hp<.6?1:0,e.city?.kind),an=settlementAnchors(e.type,e.size,this.ownerStyle(g,e.owner))||painted|| (e.type==='quay'&&['coast','feitoria'].includes(arch)?QUAY_ANCHORS:e.type==='center'&&arch==='nihon'&&residenceReady()?RESIDENCE_ANCHORS:arch==='industrial'&&industrialAnchors(e.type,e.size,e.city?.kind)||buildingAnchors(e.type,e.size));
      const frac = e.hp / (e.city?maxHpOf(g,e):g.data.buildings[e.type].hp);
      const burning = !!an.fire && !it.remembered && frac < 0.3, smoking = !!an.fire && !it.remembered && frac < 0.6;   // fazendas não queimam
      if(!it.remembered && (this.working?.get(e.id)||0)>0 && z>=.8) {
        const pp=cam.toScreen(it.c.x,it.c.y),phase=(vt/1200+e.id*.17)%1;
        ctx.save();ctx.globalAlpha=(1-phase)*.4;ctx.lineWidth=Math.max(.6,z*.6);
        ctx.strokeStyle=e.type==='fishery'?'#d2e6d6':'#e5d5aa';
        ctx.beginPath();ctx.ellipse(pp.x,pp.y+e.size*9*z,(3+phase*8)*z,(1+phase*3)*z,0,0,Math.PI*2);ctx.stroke();ctx.restore();
      }
      // Era 10 (rodada 44): a Usina nuclear ligada (o reator do dono com urânio, players[dono].reactorUntil, só lido) solta o
      // vapor branco pela boca da torre de arrefecimento; parada, nada.
      if (e.type === 'nuclearPlant' && !it.remembered && (g.s.players[e.owner]?.reactorUntil || 0) > g.s.tick) {
        const pp = cam.toScreen(it.c.x, it.c.y);
        paintSteamPlume(ctx, { x: pp.x + PLANT_STEAM.x * z, y: pp.y + PLANT_STEAM.y * z }, z, vt, e.id);
      }
      if (!an.flag && !an.smoke && !an.soot && !an.brazier && !smoking) continue;
      const p = cam.toScreen(it.c.x, it.c.y);
      if (an.flag) {
        const st = this.ownerStyle(g, e.owner);
        ctx.save();
        ctx.translate(p.x + an.flag.x * z, p.y + an.flag.y * z);
        ctx.scale(z, z);
        if (it.remembered) ctx.globalAlpha = 0.65;
        flag(ctx, 0, 0, st.shape, st.color, an.flag.h, vt / 140 + e.id);
        ctx.restore();
      }
      if (an.brazier && !it.remembered) flame(ctx, p.x + an.brazier.x * z, p.y + an.brazier.y * z, 6 * z, vt / 90 + e.id);
      const active=buildingActive(g,e,this.working||new Map());
      if (an.smoke && !it.remembered && (!['workshop','brewery'].includes(e.type)||active)) this.smoke(p.x + an.smoke.x * z, p.y + an.smoke.y * z, z, e.id, 0.45, 'rgba(185,178,168,');
      if (an.soot && !it.remembered) for (const s of an.soot) {   // capítulo 5: fumaça escura e grossa da fiação e da mina, mais rala quando parada
        this.smoke(p.x + s.x * z, p.y + s.y * z, z, e.id, active ? 0.58 : 0.3, 'rgba(46,42,40,', s.k || 1.6);
        this.smoke(p.x + s.x * z, p.y + s.y * z, z, e.id + 3, active ? 0.42 : 0.2, 'rgba(74,70,66,', (s.k || 1.6) * 1.3);
      }
      if (burning) {
        for (let k = 0; k < an.fire.length; k++) {
          const a = an.fire[k];
          flame(ctx, p.x + a.x * z, p.y + a.y * z, (9 + (k % 2) * 3) * z, vt / (80 + k * 11) + e.id + k);
          this.smoke(p.x + a.x * z, p.y + (a.y - 6) * z, z, e.id + k * 3, 0.5, 'rgba(70,60,55,', 1.4);
        }
      } else if (smoking) this.smoke(p.x + an.fire[2].x * z, p.y + an.fire[2].y * z, z, e.id, 0.4, 'rgba(110,100,92,', 1.2);
    }
  }

  // Fumaça da locomotiva (capítulo 5): baforadas escuras saindo da chaminé e ficando para trás enquanto
  // anda; parada, só um fio claro de vapor. sp em px de tela; só apresentação.
  trainSmoke(sp, dir, moving, seed) {
    const ctx = this.ctx, z = this.cam.zoom, vt = this.vt, c = locomotiveChimney(dir);
    const x0 = sp.x + c.x * z, y0 = sp.y + c.y * z, n = moving ? 7 : 2;
    ctx.save(); ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    for (let k = 0; k < n; k++) {
      const ph = (vt / (moving ? 1100 : 2600) + k / n + (seed % 5) * 0.11) % 1;
      const back = moving ? ph * 38 : ph * 3, rise = ph * (moving ? 15 : 20), r = (2 + ph * (moving ? 6.5 : 3)) * z;
      const x = x0 + (c.bx * back + Math.sin(ph * 6 + k) * 1.4) * z, y = y0 + (c.by * back - rise) * z;
      const alpha=(moving?.32:.24)*(1-ph),tone=moving?'65,61,56':'224,223,213';
      for(let j=0;j<3;j++){const dx=Math.sin(k*2.1+j)*r*.32,dy=Math.cos(k+j*1.7)*r*.22,rr=r*(.74+j*.12);
        const puff=ctx.createRadialGradient(x+dx-rr*.2,y+dy-rr*.2,0,x+dx,y+dy,rr);puff.addColorStop(0,'rgba('+tone+','+alpha+')');puff.addColorStop(.5,'rgba('+tone+','+alpha*.6+')');puff.addColorStop(1,'rgba('+tone+',0)');
        ctx.fillStyle=puff;ctx.beginPath();ctx.arc(x+dx,y+dy,rr,0,Math.PI*2);ctx.fill();
      }
    }
    ctx.restore();
  }

  // Capítulo 5: a luz da Inglaterra industrial é mais cinzenta. No chão ('ground', antes das
  // construções) a cor perde um pouco de saturação e ganha um véu frio; no ar ('air', depois delas) um
  // véu leve de fumaça cobre tudo, sem apagar as cores dos donos. Só apresentação.
  industrialLight(g, layer) {
    if ((g.data.scenarios[g.s.scenarioId] || {}).chapter !== 5) return;
    const ctx = this.ctx, w = this.cam.w, h = this.cam.h;
    ctx.save();
    if (layer === 'ground') {
      ctx.globalCompositeOperation = 'saturation'; ctx.fillStyle = 'rgba(128,128,128,0.3)'; ctx.fillRect(0, 0, w, h);
      ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = 'rgba(92,100,112,0.1)'; ctx.fillRect(0, 0, w, h);
    } else { ctx.fillStyle = 'rgba(150,154,160,0.07)'; ctx.fillRect(0, 0, w, h); }
    ctx.restore();
  }

  // Cores dos donos dos trilhos (capítulo 5), por número de jogador, para o fio de cor que o chão
  // desenha entre os trilhos (terrain.js); null sem trilhos.
  railPalette(g) {
    if (!g.s.map.rail) return null;
    if (this.railGame !== g) { this.railGame = g; this.railColors = g.s.players.map((p) => (p && g.data.factions[p.faction] && g.data.factions[p.faction].color) || '#8a8a8a'); }
    return this.railColors;
  }

  // Coluna de fumaça: três baforadas subindo e abrindo.
  smoke(x, y, z, seed, a, rgba, scale = 1) {
    const ctx = this.ctx, vt = this.vt;
    for (let k = 0; k < 3; k++) {
      const ph = (vt / 2800 + k / 3 + (seed % 7) * 0.13) % 1;
      const px = x + Math.sin(ph * 7 + k) * 2.5 * z, py = y - ph * 24 * scale * z;
      ctx.fillStyle = `${rgba}${(a * (1 - ph)).toFixed(3)})`;
      ctx.beginPath(); ctx.arc(px, py, (1.6 + ph * 3.6) * scale * z, 0, Math.PI * 2); ctx.fill();
    }
  }

  // Chuva (fase do ano com `rain`, como as chuvas de junho do Japão): riscos finos e inclinados em
  // coordenadas de tela, num só traçado, e a cena um pouco mais escura. Só apresentação.
  rain(g) {
    const se = currentSeason(g);
    if (!se || !se.phase.rain) return;
    const ctx = this.ctx, w = this.cam.w, h = this.cam.h, vt = this.vt;
    ctx.fillStyle = 'rgba(28,38,54,0.1)'; ctx.fillRect(0, 0, w, h);
    const n = Math.min(320, Math.round((w * h) / 4500));
    ctx.strokeStyle = 'rgba(214,226,240,0.42)'; ctx.lineWidth = 1.1; ctx.lineCap = 'round';
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const sp = 0.55 + ((i * 37) % 11) / 22;
      const x = (((i * 97.31 + vt * 0.12 * sp) % (w + 60)) + w + 60) % (w + 60) - 30;
      const y = (((i * 61.7 + vt * 0.62 * sp) % (h + 60)) + h + 60) % (h + 60) - 30;
      ctx.moveTo(x, y); ctx.lineTo(x - 3.2, y + 11);
    }
    ctx.stroke();
  }

  // ---------------------------------------------------------- gazelas (decoração)

  // Rebanhos na estepe: pastam, andam um pouco e fogem de quem se aproxima. Não existem
  // na simulação: não bloqueiam, não são caçados, não aparecem no salvamento.
  // Até 5 rebanhos em pontos de estepe livres, afastados entre si (determinista pelo mapa).
  spawnFauna(m) {
    const fa = this.fauna;
    fa.map = m; fa.herds = [];
    const spots = [];
    outer: for (let y = 6; y < m.h - 6; y += 3) for (let x = 6; x < m.w - 6; x += 3) {
      const i = y * m.w + x;
      if (m.terrain[i] !== TERRAIN.STEPPE || m.occ[i] || rnd(x, y, 21) < 0.85) continue;
      if (spots.some((s) => Math.hypot(s.x - x, s.y - y) < 18)) continue;
      spots.push({ x, y });
      if (spots.length >= 5) break outer;
    }
    for (const s of spots) this.addHerd(s.x + 0.5, s.y + 0.5, 3 + Math.floor(rnd(s.x, s.y, 22) * 3), rnd(s.x, s.y, 23));
    return fa.herds;
  }

  addHerd(x, y, n, r = 0.5) {
    const members = [];
    const sx = Math.floor(x), sy = Math.floor(y);
    for (let k = 0; k < n; k++) members.push({ ox: (rnd(sx, sy, 30 + k) - 0.5) * 2.4, oy: (rnd(sx, sy, 40 + k) - 0.5) * 2.4, phase: rnd(sx, sy, 50 + k) * 7, dist: 0 });
    const h = { x, y, members, state: 'graze', until: this.vt + 3000 + r * 8000, dir: 2, vx: 0, vy: 0, left: 0 };
    this.fauna.herds.push(h);
    return h;
  }

  updateFauna(g, R, me, view, list) {
    const m = g.s.map, fa = this.fauna, vt = this.vt;
    if (fa.map !== m) this.spawnFauna(m);
    const passable = (x, y) => {
      if (x < 1 || y < 1 || x >= m.w - 1 || y >= m.h - 1) return false;
      const i = Math.floor(y) * m.w + Math.floor(x), t = m.terrain[i];
      return (t === TERRAIN.STEPPE || t === TERRAIN.PLAIN) && !m.occ[i];
    };
    const dt = view.running ? view.dt : 0;
    for (const h of fa.herds) {
      if (h.x < R.x0 - 8 || h.x > R.x1 + 8 || h.y < R.y0 - 8 || h.y > R.y1 + 8) continue;   // fora de vista: parado
      if (dt) {
        // ameaça: unidade perto → foge na direção oposta
        let threat = null, td = FLEE_RADIUS;
        for (const it of list) {
          if (!it.e || it.e.kind !== 'unit') continue;
          const d = Math.hypot(it.c.x - h.x, it.c.y - h.y);
          if (d < td) { td = d; threat = it.c; }
        }
        if (threat && h.state !== 'flee') {
          // foge para o lado oposto; se está bloqueado (água, árvores), tenta desviar
          const base = Math.atan2(h.y - threat.y, h.x - threat.x);
          for (const off of [0, 0.9, -0.9, 1.8, -1.8, 2.6, -2.6]) {
            const ang = base + off, tx = h.x + Math.cos(ang) * 2, ty = h.y + Math.sin(ang) * 2;
            if (!passable(tx, ty) || !passable(h.x + Math.cos(ang), h.y + Math.sin(ang))) continue;
            h.state = 'flee'; h.vx = Math.cos(ang) * 4.5; h.vy = Math.sin(ang) * 4.5; h.left = 7; h.dir = dirFromDelta(h.vx, h.vy);
            break;
          }
          if (h.state !== 'flee') h.until = vt + 1500;   // encurralado: fica
        } else if (h.state === 'graze' && vt >= h.until) {
          const seed = Math.floor(vt / 100), ang = rnd(seed, 1, 31) * Math.PI * 2, L = 2 + rnd(seed, 2, 32) * 4;
          const tx = h.x + Math.cos(ang) * L, ty = h.y + Math.sin(ang) * L;
          if (passable(tx, ty)) { h.state = 'walk'; h.vx = Math.cos(ang) * 0.7; h.vy = Math.sin(ang) * 0.7; h.left = L; h.dir = dirFromDelta(h.vx, h.vy); }
          else h.until = vt + 2000;
        }
        if (h.state !== 'graze') {
          const step = Math.hypot(h.vx, h.vy) * dt, nx = h.x + h.vx * dt, ny = h.y + h.vy * dt;
          if (passable(nx, ny) && passable(nx + h.vx * 0.5, ny + h.vy * 0.5)) { h.x = nx; h.y = ny; h.left -= step; for (const mb of h.members) mb.dist += step; }
          else h.left = 0;
          if (h.left <= 0) { h.state = 'graze'; h.until = vt + 3000 + rnd(Math.floor(vt / 100), 3, 33) * 6000; }
        }
      }
      for (let k = 0; k < h.members.length; k++) {
        const mb = h.members[k], x = h.x + mb.ox, y = h.y + mb.oy;
        if (x < R.x0 || x > R.x1 || y < R.y0 || y > R.y1) continue;
        if (!view.revealAll && me.visible[Math.floor(y) * m.w + Math.floor(x)] !== 1) continue;
        let anim, frame;
        if (h.state === 'flee') { anim = 'run'; frame = Math.floor(mb.dist / 1.2 * ANIMAL_FRAMES.run) % ANIMAL_FRAMES.run; }
        else if (h.state === 'walk') { anim = 'walk'; frame = Math.floor(mb.dist / STRIDE.gazelle * ANIMAL_FRAMES.walk) % ANIMAL_FRAMES.walk; }
        else {
          const cyc = ((vt / 1000 + mb.phase) % 9);
          if (cyc < 6) { anim = 'graze'; frame = Math.floor(cyc / 0.6) % ANIMAL_FRAMES.graze; } else { anim = 'idle'; frame = Math.floor(cyc / 0.9) % ANIMAL_FRAMES.idle; }
        }
        list.push({ fauna: { kind: 'gazelle', dir: h.state === 'graze' ? (mb.phase > 3.5 ? (h.dir + 1) % 8 : h.dir) : h.dir, anim, frame }, c: { x, y }, depth: x + y });
      }
    }
  }

  drawFauna(it, xf) {
    const f = it.fauna;
    const o = { anim: f.anim, frame: f.frame };
    const dd = hasDirectional(f.kind, o) ? { d: f.dir, face: 1 } : drawnDir(f.dir);
    o.dir = dd.d;
    const sp = this.device(this.cam.toScreen(it.c.x, it.c.y));
    this.blit(animalKey(f.kind, o), ANIMAL_BOX[f.kind], (x) => paintAnimal(x, f.kind, o), sp, dd.face, 1, xf, [{ key: animalKey(f.kind, { ...o, frame: 0 }), paint: (x) => paintAnimal(x, f.kind, { ...o, frame: 0 }) }]);
  }

  // ---------------------------------------------------------- pássaros (decoração)

  updateBirds(view) {
    if (!view.running) return;
    const vt = this.vt;
    if (vt >= this.nextFlock && this.birds.length < 2) {
      const c = this.cam.centerWorld(), seed = Math.floor(vt);
      const ang = rnd(seed, 1, 1) * Math.PI * 2, span = 24;
      this.birds.push({
        x: c.x + Math.cos(ang) * span + (rnd(seed, 2, 2) - 0.5) * 10, y: c.y + Math.sin(ang) * span + (rnd(seed, 3, 3) - 0.5) * 10,
        dx: -Math.cos(ang), dy: -Math.sin(ang), n: 3 + Math.floor(rnd(seed, 4, 4) * 3), t0: vt, life: (2 * span / BIRD_SPEED) * 1000, phase: rnd(seed, 5, 5) * 6,
      });
      this.nextFlock = vt + 22000 + rnd(seed, 6, 6) * 20000;
    }
    this.birds = this.birds.filter((b) => vt - b.t0 < b.life);
  }

  drawBirds() {
    const ctx = this.ctx, cam = this.cam, z = cam.zoom, vt = this.vt;
    if (!this.birds.length) return;
    ctx.strokeStyle = 'rgba(45,35,25,0.85)'; ctx.lineWidth = Math.max(1, 1.1 * z); ctx.lineCap = 'round';
    ctx.beginPath();
    for (const b of this.birds) {
      const d = (vt - b.t0) / 1000 * BIRD_SPEED;
      for (let i = 0; i < b.n; i++) {
        const back = i * 0.75, side = (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.55;
        const wx = b.x + b.dx * (d - back) - b.dy * side, wy = b.y + b.dy * (d - back) + b.dx * side;
        const p = cam.toScreen(wx, wy);
        p.y -= 26 * z;                                                  // voam acima do chão
        const wing = Math.sin(vt / 85 + i * 1.3 + b.phase) * 0.9, L = 3.6 * z;
        ctx.moveTo(p.x - L, p.y - wing * L * 0.5); ctx.lineTo(p.x, p.y + Math.abs(wing) * L * 0.25); ctx.lineTo(p.x + L, p.y - wing * L * 0.5);
      }
    }
    ctx.stroke();
  }

  // ---------------------------------------------------------- sobreposições

  selectionRing(e, c) {
    const ctx = this.ctx, z = this.cam.zoom;
    ctx.save();ctx.strokeStyle = '#ffe9a8'; ctx.lineWidth = 1.8;ctx.shadowColor='#171b16';ctx.shadowBlur=2;
    if (e.kind === 'unit') {
      const p = this.cam.toScreen(c.x, c.y);
      const [rx,ry] = selectionFootprint(e.type);
      ctx.beginPath(); ctx.ellipse(p.x, p.y, Math.max(8,rx * z), Math.max(4,ry * z), 0, 0, Math.PI * 2); ctx.strokeStyle='#1e241c';ctx.lineWidth=3.8;ctx.stroke();ctx.strokeStyle='#ffe9a8';ctx.lineWidth=1.8;ctx.stroke();
    } else {
      const sz = entitySize(e);
      const pts = [[e.x, e.y], [e.x + sz, e.y], [e.x + sz, e.y + sz], [e.x, e.y + sz]].map(([x, y]) => this.cam.toScreen(x, y));
      ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.closePath(); ctx.stroke();
    }
    ctx.restore();
  }

  // Altura aproximada (px de sprite) do topo de uma construção acima do centro do terreno.
  buildingTop(e,g) {
    if(g&&['fab','reservoir'].includes(e.type)){const t=chipsArtTop(e.type,e.size,{complete:e.complete,progress:e.progress/g.data.buildings[e.type].buildTime});if(t!==null)return t;}
    if(g){const urban=settlementMetrics(e.type,e.size,{...this.ownerStyle(g,e.owner),complete:e.complete,progress:e.progress/g.data.buildings[e.type].buildTime});if(urban)return urban.top;const m=paintedBuildingMetrics(e.type,e.size,{arch:this.ownerStyle(g,e.owner).arch,cityKind:e.city?.kind,razed:e.city?.razed,complete:e.complete,progress:e.progress/g.data.buildings[e.type].buildTime,dmg:e.hp/g.data.buildings[e.type].hp<.3?2:e.hp/g.data.buildings[e.type].hp<.6?1:0});if(m)return m.top;}
    if(g&&e.type==='center'&&this.ownerStyle(g,e.owner).arch==='nihon'&&residenceReady())return residenceTop({complete:e.complete,progress:e.progress/g.data.buildings.center.buildTime,dmg:e.hp/g.data.buildings.center.hp<.3?2:e.hp/g.data.buildings.center.hp<.6?1:0});
    if(g&&e.type==='quay'&&['coast','feitoria'].includes(this.ownerStyle(g,e.owner).arch))return quayArtTop({arch:this.ownerStyle(g,e.owner).arch,complete:e.complete,progress:e.progress/g.data.buildings[e.type].buildTime});
    if(e.type==='airfield')return 106;
    if(e.type==='radar')return RADAR_TOP;   // era 9 (rodada 43): o alto da antena
    if(e.type==='launchSite')return LAUNCH_TOP;   // era 10 (rodada 44): o alto da torre de serviço
    if(e.type==='nuclearPlant')return PLANT_TOP;   // era 10: a boca da torre de arrefecimento
    if (e.type === 'city') return 64;   // topo da muralha de trás, na folha
    const H = WALL_H[e.type] || 16;
    const tiers = e.type === 'monument' ? 3 : e.type === 'center' ? 2 : 1;
    return e.size * TH / 2 + (e.type === 'farm' ? 4 : e.type === 'quay' ? 20 : H * tiers + (tiers > 1 ? 30 : 16));
  }

  healthBar(g, e, c, selected) {
    const ctx = this.ctx, z = this.cam.zoom;
    let max, top;
    if (e.kind === 'unit') { max = g.data.units[e.type].hp; const p = this.cam.toScreen(c.x, c.y), alt = airAltOf(g, e.type); top = { x: p.x, y: p.y - (alt ? alt + (AVIATION_HEIGHT[g.data.units[e.type].art] ?? COLDWAR_HEIGHT[g.data.units[e.type].art] ?? warHeight(e.type,this.anim.get(e.id)?.dir)/2)+8 : FLEET_SIZE[g.data.units[e.type].art]?fleetMastHeight(g.data.units[e.type].art,this.anim.get(e.id)?.dir):g.data.units[e.type].art==='dhow'?dhowMastHeight(this.anim.get(e.id)?.dir):e.type==='tank'?warHeight('tank',this.anim.get(e.id)?.dir)+8:selectionHeight(e.type,this.anim.get(e.id)?.poseCurrent)) * z }; }
    else if (e.kind === 'building') { max = e.city?maxHpOf(g,e):g.data.buildings[e.type].hp; const p = this.cam.toScreen(c.x, c.y); top = { x: p.x, y: p.y - (this.buildingTop(e,g) + 8) * z }; }
    else return;
    const compact=this.crowded&&e.kind==='unit'&&!selected&&e.id!==this.hoverId&&e.hp/max>.3;
    const w = (e.kind === 'unit' ? compact?12:Math.max(24,selectionFootprint(e.type)[0]) : 44) * z, h = compact?2:4;
    const f = Math.max(0, e.hp / max);
    ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(top.x - w / 2 - 1, top.y - 1, w + 2, h + 2);
    ctx.fillStyle = f > 0.6 ? '#4caf50' : f > 0.3 ? '#e0b030' : '#d84a3a';
    ctx.fillRect(top.x - w / 2, top.y, w * f, h);
    if (e.kind === 'building' && !e.complete) {
      const pr = e.progress / g.data.buildings[e.type].buildTime;
      ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(top.x - w / 2 - 1, top.y + h + 1, w + 2, h + 2);
      ctx.fillStyle = '#7fb6e6'; ctx.fillRect(top.x - w / 2, top.y + h + 2, w * pr, h);
    }
    // Era 9 (rodada 43): o combustível do avião escolhido ou sob o cursor, num fio azul embaixo da vida; com alerta estável no fim.
    const fuelDef = e.kind === 'unit' && g.data.units[e.type];
    if (fuelDef && fuelDef.fuel && (selected || e.id === this.hoverId || fuelIndicator(e,fuelDef).low)) {
      const full = fuelDef.fuel * 10, k = Math.max(0, Math.min(1, (e.fuel ?? full) / full));
      ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(top.x - w / 2 - 1, top.y + h + 1, w + 2, 4);
      ctx.fillStyle = k<.2 ? '#e1a54d' : '#3f93e6'; ctx.fillRect(top.x - w / 2, top.y + h + 2, w * k, 2);
      const status=fuelIndicator(e,fuelDef,g);ctx.save();ctx.font='bold 11px sans-serif';ctx.textAlign='left';ctx.fillStyle=status.low?'#ffd785':'#d5e6f1';ctx.strokeStyle='#171c1c';ctx.lineWidth=2.5;const glyph=status.refueling?'＋':status.low?'!':status.returning?'↩':'◆';ctx.strokeText(glyph,top.x+w/2+4,top.y+h+5);ctx.fillText(glyph,top.x+w/2+4,top.y+h+5);ctx.restore();
    }
  }

  // Era 9 (rodada 43): o alcance do radar (airSight, em tiles) em volta do centro (wx, wy): o círculo no chão, de leve,
  // tracejado, com o raio da varredura girando devagar. ctx em px de tela.
  radarRange(R, wx, wy, alpha = 1) {
    const ctx = this.ctx, z = this.cam.zoom, p = this.cam.toScreen(wx, wy), rx = R * TW * Math.SQRT1_2 * z, ry = R * TH * Math.SQRT1_2 * z;
    if (p.x + rx < 0 || p.x - rx > this.cam.w || p.y + ry < 0 || p.y - ry > this.cam.h) return;
    ctx.save();
    ctx.fillStyle = `rgba(120,200,170,${(0.045 * alpha).toFixed(3)})`; ctx.beginPath(); ctx.ellipse(p.x, p.y, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = `rgba(160,236,200,${(0.5 * alpha).toFixed(3)})`; ctx.lineWidth = 1.4; ctx.setLineDash([10, 7]); ctx.stroke(); ctx.setLineDash([]);
    const a = this.vt / 1800;
    const g = ctx.createLinearGradient(p.x, p.y, p.x + Math.cos(a) * rx, p.y + Math.sin(a) * ry);
    g.addColorStop(0, `rgba(170,240,210,${(0.05 * alpha).toFixed(3)})`); g.addColorStop(1, `rgba(170,240,210,${(0.35 * alpha).toFixed(3)})`);
    ctx.strokeStyle = g; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + Math.cos(a) * rx, p.y + Math.sin(a) * ry); ctx.stroke();
    ctx.restore();
  }

  labels(g, me, view) {
    const ctx = this.ctx, m = g.s.map, i18n = this.i18n;
    const occupied=[];
    if(view.pointer?.inside&&this.hoverId){const e=g.s.entities.get(this.hoverId);if(e){const c=e.kind==='unit'?this.pos(e,view):center(e),p=this.cam.toScreen(c.x,c.y);occupied.push({x:p.x-30,y:p.y-58,w:60,h:70});}}
    for(const id of view.selection||[]){const e=g.s.entities.get(id);if(e?.kind==='unit'){
      const c=this.pos(e,view),p=this.cam.toScreen(c.x,c.y),w=Math.max(22,selectionFootprint(e.type)[0]*this.cam.zoom+4),h=selectionHeight(e.type,this.anim.get(e.id)?.poseCurrent)*this.cam.zoom+10;
      occupied.push({x:p.x-w,y:p.y-h,w:w*2,h:h+12});
    }}
    const size = Math.round(12 * (this.settings.textScale || 1));
    ctx.font = `600 ${size}px "Segoe UI", system-ui, sans-serif`;
    ctx.textAlign = 'center';
    const draw = (text, sub, x, y) => {
      const i = Math.floor(y) * m.w + Math.floor(x);
      if (!me.explored[i] && !view.revealAll) return;
      const p = this.cam.toScreen(x, y);
      const mouse=view.mouse||view.pointer;
      const near=mouse?.inside&&Math.hypot(mouse.x-p.x,mouse.y-p.y)<100;
      if(this.cam.zoom<1.25&&!near)sub=null;
      if(p.y<84||p.y>this.cam.h-120||p.x<20||p.x>this.cam.w-20)return;
      const w = Math.max(ctx.measureText(text).width, sub ? ctx.measureText(sub).width * 0.85 : 0) + 12;
      const hh = sub ? size * 2.4 : size * 1.5;
      const rect=labelRect(p,w,hh,{w:this.cam.w,top:84,bottom:this.cam.h-120},occupied);if(!rect)return;
      occupied.push(rect);p.x=rect.x+w/2;p.y=rect.y+hh/2;
      ctx.fillStyle = 'rgba(25,20,14,0.76)';
      ctx.beginPath();ctx.roundRect(rect.x,rect.y,w,hh,3);ctx.fill();
      ctx.fillStyle = '#f6ecd4';
      ctx.fillText(text, p.x, p.y + (sub ? -size * 0.25 : size * 0.35));
      if (sub) {
        ctx.font = `400 ${Math.round(size * 0.85)}px "Segoe UI", system-ui, sans-serif`;
        ctx.fillStyle = '#d6c7a6';
        ctx.fillText(sub, p.x, p.y + size * 0.85);
        ctx.font = `600 ${size}px "Segoe UI", system-ui, sans-serif`;
      }
    };
    for (const l of m.labels || []) draw(i18n.t(l.key), l.subKey ? i18n.t(l.subKey) : null, l.x + 0.5, l.y + 0.5);
    if (m.kind !== 'procedural') {
      g.s.players.slice(1).filter((p) => !p.neutral).forEach((p, i) => {
        const st = m.starts[i];
        const f = g.data.factions[p.faction], sp = (g.data.scenarios[g.s.scenarioId].players || [])[i];
        draw(i18n.t(f.nameKey), i18n.t((sp && sp.siteKey) || f.nameKey + '.site'), st.x - 2.5, st.y + 4.8);   // siteKey (rodada 48): a mesma facção com a sede em outro lugar em cada missão
      });
    }
    ctx.textAlign = 'start';
    // Capítulo 2: faixa de lealdade embaixo do nome da cidade, na cor do dono.
    if (g.s.provinces) for (const id of g.s.provinces.ids) {
      const b = g.s.entities.get(id);
      if (!b || b.owner === g.s.provinces.neutral || (!me.explored[(b.y + 2) * m.w + b.x + 2] && !view.revealAll)) continue;
      const p = this.cam.toScreen(b.x + 4.5, b.y + 4.5);
      const f = g.data.factions[g.s.players[b.owner].faction], W = 44, h = 4;
      ctx.fillStyle = 'rgba(25,20,14,0.72)'; ctx.fillRect(p.x - W / 2 - 1, p.y + size * 0.8, W + 2, h + 2);
      ctx.fillStyle = b.owner===view.pid&&b.city.loyalty<=g.data.provinces.loyalty.warnAt?'#ffd37a':f.color; ctx.fillRect(p.x - W / 2, p.y + size * 0.8 + 1, W * b.city.loyalty / 100, h);
      if(b.owner===view.pid&&b.city.loyalty<=g.data.provinces.loyalty.warnAt){ctx.fillStyle='#ffe0a0';ctx.fillText('!',p.x+W/2+5,p.y+size*.8+7);}
    }
  }

  rally(g, view) {
    const ctx = this.ctx;
    for (const id of view.selection) {
      const b = g.s.entities.get(id);
      if (!b || b.kind !== 'building' || !b.rally || b.owner !== view.pid) continue;
      const a = this.cam.toScreen(center(b).x, center(b).y), r = this.cam.toScreen(b.rally.x, b.rally.y);
      ctx.strokeStyle = 'rgba(255,240,200,0.7)'; ctx.setLineDash([5, 4]); ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(r.x, r.y); ctx.stroke(); ctx.setLineDash([]);
      const st = this.ownerStyle(g, b.owner);
      marker(ctx, r.x, r.y - 6, st.shape, st.color, 5);
    }
  }

  // Efeitos curtos em px de tela: anel de ordem, bandeira no ponto da ordem de mover,
  // nuvem de poeira da queda, poeira e lascas da ferramenta, faísca do golpe, peixe
  // saltando. Figuras caídas e ruínas são copiadas em drawGround.
  // Era 8 (rodada 41): as nuvens de gás (core/systems.js, updateGas), só onde quem olha enxerga; somem nos últimos 3 s.
  drawGas(g, view) {
    const s = g.s, ctx = this.ctx, z = this.cam.zoom, me = s.players[view.pid], w = s.map.w;
    if (!s.gas || !s.gas.length) return;
    ctx.save(); ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    for (const c of s.gas) {
      if (!view.revealAll && me && !me.visible[Math.floor(c.y) * w + Math.floor(c.x)]) continue;
      const p = this.cam.toScreen(c.x, c.y), reach = c.r * TW * z;
      if (p.x < -reach || p.x > this.cam.w + reach || p.y < -reach || p.y > this.cam.h + reach) continue;
      const alpha = Math.max(0, Math.min(1, (c.until - s.tick) / 30));
      paintGasCloud(ctx, p.x, p.y, c.r, z, alpha, this.vt, Math.floor(c.x * 7 + c.y * 13));
    }
    ctx.restore();
  }

  // Era 9 (rodada 43): o avião que pousa no porta-aviões desce do alto até o convés, diminuindo e sumindo; o que decola
  // sobe do convés até a altura do voo (só então o desenho da unidade volta). f: o efeito 'transport' do avião.
  planeTransfer(g, view, f, age) {
    const art = g.data.units[f.unitType].art, cold = COLDWAR_AIR.includes(art);   // era 10: o jato e o helicóptero de ataque também pousam no porta-aviões
    if (!AVIATION_AIR.includes(art) && !cold) return;
    const ship = f.boarding ? g.s.entities.get(f.shipId) : null, t = Math.min(1, age / 500), m = g.s.map;
    const x1 = ship ? ship.x : f.x1 ?? f.x, y1 = ship ? ship.y : f.y1 ?? f.y, wx = f.x + (x1 - f.x) * t, wy = f.y + (y1 - f.y) * t;
    if (!view.revealAll && !g.s.players[view.pid]?.visible[Math.floor(wy) * m.w + Math.floor(wx)]) return;
    const up = f.boarding ? 1 - t : t, alt = CARRIER_DECK + ((cold ? COLDWAR_ALT[art] : AVIATION_ALT[art]) - CARRIER_DECK) * up, z = this.cam.zoom, q = this.cam.toScreen(wx, wy);
    const dir = f.boarding ? dirFromDelta(x1 - f.x, y1 - f.y) : this.anim.get(f.id)?.dir ?? 1;
    const co = { ...this.ownerStyle(g, f.owner), dir, frame: cold && art !== 'jetFighter' ? Math.floor(this.vt / 40) % ROTOR_FRAMES : Math.floor(this.vt / 60) % 2, integrity: 1 };
    const k = (this.cam.animating ? this.cam.display : 1) * (0.62 + 0.38 * up), alpha = f.boarding ? 1 - t * t : Math.min(1, t * 1.6), at = this.device({ x: q.x, y: q.y - alt * z });
    if (cold) this.blit(coldAirKey(art, co), COLD_AIR_BOX[art], (x) => paintColdAir(x, art, co), at, 1, alpha, { k });
    else this.blit(aviationAirKey(art, co), PLANE_BOX, (x) => paintAviationAir(x, art, co), at, 1, alpha, { k });
  }

  // Era 10 (rodada 44): quem desce do helicóptero de carga desce pela corda, bem embaixo da porta, e dá uns passos até o
  // tile onde fica (perto dele: landRadius em data/units.json); sem paraquedas. f: o efeito 'transport' com heli.
  heliDrop(g, view, f, age) {
    const t = Math.min(1, age / (f.duration || HELI_DROP_MS)), m = g.s.map, rope = 0.62;
    const x1 = f.x1 ?? f.x, y1 = f.y1 ?? f.y, k = t < rope ? 0 : (t - rope) / (1 - rope), wx = f.x + (x1 - f.x) * k, wy = f.y + (y1 - f.y) * k;
    if (!view.revealAll && !g.s.players[view.pid]?.visible[Math.floor(wy) * m.w + Math.floor(wx)]) return;
    const ctx = this.ctx, z = this.cam.zoom, q = this.cam.toScreen(wx, wy), st = this.ownerStyle(g, f.owner), top = Math.max(8, (f.dropAlt || 33) - 6);
    const h = t < rope ? top * (1 - t / rope) : 0, door = this.cam.toScreen(f.x, f.y);
    if (t < rope + 0.12) {   // a corda, da porta até o chão
      ctx.strokeStyle = 'rgba(58,48,34,0.85)'; ctx.lineWidth = Math.max(0.6, 0.7 * z);
      ctx.beginPath(); ctx.moveTo(door.x + 3 * z, door.y - top * z); ctx.lineTo(door.x + 3 * z + Math.sin(this.vt / 180) * z, door.y); ctx.stroke();
    }
    if (t >= rope && t < rope + 0.2) { const kk = (t - rope) / 0.2; ctx.fillStyle = `rgba(200,182,140,${(0.4 * (1 - kk)).toFixed(3)})`; ctx.beginPath(); ctx.ellipse(door.x, door.y, (4 + kk * 8) * z, (2 + kk * 3) * z, 0, 0, Math.PI * 2); ctx.fill(); }   // a poeira do pouso
    const fo = { ...st, compact: true, line: false, bronze: false, anim: t < rope ? 'idle' : 'walk', frame: t < rope ? 0 : Math.floor(k * 12) % 12, carry: null, tool: null };
    const dir = t < rope ? 2 : dirFromDelta(x1 - f.x, y1 - f.y), dd = hasDir(f.unitType, fo) ? { d: dir, face: 1 } : drawnDir(dir);
    fo.dir = dd.d;
    this.blit(personKey(f.unitType, fo), personBox(fo.anim, f.unitType), (x) => paintPerson(x, f.unitType, fo), this.device({ x: q.x + (t < rope ? 3 * z : 0), y: q.y - h * z }), dd.face, 1, this.cam.animating ? { k: this.cam.display } : null);
  }

  // Era 9: o paraquedista do avião de transporte desce do alto até o tile onde pousa, menor no começo, balançando, com a
  // cúpula na cor clara do dono; perto do chão o paraquedas murcha. f: o efeito 'transport' com para (drawEffects).
  paratrooper(g, view, f, age) {
    const t = Math.min(1, age / (f.duration || PARA_MS)), m = g.s.map, ease = 1 - (1 - t) * (1 - t);
    const wx = f.x + ((f.x1 ?? f.x) - f.x) * ease, wy = f.y + ((f.y1 ?? f.y) - f.y) * ease;
    if (!view.revealAll && !g.s.players[view.pid]?.visible[Math.floor(wy) * m.w + Math.floor(wx)]) return;
    const ctx = this.ctx, z = this.cam.zoom, q = this.cam.toScreen(wx, wy), st = this.ownerStyle(g, f.owner);
    const k = 0.7 + 0.3 * Math.max(0, (t - 0.72) / 0.28), h = Math.max(0, (f.dropAlt || 64) - 34) * (1 - t);
    const open = t < 0.12 ? t / 0.12 : t > 0.88 ? Math.max(0.15, (1 - t) / 0.12) : 1, sway = Math.sin(this.vt / 320 + (f.id || 0)) * 0.14 * open;
    ctx.fillStyle = `rgba(20,18,12,${(0.12 + 0.18 * t).toFixed(3)})`; ctx.beginPath(); ctx.ellipse(q.x, q.y, (5 + 4 * t) * z, (2 + 1.6 * t) * z, 0, 0, Math.PI * 2); ctx.fill();
    const feet = { x: q.x + Math.sin(sway) * 6 * z, y: q.y - h * z };
    paintParachute(ctx, feet, z * k, st.color, open, sway);
    const fo = { ...st, compact: true, line: false, bronze: false, anim: 'idle', frame: 0, carry: null, tool: null, dir: 2 };
    this.blit(personKey(f.unitType, fo), personBox('idle', f.unitType), (x) => paintPerson(x, f.unitType, fo), this.device(feet), 1, 1, { k: (this.cam.animating ? this.cam.display : 1) * k });
  }

  drawEffects(g,view={}) {
    const ctx = this.ctx, now = this.vt, z = this.cam.zoom;
    this.effects = this.effects.filter((f) => now - f.t0 < (f.duration || EFFECT_MS[f.type] || 700));
    const smokeCells=new Map(),smokeCell=p=>Math.floor(p.x/72)+':'+Math.floor(p.y/72);
    for(const f of this.effects)if(f.type==='gunsmoke'&&now>=f.t0){
      if(!view.revealAll&&view.pid!=null&&!g.s.players[view.pid]?.visible[Math.floor(f.y)*g.s.map.w+Math.floor(f.x)])continue;
      const key=smokeCell(this.cam.toScreen(f.x,f.y));smokeCells.set(key,(smokeCells.get(key)||0)+1);
    }
    for (const f of this.effects) {
      const age = now - f.t0;
      if (age < 0 || f.type === 'corpse' || f.type === 'ruin'||f.type==='ancientWreck'||f.type==='carrierSink'||f.type==='navySink') continue;
      const p = this.cam.toScreen(f.x, f.y);
      if(f.type==='transport'&&g.data.units[f.unitType]?.air){ctx.save();this.planeTransfer(g,view,f,age);ctx.restore();continue;}   // era 9: o avião pousa no porta-aviões ou decola dele
      if(f.type==='transport'&&!f.boarding&&f.para===undefined){   // era 9: quem desce do avião de transporte desce de paraquedas; era 10: do helicóptero de carga (landRadius), pela corda, sem paraquedas
        let plane=null,best=2.5;for(const u of g.s.entities.values())if(u.kind==='unit'&&u.owner===f.owner&&g.data.units[u.type].air&&g.data.units[u.type].transport){const d=Math.hypot(u.x-f.x,u.y-f.y);if(d<best){best=d;plane=u;}}
        const heli=!!plane&&!!g.data.units[plane.type].landRadius;
        f.para=!!plane&&!heli;f.heli=heli;if(plane){f.dropAlt=airAltOf(g,plane.type);f.duration=heli?HELI_DROP_MS:PARA_MS;}
      }
      if(f.type==='transport'&&f.para){ctx.save();this.paratrooper(g,view,f,age);ctx.restore();continue;}
      if(f.type==='transport'&&f.heli){ctx.save();this.heliDrop(g,view,f,age);ctx.restore();continue;}
      if(f.type==='transport'){
        const target=f.boarding?g.s.entities.get(f.shipId):null,t=Math.min(1,age/500),wx=f.x+((target?.x??f.x1)-f.x)*t,wy=f.y+((target?.y??f.y1)-f.y)*t,i=Math.floor(wy)*g.s.map.w+Math.floor(wx);
        if(!view.revealAll&&!g.s.players[view.pid]?.visible[i])continue;
        const q=this.cam.toScreen(wx,wy);ctx.save();ctx.translate(q.x,q.y-Math.sin(t*Math.PI)*4*z);ctx.scale(z,z);ctx.globalAlpha=f.boarding?1-t:t;paintPassenger(ctx,f.unitType,{...this.ownerStyle(g,f.owner),dir:dirFromDelta(f.x1-f.x,f.y1-f.y),anim:'walk',frame:Math.floor(t*10)});ctx.restore();continue;
      }
      if(f.type==='dhowSink'){if(!view.revealAll&&view.pid!=null&&!g.s.players[view.pid].visible[Math.floor(f.y)*g.s.map.w+Math.floor(f.x)])continue;ctx.save();ctx.translate(p.x,p.y);ctx.scale(z,z);paintDhowSink(ctx,{kind:f.shipKind||'dhow',cross:f.cross,dir:f.dir,color:this.ownerStyle(g,f.owner).color},age);ctx.restore();continue;}
      if(f.type==='clayChips'){
        const k=age/460;ctx.save();ctx.globalAlpha=(1-k)*.85;ctx.fillStyle='#98623f';
        for(let i=0;i<3;i++){const x=p.x+((f.ox||0)+(i-1)*(2+k*5))*z,y=p.y+((f.oy||0)-Math.sin(k*Math.PI)*5+i)*z;ctx.fillRect(x,y,1.8*z,1.2*z);}ctx.restore();
      }else if(f.type==='harvest'){
        const k=age/500;ctx.save();ctx.globalAlpha=(1-k)*.75;ctx.fillStyle='#d7c590';
        for(let i=0;i<3;i++){ctx.beginPath();ctx.ellipse(p.x+((f.ox||0)+(i-1)*(2+k*3))*z,p.y+((f.oy||0)-Math.sin(k*Math.PI)*4)*z,1.3*z,.7*z,i*.7,0,Math.PI*2);ctx.fill();}ctx.restore();
      }else if(f.type==='constructionDone'||f.type==='repairDone'){
        const k=age/1000,s=f.size;ctx.save();ctx.globalAlpha=1-k;ctx.strokeStyle=f.type==='repairDone'?'#bfe3ad':'#f6dda0';ctx.lineWidth=2;
        const corners=[[f.x,f.y],[f.x+s,f.y],[f.x+s,f.y+s],[f.x,f.y+s]].map(([x,y])=>this.cam.toScreen(x,y));
        ctx.beginPath();corners.forEach((q,i)=>i?ctx.lineTo(q.x,q.y):ctx.moveTo(q.x,q.y));ctx.closePath();ctx.stroke();ctx.restore();
      } else if(f.type==='lotLost'){   // capítulo 8 (rodada 50): o lote perdido, em vermelho, sobre a Fábrica de chips
        const k=age/1100;ctx.save();ctx.globalAlpha=1-k;ctx.font='600 13px Segoe UI, sans-serif';ctx.textAlign='center';
        const text='✕ '+this.i18n.t('ui.chips.lostTag');ctx.lineWidth=3;ctx.strokeStyle='#281818';ctx.fillStyle='#f2a090';
        ctx.strokeText(text,p.x,p.y-48*z-k*18);ctx.fillText(text,p.x,p.y-48*z-k*18);ctx.restore();
      } else if(f.type==='delivery'){
        const k=age/900;ctx.save();ctx.globalAlpha=1-k;ctx.font='600 13px Segoe UI, sans-serif';ctx.textAlign='center';
        const text='+'+Math.round(f.amount*100)/100+' '+this.i18n.t('res.'+(f.res||'wood'));
        ctx.lineWidth=3;ctx.strokeStyle='#282018';ctx.fillStyle='#f4dfa0';
        ctx.strokeText(text,p.x,p.y-48*z-k*18);ctx.fillText(text,p.x,p.y-48*z-k*18);ctx.restore();
      } else if (f.type === 'ping') {
        const k = age / 700;
        ctx.strokeStyle = f.color || `rgba(255,240,180,${1 - k})`; ctx.lineWidth = 2;
        ctx.globalAlpha = 1 - k;
        ctx.beginPath(); ctx.ellipse(p.x, p.y, (6 + 14 * k) * z, (3 + 7 * k) * z, 0, 0, Math.PI * 2); ctx.stroke();
        ctx.globalAlpha = 1;
      } else if (f.type === 'flag') {
        // estaca com bandeirola na cor do dono, no destino da ordem
        const k = age / EFFECT_MS.flag, st = g && g.s.players[f.pid] ? this.ownerStyle(g, f.pid) : { color: '#ffe9a8', shape: 'square' };
        ctx.save(); ctx.translate(p.x, p.y); ctx.scale(z, z);
        ctx.globalAlpha = k > 0.7 ? (1 - k) / 0.3 : 1;
        ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.ellipse(0, 0.5, 4, 1.8, 0, 0, Math.PI * 2); ctx.fill();
        flag(ctx, 0, 0, st.shape, st.color, 16, now / 110);
        ctx.restore();
      } else if (f.type === 'death') {
        const k = age / 700, big = f.kind === 'building' ? 2.2 : 1;
        ctx.fillStyle = `rgba(120,105,90,${0.55 * (1 - k)})`;
        for (let i = 0; i < 3; i++) {
          const a = i * 2.1 + k * 1.5;
          ctx.beginPath(); ctx.arc(p.x + Math.cos(a) * (4 + 10 * k) * big * z, p.y - (6 * k + 3) * big * z + Math.sin(a) * 3 * z, (5 + 9 * k) * big * z, 0, Math.PI * 2); ctx.fill();
        }
      } else if (f.type === 'dust') {
        const k = age / 520;
        ctx.fillStyle = `rgba(200,180,140,${0.4 * (1 - k)})`;
        ctx.beginPath(); ctx.ellipse(p.x + (f.ox || 0) * z, p.y + (f.oy || 0) * z - 3 * k * z, (2 + 6 * k) * z, (1 + 3 * k) * z, 0, 0, Math.PI * 2); ctx.fill();
      } else if (f.type === 'chips') {
        // lascas de madeira voando do tronco
        const k = age / 600;
        ctx.fillStyle = `rgba(214,176,110,${0.9 * (1 - k)})`;
        for (let i = 0; i < 4; i++) {
          const a = -0.4 - i * 0.6, v = 10 + i * 3;
          const x = p.x + ((f.ox || 0) + Math.cos(a) * v * k) * z, y = p.y + ((f.oy || 0) + Math.sin(a) * v * k + 26 * k * k) * z;
          ctx.fillRect(x, y, 1.6 * z, 1 * z);
        }
      } else if (f.type === 'gunshot' || f.type === 'gunsmoke') {
        // arcabuz: clarão curto na boca do cano, um risco curtíssimo e a nuvem que sobe e se desfaz
        if (!view.revealAll && view.pid != null && !g.s.players[view.pid].visible[Math.floor(f.y) * g.s.map.w + Math.floor(f.x)]) continue;
        const m = muzzleAt(this.cam, f), sa = airAltOf(g, f.sourceType);
        if (sa) { const q0 = this.cam.toScreen(f.x, f.y); m.x = q0.x; m.y = q0.y - sa * z; }   // era 8: o caça atira lá do alto
        if (f.type === 'gunshot') {
          const k = Math.min(1, age / (f.duration || EFFECT_MS.gunshot));
          if (age < 90) {
            const r = (4 + 3 * (1 - age / 90)) * z, glow = ctx.createRadialGradient(m.x, m.y, 0, m.x, m.y, r);
            glow.addColorStop(0, 'rgba(255,250,220,0.95)'); glow.addColorStop(0.45, 'rgba(255,190,80,0.8)'); glow.addColorStop(1, 'rgba(255,140,40,0)');
            ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(m.x, m.y, r, 0, Math.PI * 2); ctx.fill();
          }
          const te = f.target != null ? g.s.entities.get(f.target) : null, ta = te && te.kind === 'unit' ? airAltOf(g, te.type) : 0;   // o tiro contra o avião sobe até ele
          const q = this.cam.toScreen(f.x1 ?? f.x, f.y1 ?? f.y), tx = q.x, ty = q.y - (ta || 14) * z;
          const ax = m.x + (tx - m.x) * k, ay = m.y + (ty - m.y) * k, n = Math.hypot(tx - m.x, ty - m.y) || 1;
          ctx.strokeStyle = 'rgba(245,238,220,0.7)'; ctx.lineWidth = Math.max(0.8, 1 * z); ctx.lineCap = 'round';
          ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(ax - (tx - m.x) / n * 5 * z, ay - (ty - m.y) / n * 5 * z); ctx.stroke();
        } else {
          const k = age / EFFECT_MS.gunsmoke;
          for (let i = 0; i < 3; i++) {
            const t = Math.min(1, k * (1 + i * 0.25));
            const x = m.x + (m.cx * (3 + 6 * t) + (i - 1) * 2) * z, y = m.y + (m.cy * (3 + 6 * t) - 9 * t - i * 2) * z;
            ctx.fillStyle = `rgba(236,233,226,${(smokeOpacity(smokeCells.get(smokeCell(p))||1) * (1 - t)).toFixed(3)})`;
            ctx.beginPath(); ctx.ellipse(x, y, (2.5 + 5 * t + i) * z, (2 + 3.6 * t + i * 0.6) * z, 0, 0, Math.PI * 2); ctx.fill();
          }
        }
      } else if (f.type === 'bomb') {   // era 8 (rodada 41): a bomba cai do avião e explode no alvo; era 9: o bombardeiro pesado solta uma fieira de três
        const target = g.s.entities.get(f.target); if (target) { const c = center(target); f.x1 = c.x; f.y1 = c.y; }
        const bx0 = Math.floor(f.x1 ?? f.x), by0 = Math.floor(f.y1 ?? f.y);
        if (!view.revealAll && view.pid != null && !g.s.players[view.pid].visible[by0 * g.s.map.w + bx0]) continue;
        const fall = f.fall || Math.max(200, (f.duration || EFFECT_MS.bomb) - BOMB_BLAST_MS), q0 = this.cam.toScreen(f.x1 ?? f.x, f.y1 ?? f.y);
        const n = g.data.units[f.sourceType]?.art === 'heavyBomber' ? 3 : 1;
        for (let i = 0; i < n; i++) {
          const off = i - (n - 1) / 2, q = { x: q0.x + off * 11 * z, y: q0.y + off * 3.5 * z }, p0 = { x: p.x + off * 4 * z, y: p.y + off * 1.5 * z };
          if (age < fall) {
            const k = age / fall, sy = p0.y - airAltOf(g, f.sourceType) * z;
            const bx = p0.x + (q.x - p0.x) * k, by = sy + (q.y - 4 * z - sy) * k * k;
            ctx.fillStyle = '#25231f'; ctx.beginPath(); ctx.ellipse(bx, by, 1.3 * z, 2.6 * z, 0, 0, Math.PI * 2); ctx.fill();
          } else {
            const t = (age - fall) / BOMB_BLAST_MS, r = (5 + 15 * t) * z, cy = q.y - 6 * z;
            const gl = ctx.createRadialGradient(q.x, cy, 0, q.x, cy, r);
            gl.addColorStop(0, `rgba(255,236,170,${(0.95 * (1 - t)).toFixed(3)})`); gl.addColorStop(0.5, `rgba(240,140,50,${(0.7 * (1 - t)).toFixed(3)})`); gl.addColorStop(1, 'rgba(90,60,40,0)');
            ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(q.x, cy, r, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = `rgba(70,62,54,${(0.5 * (1 - t)).toFixed(3)})`;
            for (let j = 0; j < 4; j++) { const a = j * 1.6 + 0.4; ctx.beginPath(); ctx.arc(q.x + Math.cos(a) * r * 0.8, cy - t * 14 * z + Math.sin(a) * r * 0.3, (3 + 6 * t) * z, 0, Math.PI * 2); ctx.fill(); }
          }
        }
      } else if (f.type === 'rocket' || f.type === 'flak') {   // era 9 (rodada 43; render/aviation.js): o foguete da bazuca, a salva do lança-foguetes e o tiro antiaéreo
        const te = f.target != null ? g.s.entities.get(f.target) : null; if (te) { const tc = center(te); f.x1 = tc.x; f.y1 = tc.y; f.ta = te.kind === 'unit' ? airAltOf(g, te.type) : 0; }   // o avião abatido no estouro: a nuvem fica na altura dele
        const x1 = f.x1 ?? f.x, y1 = f.y1 ?? f.y, m = g.s.map, me = view.pid != null ? g.s.players[view.pid] : null;
        if (!view.revealAll && me && !me.visible[Math.floor(y1) * m.w + Math.floor(x1)] && !me.visible[Math.floor(f.y) * m.w + Math.floor(f.x)]) continue;
        const sdef = g.data.units[f.sourceType] || {}, art = sdef.art || f.sourceType, d8 = dirFromDelta(x1 - f.x, y1 - f.y), th = d8 * Math.PI / 4, ct = Math.cos(th), st = Math.sin(th);
        // a boca, em px do desenho no zoom 1: a frente dos trilhos, a ponta dos canos antiaéreos ou a boca da bazuca no ombro
        // direito (no ombro esquerdo nas direções espelhadas da figura, figures.js drawnDir)
        const mouth = art === 'rocketLauncher' ? [13, 0, 24] : art === 'aaGun' ? [13, 0, 31] : art === 'attackHelicopter' ? [5, (f.t0 | 0) % 2 ? 6.3 : -6.3, airAltOf(g, f.sourceType) - 2] : [10.6, d8 >= 3 && d8 <= 5 ? -4.4 : 4.4, 26.4].map(n=>n*personScale(f.sourceType));   // era 10: os casulos das asas do helicóptero, lá no alto
        const src = this.cam.toScreen(f.x, f.y), dst = this.cam.toScreen(x1, y1), ta = f.ta ?? (f.type === 'flak' ? 64 : 0);
        const a = { x: src.x + (mouth[0] * ct - mouth[1] * st) * z, y: src.y + ((mouth[0] * st + mouth[1] * ct) * 0.5 - mouth[2]) * z };
        const b = { x: dst.x, y: dst.y - (ta || (sdef.splash ? 2 : 9)) * z }, seed = Math.floor(f.t0) % 97;
        if (f.type === 'flak') paintFlakShot(ctx, a, b, age, f.flight || 200, z, seed);
        else paintRocketShot(ctx, a, b, age, f.flight || 200, z, sdef.splash ? 4 : 1, seed, sdef.splash ? { rx: sdef.splash.radius * TW * Math.SQRT1_2 * z, ry: sdef.splash.radius * TH * Math.SQRT1_2 * z } : null);
      } else if (COLD_AFTER[f.type] !== undefined) {   // era 10 (rodada 44; render/coldwar.js): o míssil anticarro guiado por fio, o terra-ar, o tático e o torpedo
        const te = f.target != null ? g.s.entities.get(f.target) : null; if (te) { const tc = center(te); f.x1 = tc.x; f.y1 = tc.y; f.ta = te.kind === 'unit' ? airAltOf(g, te.type) : 0; }
        const x1 = f.x1 ?? f.x, y1 = f.y1 ?? f.y, m = g.s.map, me = view.pid != null ? g.s.players[view.pid] : null;
        if (!view.revealAll && me && !me.visible[Math.floor(y1) * m.w + Math.floor(x1)] && !me.visible[Math.floor(f.y) * m.w + Math.floor(f.x)]) continue;
        const sdef = g.data.units[f.sourceType] || {}, d8 = dirFromDelta(x1 - f.x, y1 - f.y), src = this.cam.toScreen(f.x, f.y), dst = this.cam.toScreen(x1, y1), seed = Math.floor(f.t0) % 97;
        const mz = coldwarMuzzle(sdef.art || f.sourceType, d8) || [0, -14], a = { x: src.x + mz[0] * z*personScale(f.sourceType), y: src.y + mz[1] * z*personScale(f.sourceType) };
        const b = { x: dst.x, y: dst.y - ((f.ta ?? 0) || (f.type === 'torpedo' ? 0 : f.type === 'missile' ? 2 : 9)) * z };
        if (f.type === 'atgm') paintAtgmShot(ctx, a, b, age, f.flight || 600, z, seed);
        else if (f.type === 'sam') paintSamShot(ctx, a, b, age, f.flight || 500, z, seed);
        else if (f.type === 'missile') paintMissileShot(ctx, a, b, age, f.flight || 1100, z, seed, sdef.splash ? { rx: sdef.splash.radius * TW * Math.SQRT1_2 * z, ry: sdef.splash.radius * TH * Math.SQRT1_2 * z } : null);
        else paintTorpedoShot(ctx, a, b, age, f.flight || 600, z, seed);
      } else if (f.type === 'launch') {   // era 10: o foguete do satélite sobe da Base de lançamento, só onde quem olha enxerga
        if (!view.revealAll && view.pid != null && !g.s.players[view.pid]?.visible[Math.floor(f.y) * g.s.map.w + Math.floor(f.x)]) continue;
        paintRocketLaunch(ctx, { x: p.x + LAUNCH_ROCKET.x * z, y: p.y + LAUNCH_ROCKET.y * z }, age, z, g.s.players[f.owner] ? this.ownerStyle(g, f.owner).color : '#8a7a55', f.id || 0);
      } else if (f.type === 'launchFail') {   // capítulo 7 (rodada 49): o foguete que explode na subida
        if (!view.revealAll && view.pid != null && !g.s.players[view.pid]?.visible[Math.floor(f.y) * g.s.map.w + Math.floor(f.x)]) continue;
        paintRocketFailure(ctx, { x: p.x + LAUNCH_ROCKET.x * z, y: p.y + LAUNCH_ROCKET.y * z }, age, z, g.s.players[f.owner] ? this.ownerStyle(g, f.owner).color : '#8a7a55', f.id || 0);
      } else if (f.type === 'arrow' || f.type === 'stone' || f.type === 'cannon') {
        // flecha ou bala de barro em arco baixo, de quem atira até o alvo
        const target=g.s.entities.get(f.target);if(target){const c=center(target);f.x1=c.x;f.y1=c.y;}
        if(['dhow','prau','nau','junk'].includes(f.sourceType)){const d=dirFromDelta(f.x1-f.x,f.y1-f.y)*Math.PI/4;p.x+=Math.cos(d)*21*z;p.y+=(Math.sin(d)*11+4)*z;}
        const k = Math.min(1, age / (f.duration || EFFECT_MS.arrow)), q = this.cam.toScreen(f.x1, f.y1);
        const mx=Math.floor(f.x+(f.x1-f.x)*k),my=Math.floor(f.y+(f.y1-f.y)*k);
        if(!view.revealAll&&view.pid!=null&&!g.s.players[view.pid].visible[my*g.s.map.w+mx])continue;
        const ax = p.x + (q.x - p.x) * k, ay = p.y + (q.y - p.y) * k - (Math.sin(k * Math.PI) * 18 + 16*personScale(f.sourceType)) * z;
        const bx = p.x + (q.x - p.x) * Math.max(0, k - 0.14), by = p.y + (q.y - p.y) * Math.max(0, k - 0.14) - (Math.sin(Math.max(0, k - 0.14) * Math.PI) * 18 + 16*personScale(f.sourceType)) * z;
        if (f.type === 'cannon') {   // bola de ferro, com rastro de fumaça
          ctx.strokeStyle = 'rgba(210,205,195,.55)'; ctx.lineWidth = Math.max(1.4, 2.4 * z); ctx.lineCap = 'round';
          ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(ax, ay); ctx.stroke();
          ctx.fillStyle = '#1d1a18'; ctx.beginPath(); ctx.arc(ax, ay, Math.max(1.5, 2.3 * z), 0, Math.PI * 2); ctx.fill();
          continue;
        }
        if (f.type === 'stone') {   // bala oval de barro, com rastro curto
          ctx.strokeStyle = 'rgba(70,48,28,.45)'; ctx.lineWidth = Math.max(1, 1.4 * z); ctx.lineCap = 'round';
          ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(ax, ay); ctx.stroke();
          ctx.fillStyle = '#8a6a44'; ctx.strokeStyle = '#2c2015'; ctx.lineWidth = Math.max(.6, .7 * z);
          ctx.beginPath(); ctx.ellipse(ax, ay, 2.1 * z, 1.5 * z, Math.atan2(ay - by, ax - bx), 0, Math.PI * 2); ctx.fill(); ctx.stroke();
          continue;
        }
        ctx.strokeStyle = '#2c2015'; ctx.lineWidth = Math.max(1, 1.1 * z); ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(ax, ay); ctx.stroke();
      } else if (f.type === 'hit') {
        // faísca: traços curtos irradiando do ponto do golpe
        const k = age / EFFECT_MS.hit, h = f.unit ? 20 : 10;
        ctx.strokeStyle = `rgba(255,236,170,${1 - k})`; ctx.lineWidth = Math.max(1, 1.3 * z); ctx.lineCap = 'round';
        ctx.beginPath();
        for (let i = 0; i < 5; i++) {
          const a = i * 1.26 + 0.4, r0 = (2 + 7 * k) * z, r1 = (5 + 9 * k) * z;
          ctx.moveTo(p.x + Math.cos(a) * r0, p.y - h * z + Math.sin(a) * r0 * 0.6); ctx.lineTo(p.x + Math.cos(a) * r1, p.y - h * z + Math.sin(a) * r1 * 0.6);
        }
        ctx.stroke();
      } else if (f.type === 'fish') {
        const k = age / EFFECT_MS.fish, fl = f.flip || 1;
        const x = p.x + (k - 0.5) * 14 * fl * z, y = p.y - Math.sin(k * Math.PI) * 11 * z;
        ctx.save(); ctx.translate(x, y); ctx.rotate(fl * (0.5 - k) * 1.4);
        ctx.fillStyle = '#5d6b78'; ctx.beginPath(); ctx.ellipse(0, 0, 3.2 * z, 1.3 * z, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#c9d4da'; ctx.beginPath(); ctx.ellipse(0, 0.5 * z, 2.4 * z, 0.6 * z, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#5d6b78'; ctx.beginPath(); ctx.moveTo(-2.8 * z * fl, 0); ctx.lineTo(-4.6 * z * fl, -1.6 * z); ctx.lineTo(-4.6 * z * fl, 1.6 * z); ctx.closePath(); ctx.fill();
        ctx.restore();
        for (const [kk, dx] of [[0.1, -7], [0.85, 7]]) {
          const r = Math.abs(k - kk) < 0.3 ? (Math.abs(k - kk) / 0.3) : -1;
          if (r < 0) continue;
          ctx.strokeStyle = `rgba(230,244,250,${0.6 * (1 - r)})`; ctx.lineWidth = Math.max(1, z);
          ctx.beginPath(); ctx.ellipse(p.x + dx * fl * z, p.y, (2 + 6 * r) * z, (1 + 3 * r) * z, 0, 0, Math.PI * 2); ctx.stroke();
        }
      }
    }
  }

  // Seta do tutorial sobre o ponto onde agir; o anel no chão pulsa (parado se o sistema
  // pede menos movimento).
  tutorialMarker(g, view) {
    const mk = view.marker;
    let x = mk.x, y = mk.y;
    if (mk.id) {
      const e = g.s.entities.get(mk.id);
      if (!e) return;
      const c = e.kind === 'unit' ? this.pos(e, view) : center(e);
      x = c.x; y = c.y;
    }
    const ctx = this.ctx, z = this.cam.zoom, p = this.cam.toScreen(x, y);
    this.still ??= matchMedia('(prefers-reduced-motion: reduce)').matches;
    const k = this.still ? 0.5 : (Math.sin(this.t / 220) + 1) / 2;
    ctx.strokeStyle = '#ffe08a'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(p.x, p.y, (11 + 6 * k) * z, (5.5 + 3 * k) * z, 0, 0, Math.PI * 2); ctx.stroke();
    const tip = p.y - (mk.lift + 6 * k) * z, s = z;
    ctx.fillStyle = '#ffe08a'; ctx.strokeStyle = '#3a2a10'; ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(p.x, tip); ctx.lineTo(p.x - 9 * s, tip - 11 * s); ctx.lineTo(p.x - 3.5 * s, tip - 11 * s);
    ctx.lineTo(p.x - 3.5 * s, tip - 22 * s); ctx.lineTo(p.x + 3.5 * s, tip - 22 * s); ctx.lineTo(p.x + 3.5 * s, tip - 11 * s);
    ctx.lineTo(p.x + 9 * s, tip - 11 * s); ctx.closePath(); ctx.fill(); ctx.stroke();
  }

  placementGhost(g, view) {
    const ctx = this.ctx, pl = view.placement;
    if (pl.x === undefined) return;
    const def = g.data.buildings[pl.type];
    const s = def.size;
    const preview = { type: pl.type, size: s };
    const style = { ...this.ownerStyle(g, view.pid), complete: true, progress: 1 };
    // Traçado de muralha arrastado: um fantasma por tile; senão, só o tile sob o cursor.
    const tiles = pl.line && pl.line.length ? pl.line : [{ x: pl.x, y: pl.y, ok: pl.ok }];
    for (const t of tiles) {
      if(['wall','gate'].includes(pl.type))style.wallMask=connectionMask(g,{x:t.x,y:t.y,owner:view.pid},n=>this.isVisible(g,g.s.players[view.pid],n),tiles);
      const pos = this.device(this.cam.toScreen(t.x + s / 2, t.y + s / 2));
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      if (!def.unrail) this.blit(buildingKey(preview, style), buildingBox(pl.type, s),   // tirar trilho (capítulo 5): só a marca no chão
        (surface) => paintBuilding(surface, preview, style), pos, 1, t.ok ? 0.58 : 0.28,
        this.cam.animating ? { k: this.cam.display } : null);
      ctx.restore();
      const pts = [[t.x, t.y], [t.x + s, t.y], [t.x + s, t.y + s], [t.x, t.y + s]].map(([x, y]) => this.cam.toScreen(x, y));
      ctx.fillStyle = t.ok ? (def.unrail ? 'rgba(230,150,50,0.42)' : 'rgba(90,200,110,0.35)') : 'rgba(220,70,60,0.4)';
      ctx.strokeStyle = t.ok ? '#bff0c8' : '#ffb4a8';
      ctx.lineWidth = 2;
      ctx.setLineDash(t.ok ? [] : [6, 4]);           // tracejado = inválido (não só cor)
      ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.setLineDash([]);
    }
    if (def.airSight) this.radarRange(def.airSight, pl.x + s / 2, pl.y + s / 2, 0.8);   // era 9: o alcance da Estação de radar ao escolher o lugar
    const pts = [[pl.x, pl.y], [pl.x + s, pl.y], [pl.x + s, pl.y + s], [pl.x, pl.y + s]].map(([x, y]) => this.cam.toScreen(x, y));
    const size = Math.round(12 * (this.settings.textScale || 1));
    ctx.font = `600 ${size}px "Segoe UI", system-ui, sans-serif`;
    if (pl.line && pl.line.length > 1) {
      // quantos tramos do traçado são válidos e pagos
      const text = `${pl.count} × ${this.i18n.t(def.nameKey)}`;
      const w = ctx.measureText(text).width + 10, p = pts[0];
      ctx.fillStyle = 'rgba(20,30,16,0.8)'; ctx.fillRect(p.x - w / 2, p.y - size - 14, w, size + 8);
      ctx.fillStyle = '#dff5e0'; ctx.textAlign = 'center'; ctx.fillText(text, p.x, p.y - 9); ctx.textAlign = 'start';
    }
    if (!pl.ok && pl.reason) {
      const text = '✕ ' + this.i18n.t(pl.reason);
      const w = ctx.measureText(text).width + 10;
      const p = pts[2];
      ctx.fillStyle = 'rgba(40,10,8,0.85)'; ctx.fillRect(p.x - w / 2, p.y + 6, w, size + 8);
      ctx.fillStyle = '#ffd9d2'; ctx.textAlign = 'center'; ctx.fillText(text, p.x, p.y + size + 9); ctx.textAlign = 'start';
    }
  }

  // ---------------------------------------------------------- seleção

  pick(g, pid, sx, sy, view) {
    const me = g.s.players[pid];
    const w = this.cam.toWorld(sx, sy);
    let best = null, bestScore = Infinity;
    for (const e of g.s.entities.values()) {
      if (!this.isVisible(g, me, e) && !(e.kind === 'building' && me.seen.has(e.id)) && !(e.kind === 'node' && me.explored[e.y * g.s.map.w + e.x])) continue;
      let score = Infinity;
      if (e.kind === 'unit') {
        const c = this.pos(e, view);
        const p = this.cam.toScreen(c.x, c.y);
        const alt = airAltOf(g, e.type);   // o avião (era 8) se escolhe no alto, onde é desenhado
        const art9 = g.data.units[e.type].art, big = art9 === 'carrier' || art9 === 'frigate' ? 2 : art9 === 'heavyBomber' || art9 === 'transportPlane' ? 1 : 0;   // era 9: o porta-aviões e os aviões grandes; era 10, a fragata
        const d = Math.hypot(p.x - sx, p.y - (alt ? alt + 4 : e.ship ? (big === 2 ? 18 : 26) : 17) * this.cam.zoom - sy);
        if (d < (alt ? (big ? 42 : 30) : e.ship ? (big === 2 ? 64 : 36) : 20) * this.cam.zoom) score = d - 100 - (alt ? 5 : 0);   // unidades têm prioridade; navios são maiores; o avião fica por cima
        if (score === Infinity && e.trade && e.trade.path && g.data.units[e.type].class === 'train') {   // capítulo 5: os vagões atrás da locomotiva também selecionam o trem
          for(const car of trainPoses(c,e.trade)){
            const q=this.cam.toScreen(car.x,car.y),d2=Math.hypot(q.x-sx,q.y-8*this.cam.zoom-sy);
            if(d2<18*this.cam.zoom)score=Math.min(score,d2-100);
          }
        }
      } else {
        const sz = entitySize(e);
        if (w.x >= e.x && w.x < e.x + sz && w.y >= e.y && w.y < e.y + sz) score = 0;
        else {
          const c = center(e);
          const p = this.cam.toScreen(c.x, c.y);
          const hgt = (e.kind === 'building' ? this.buildingTop(e,g) - sz * TH / 2 : 30) * this.cam.zoom;
          const halfW = (sz * TW / 2) * this.cam.zoom * 0.8;
          if (Math.abs(sx - p.x) < halfW && sy < p.y && sy > p.y - hgt - sz * TH / 2 * this.cam.zoom) score = 50;
        }
      }
      if (score < bestScore) { bestScore = score; best = e; }
    }
    return best;
  }

  unitsInRect(g, pid, r, view) {
    const out = [];
    const x0 = Math.min(r.x0, r.x1), x1 = Math.max(r.x0, r.x1), y0 = Math.min(r.y0, r.y1), y1 = Math.max(r.y0, r.y1);
    for (const e of g.s.entities.values()) {
      if (e.kind !== 'unit' || e.owner !== pid || ['boat', 'caravan', 'train'].includes(g.data.units[e.type].class)) continue;   // barcos, caravanas e trens não entram na seleção em caixa
      const c = this.pos(e, view);
      const p = this.cam.toScreen(c.x, c.y);
      p.y -= airAltOf(g, e.type) * this.cam.zoom;   // o avião (era 8) conta onde é desenhado, no alto
      if (p.x >= x0 && p.x <= x1 && p.y - 12 >= y0 - 12 && p.y - 12 <= y1) out.push(e);
    }
    return out;
  }

  onScreen(g, e) {
    const c = center(e);
    const p = this.cam.toScreen(c.x, c.y);
    return p.x >= 0 && p.y >= 0 && p.x <= this.cam.w && p.y <= this.cam.h;
  }
}








