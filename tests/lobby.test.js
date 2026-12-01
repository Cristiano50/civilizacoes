import { describe, it, assert } from './harness.js';
import { data } from './helpers.js';
import { CAMPAIGN_CARDS, plannedChapters } from '../src/ui/lobby.js';

// Rodada 48: o menu tinha as campanhas em três colunas, e a do capítulo 6 caía sozinha numa terceira fileira,
// abaixo da tela; os capítulos 7 e 8, só planejados, não apareciam fora da biblioteca recolhida. Agora são duas
// fileiras de quatro, com um cartão dos próximos capítulos tirado de data/intros.json. A disposição na tela é
// conferida em tests/lobby-ui.js, no jogo aberto.
describe('Menu: todos os capítulos à vista', () => {
  it('cada campanha dos dados tem um cartão no menu, fora o tutorial', async () => {
    const d = await data();
    for (const id of Object.keys(d.campaigns)) if (id !== 'tutorial') assert.ok(CAMPAIGN_CARDS[id], id + ' sem cartão no menu');
    assert.equal(new Set(Object.values(CAMPAIGN_CARDS)).size, Object.keys(CAMPAIGN_CARDS).length, 'dois cartões com o mesmo id');
  });

  it('cada capítulo jogável tem campanha no menu; os outros vão, em ordem, ao cartão dos próximos', async () => {
    const d = await data();
    const covered = new Set(Object.keys(CAMPAIGN_CARDS).map((id) => d.campaigns[id].chapter || 1));
    for (const c of d.intros.chapters) if (c.status === 'playable') assert.ok(covered.has(c.n), 'capítulo ' + c.n + ' sem campanha no menu');
    const planned = plannedChapters(d.intros).map((c) => c.n);
    assert.deepEqual(planned, d.intros.chapters.filter((c) => c.status !== 'playable').map((c) => c.n).sort((a, b) => a - b));
    assert.ok(planned.every((n) => !covered.has(n)), 'capítulo planejado com campanha no menu');
    assert.deepEqual(plannedChapters({ chapters: [{ n: 8, status: 'planned' }, { n: 2, status: 'playable' }, { n: 7, status: 'planned' }] }).map((c) => c.n), [7, 8]);
    assert.deepEqual(plannedChapters(null), []);
  });

  it('os textos do cartão dos próximos capítulos existem nos dois idiomas', async () => {
    const d = await data();
    for (const lang of ['pt-BR', 'en']) {
      const dict = await (await fetch(new URL('../data/locales/' + lang + '.json', import.meta.url))).json();
      for (const k of ['menu.chapterN', 'menu.nextChapters', 'menu.inPreparation', 'menu.nextText']) assert.ok(dict[k], lang + ': ' + k);
      assert.ok(dict['menu.chapterN'].includes('{n}'), lang + ': número do capítulo');
      for (const c of plannedChapters(d.intros)) assert.ok(dict[c.titleKey], lang + ': ' + c.titleKey);
    }
  });
});
