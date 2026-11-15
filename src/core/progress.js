// Progressão da campanha entre missões, guardada no perfil (fora da partida): o resultado de
// cada missão, qual é a próxima, o que ela herda e o fim do capítulo. Funções puras sobre o
// objeto de progresso { missions: { 'campanha/missão': resultado } }; quem grava é
// ui/profile.js. A herança (técnicas já dominadas mais baratas; recursos a mais pelos
// objetivos cumpridos) é só do jogador humano e só quando ele continua com a mesma cidade,
// ou, nas campanhas que trocam de casa a cada missão, do mesmo lado; ao mudar de cidade ou de
// lado (transição de perspectiva), nada se herda — ficha "A casa de Ur-Nanshe".

import { dataForChapter } from './chapters.js';

export function missionKey(campaignId, missionId) {
  return campaignId + '/' + missionId;
}

export function missionResult(progress, campaignId, missionId) {
  return (progress && progress.missions && progress.missions[missionKey(campaignId, missionId)]) || null;
}

function missionsOf(data, campaignId) {
  const camp = data.campaigns[campaignId];
  return camp ? camp.missions : [];
}

export function missionIndex(data, campaignId, missionId) {
  return missionsOf(data, campaignId).findIndex((m) => m.id === missionId);
}

export function previousMission(data, campaignId, missionId) {
  const i = missionIndex(data, campaignId, missionId);
  return i > 0 ? missionsOf(data, campaignId)[i - 1] : null;
}

export function nextMission(data, campaignId, missionId) {
  const i = missionIndex(data, campaignId, missionId);
  const ms = missionsOf(data, campaignId);
  return i >= 0 && i + 1 < ms.length ? ms[i + 1] : null;
}

// 'available' (a primeira, ou a anterior já tem resultado), 'locked', 'done' (vencida) ou
// 'lost' (jogada e perdida; a seguinte abre do mesmo jeito — é aí que entra a transição).
export function missionState(data, progress, campaignId, missionId) {
  const r = missionResult(progress, campaignId, missionId);
  if (r) return r.won ? 'done' : 'lost';
  const prev = previousMission(data, campaignId, missionId);
  if (!prev) return 'available';
  return missionResult(progress, campaignId, prev.id) ? 'available' : 'locked';
}

// Primeira missão sem resultado (ou null quando todas têm).
export function nextOpenMission(data, progress, campaignId) {
  return missionsOf(data, campaignId).find((m) => !missionResult(progress, campaignId, m.id)) || null;
}

export function campaignComplete(data, progress, campaignId) {
  const ms = missionsOf(data, campaignId);
  return ms.length > 0 && ms.every((m) => missionResult(progress, campaignId, m.id));
}

// Guarda o resultado de uma missão (conta as tentativas); devolve o progresso.
export function recordResult(progress, campaignId, missionId, result) {
  progress.missions ||= {};
  const k = missionKey(campaignId, missionId);
  const old = progress.missions[k];
  progress.missions[k] = { ...result, attempts: (old ? old.attempts || 0 : 0) + 1, at: result.at || Date.now() };
  return progress;
}

// A técnica serve a quem conduz `faction` no cenário? As condições que a escondem em
// rules.techStatus (fora do capítulo ou da região, de outra facção, fora da época da missão) e
// as técnicas que o cenário já dá no começo, só com os dados, antes de a partida existir: a
// herança lista e desconta só o que vale na missão seguinte.
function techUsableIn(data, scenarioId, faction, techId) {
  const scn = data.scenarios[scenarioId];
  if (!scn) return true;
  const t = dataForChapter(data, scn.chapter, scn.region).techs[techId];
  if (!t || t.off || (t.factions && !t.factions.includes(faction))) return false;
  const ch = scn.chapter || 1;
  if (t.chapter && !(Array.isArray(t.chapter) ? t.chapter.includes(ch) : t.chapter === ch)) return false;
  if ((scn.techsOff || []).includes(techId)) return false;
  const pl = scn.players.find((p) => p.faction === faction);
  return ![...((scn.start && scn.start.techs) || []), ...((pl && pl.techs) || [])].includes(techId);
}

// O que a missão herda da anterior, para quem conduz `faction` (id da facção): null sem
// missão anterior jogada. prev resume o resultado anterior (para os eventos da missão);
// techs são as técnicas pesquisadas lá que ainda servem aqui (custo −20%, tempo −25%);
// bonuses somam os recursos dos objetivos cumpridos que a campanha lista em legacy.bonuses.
// Quem herda: nas campanhas de uma casa só (capítulos 1 a 3), a mesma facção; nas que trocam
// de casa a cada missão (legacy.acrossFactions: o Índico, o Japão e o vapor), o mesmo lado,
// isto é, a mesma posição no cenário. Mudar de casa no primeiro caso, ou de lado no segundo,
// é a transição de perspectiva, e nada se herda; prev.newHouse diz que a casa mudou e o lado não.
export function legacyFor(data, progress, campaignId, missionId, faction) {
  const prev = previousMission(data, campaignId, missionId);
  if (!prev) return null;
  const r = missionResult(progress, campaignId, prev.id);
  if (!r) return null;
  const rules = data.campaigns[campaignId].legacy || {};
  const cur = missionsOf(data, campaignId)[missionIndex(data, campaignId, missionId)];
  const side = (m, fac) => { const sc = data.scenarios[m.scenario]; return sc ? sc.players.findIndex((p) => p.faction === fac) : -1; };
  const known = !!faction && !!r.perspective;
  const switched = known && (rules.acrossFactions ? side(prev, r.perspective) !== side(cur, faction) : faction !== r.perspective);
  const newHouse = known && !switched && faction !== r.perspective;
  const bonuses = {};
  if (!switched) {
    for (const [objId, st] of Object.entries(r.objectives || {})) {
      if (st !== 'done') continue;
      const b = (rules.bonuses || {})[objId];
      if (!b) continue;
      for (const [res, n] of Object.entries(b)) bonuses[res] = (bonuses[res] || 0) + n;
    }
  }
  const techs = switched ? [] : (r.techs || []).filter((t) => data.techs[t] && (!faction || techUsableIn(data, cur.scenario, faction, t)));
  return {
    from: prev.id,
    prev: { won: !!r.won, victoryType: r.victoryType || null, minutes: r.minutes || 0, perspective: r.perspective || null, switched, newHouse },
    techs, bonuses,
  };
}

// O que um capítulo deixa na primeira missão do seguinte (campaigns[id].chapterLegacy): não é
// herança de Estado, porque o Estado é outro; a cidade que o jogador conduziu no capítulo
// anterior só resiste mais, um soldado a mais por missão vencida. Null sem resultados guardados.
export function chapterLegacyFor(data, progress, campaignId, missionId) {
  const camp = data.campaigns[campaignId];
  if (!camp || !camp.chapterFrom || !camp.chapterLegacy || previousMission(data, campaignId, missionId)) return null;
  const from = data.campaigns[camp.chapterFrom];
  const results = (from ? from.missions : []).map((m) => missionResult(progress, camp.chapterFrom, m.id)).filter(Boolean);
  if (!results.length) return null;
  const last = results[results.length - 1];
  const wins = results.filter((r) => r.won && r.perspective === last.perspective).length;
  const rule = camp.chapterLegacy;
  return {
    from: camp.chapterFrom,
    faction: last.perspective,
    city: rule.cities[last.perspective] || null,
    wins, played: results.length,
    garrison: Math.min(rule.maxGarrison, wins * rule.garrisonPerWin),
  };
}

// Aplica a herança ao jogador humano de uma partida já criada (chamado por startCampaign).
export function applyLegacy(g, pid, legacy) {
  const p = g.s.players[pid];
  if (!p || !legacy) return;
  p.legacyTechs = (legacy.techs || []).filter((t) => !p.techs[t]);
  for (const [res, n] of Object.entries(legacy.bonuses || {})) p.resources[res] = (p.resources[res] || 0) + n;
}
