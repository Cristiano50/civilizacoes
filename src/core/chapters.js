// Do capítulo 3 em diante a região é outra e as mesmas regras têm outros nomes: o Complexo do templo
// vira a Corte do mansa, o Bronze vira o Ferro. Cada item dos dados pode trazer um bloco `ch3` com o
// que muda ali (nome, descrição, ficha, custo, requisitos); a partida usa uma cópia dos dados com os
// blocos aplicados. Os dados originais não mudam, e os capítulos 1 e 2 seguem com o mesmo objeto.

const TABLES = ['buildings', 'units', 'techs', 'nodes'];
// Regiões dentro de um capítulo (capítulo 4: o Índico e o Japão). O cenário com `region` usa os blocos com
// essa chave em vez de `chN`, e o item com `off: true` fica fora da região (rules.inChapter). Sem `region`,
// nada muda: os blocos `ch4` continuam valendo para o Índico.
export const REGIONS = ['jp'];
const memo = new WeakMap();

function overlay(table, key) {
  let copy = null;
  for (const [id, def] of Object.entries(table || {})) {
    if (!def || typeof def !== 'object' || !def[key]) continue;
    copy ||= { ...table };
    copy[id] = { ...def, ...def[key] };
  }
  return copy;
}

export function dataForChapter(data, chapter, region = null) {
  if ((!chapter || chapter < 3) && !region) return data;
  let byChapter = memo.get(data);
  if (!byChapter) memo.set(data, (byChapter = new Map()));
  const key = region || 'ch' + chapter;
  if (byChapter.has(key)) return byChapter.get(key);
  const out = { ...data };
  for (const t of TABLES) {
    const copy = overlay(data[t], key);
    if (copy) out[t] = copy;
  }
  if (data.decrees) {
    const copy = overlay(data.decrees.decrees, key);
    if (copy) out.decrees = { ...data.decrees, decrees: copy };
  }
  if (data.seasons && data.seasons[key]) out.seasons = { ...data.seasons, ...data.seasons[key] };   // o calendário da região (capítulo 4: as monções; Japão: as chuvas)
  byChapter.set(key, out);
  return out;
}

// Todos os blocos `chN` dos dados, para a validação de textos e referências.
export function chapterBlocks(data) {
  const out = [];
  for (const t of TABLES) for (const [id, def] of Object.entries(data[t] || {})) {
    for (const k of Object.keys(def || {})) if (/^ch[0-9]+$/.test(k) || REGIONS.includes(k)) out.push({ table: t, id, block: def[k] });
  }
  for (const [id, def] of Object.entries((data.decrees && data.decrees.decrees) || {})) {
    for (const k of Object.keys(def || {})) if (/^ch[0-9]+$/.test(k) || REGIONS.includes(k)) out.push({ table: 'decrees', id, block: def[k] });
  }
  return out;
}
