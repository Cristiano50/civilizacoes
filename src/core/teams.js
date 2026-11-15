// Equipes (rodada 30; data/scenarios.json free_four; ficha "Quatro cidades e duas alianças"). Na partida livre de
// quatro jogadores, todos contra todos (cada um é a própria equipe) ou dois contra dois (players[pid].team). Sem
// `team`, o jogador é a própria equipe: com dois jogadores, aliado é só ele mesmo e hostil é o outro, como sempre foi;
// o jogador das cidades independentes (capítulo 2) também é a própria equipe, hostil a todos.

// Modos de equipe da partida livre com N cidades (rodada 33): todos contra todos sempre; metades com N par (no mapa de
// quatro, 'duo', o dois contra dois da rodada 30); duplas com N par a partir de 6; trios com 6 e 9.
export function teamModes(N) {
  const out = ['ffa'];
  if (N === 4) out.push('duo');
  else if (N % 2 === 0 && N >= 6) out.push('halves', 'pairs');
  if (N === 6 || N === 9) out.push('trios');
  return out;
}

// A equipe de cada jogador (A, B, C...), na ordem dos jogadores, ou null em todos contra todos. Os aliados ficam lado a
// lado: no anel, cidades vizinhas; no mapa de quatro, as duas metades.
export function teamPlan(N, mode) {
  if (N < 4) return null;
  const size = mode === 'halves' || mode === 'duo' ? N / 2 : mode === 'pairs' ? 2 : mode === 'trios' ? 3 : 0;
  if (!size || !Number.isInteger(size) || N % size || N / size < 2) return null;
  return Array.from({ length: N }, (_, i) => 'ABCDE'[Math.floor(i / size)]);
}

export function teamOf(g, pid) {
  const p = g.s.players[pid];
  return p && p.team ? p.team : pid;
}

// Diplomacia entre várias cidades (rodada 36, core/relations.js): com g.s.relations, cada par está em guerra, em paz ou
// aliado, e o par decide; sem ele, as equipes fixas de antes. O estado é lido aqui, sem importar core/relations.js.
function pairState(g, a, b) {
  const p = g.s.relations.pairs[a < b ? a + ':' + b : b + ':' + a];
  return p ? p.state : 'war';
}

// Mesmo dono, ou dois donos de verdade na mesma equipe (com a diplomacia entre várias cidades, aliados). A natureza (0)
// não é aliada de ninguém.
export function allied(g, a, b) {
  if (a === b) return true;
  if (!a || !b) return false;
  return g.s.relations ? pairState(g, a, b) === 'alliance' : teamOf(g, a) === teamOf(g, b);
}

// Dois donos de verdade (não a natureza) de equipes diferentes; com a diplomacia entre várias cidades, em guerra. Na paz,
// nem aliados nem hostis: ninguém ataca nem vê pelo outro.
export function hostile(g, a, b) {
  if (!a || !b || a === b) return false;
  return g.s.relations ? pairState(g, a, b) === 'war' : !allied(g, a, b);
}

// Todos da lista aliados dois a dois (a vitória conjunta; com as equipes, o mesmo que todos na equipe do primeiro).
export function allAllied(g, list) {
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) if (!allied(g, list[i], list[j])) return false;
  return true;
}

// Jogadores que disputam a partida (sem o neutro das cidades independentes).
export function realPlayers(g) {
  const out = [];
  for (let pid = 1; pid < g.s.players.length; pid++) if (g.s.players[pid] && !g.s.players[pid].neutral) out.push(pid);
  return out;
}

// Rivais ainda na partida.
export function enemiesOf(g, pid) {
  return realPlayers(g).filter((q) => hostile(g, pid, q) && !g.s.players[q].defeated);
}

// Aliados ainda na partida (sem o próprio).
export function alliesOf(g, pid) {
  return realPlayers(g).filter((q) => q !== pid && allied(g, pid, q) && !g.s.players[q].defeated);
}

// Há equipes de mais de um jogador?
export function teamsOn(g) {
  const seen = new Set();
  for (const pid of realPlayers(g)) { const t = teamOf(g, pid); if (seen.has(t)) return true; seen.add(t); }
  return false;
}
