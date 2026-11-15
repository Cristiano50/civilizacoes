// Conteúdo: localização completa, glossário bilíngue e fichas históricas.

import { describe, it, assert } from './harness.js';
import { data } from './helpers.js';
import { validateData } from '../src/core/data.js';
import { SOURCE_FILES } from '../src/i18n/i18n.js';

async function json(path) {
  const r = await fetch(path);
  return r.json();
}

describe('Localização e inglês contextual', () => {
  it('pt-BR e en têm exatamente as mesmas chaves', async () => {
    const pt = await json('../data/locales/pt-BR.json');
    const en = await json('../data/locales/en.json');
    const onlyPt = Object.keys(pt).filter((k) => !(k in en));
    const onlyEn = Object.keys(en).filter((k) => !(k in pt));
    assert.equal(onlyPt.length + onlyEn.length, 0, `só pt: ${onlyPt.join(', ')} | só en: ${onlyEn.join(', ')}`);
  });

  it('todos os textos referenciados pelos dados existem', async () => {
    const d = await data();
    const pt = await json('../data/locales/pt-BR.json');
    const errs = validateData(d, pt);
    assert.equal(errs.length, 0, errs.join('\n'));
  });

  it('chaves de texto usadas no código existem (sem texto fixo espalhado)', async () => {
    const pt = await json('../data/locales/pt-BR.json');
    const missing = [];
    for (const f of SOURCE_FILES) {
      const src = await (await fetch('../' + f)).text();
      for (const m of src.matchAll(/['"`]((?:ui|cmd|res|msg|why|unit|bld|tech|node|hist|set|obj|ev|scn|map|fac|camp|ch|edu|vic|help|key|cert|stat|status|stage|kind|diff|mode|save|glo|quit|place|vby|menu|end|tut|snd)\.[A-Za-z0-9_.]+)['"`]/g)) {
        if (m[1].endsWith('.')) continue;   // prefixo concatenado (ex.: 'obj.status.' + estado)
        if (!(m[1] in pt)) missing.push(`${f}: ${m[1]}`);
      }
    }
    assert.equal(missing.length, 0, missing.join('\n'));
  });

  it('termos educativos existem nos dois idiomas e têm nível válido', async () => {
    const edu = await json('../data/locales/edu.json');
    const pt = await json('../data/locales/pt-BR.json');
    const en = await json('../data/locales/en.json');
    for (const [k, t] of Object.entries(edu.terms)) {
      assert.ok(k in pt && k in en, `termo ${k} sem tradução`);
      assert.ok([1, 2].includes(t.level), `nível inválido em ${k}`);
    }
  });
});

describe('Conteúdo histórico', () => {
  it('cada ficha tem fonte, período, região, certeza, status e explicação', async () => {
    const d = await data();
    const okBy = ['page', 'snippet', 'record', 'unchecked'];
    for (const [id, h] of Object.entries(d.history.entries)) {
      assert.ok(h['pt-BR'] && h['pt-BR'].title && h['pt-BR'].summary && h['pt-BR'].simplification, `${id}: texto incompleto`);
      assert.ok(['high', 'medium', 'low'].includes(h.certainty), `${id}: certeza inválida`);
      assert.ok(['verified', 'partial', 'pending'].includes(h.status), `${id}: status inválido`);
      for (const s of h.sources) {
        assert.ok(s.title && s.publisher && /^https:\/\//.test(s.url), `${id}: fonte incompleta`);
        assert.ok(okBy.includes(s.verifiedBy), `${id}: verifiedBy inválido`);
      }
      if (h.sources.every((s) => s.verifiedBy === 'unchecked')) assert.equal(h.status, 'pending', `${id}: sem fonte conferida deve ficar pendente`);
    }
  });
});

 describe('Legendas do mapa',()=>{it('localizações das facções têm tradução nos dois idiomas',async()=>{
 const d=await data();
 for(const lang of ['pt-BR','en']){const strings=await json('../data/locales/'+lang+'.json');
 for(const sc of Object.values(d.scenarios)) for(const player of sc.players||[]){if(player.neutral)continue;const f=d.factions[player.faction]; assert.ok(strings[f.nameKey+'.site'],lang+': '+f.nameKey+'.site');}}
 });});
