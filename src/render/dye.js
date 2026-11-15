// Tinta de facção. As folhas pintadas têm o saiote azul (Lagash) ou os detalhes vermelhos (Umma);
// as facções do capítulo 2 não têm folha própria. Na hora de pintar o sprite (uma vez por pose:
// depois ele fica no cache), os pixels da cor de base recebem a cor da facção, com a luz e a sombra
// da pintura. A pele e o bronze ficam fora dos arcos de matiz. Nada do estado do jogo passa por aqui.

const ramp = (x, a, b) => (x <= a ? 0 : x >= b ? 1 : (x - a) / (b - a));
const unit = (x) => Math.min(1, Math.max(0, x));

// Pertence ao arco [a, b] de matiz (pode cruzar o 360)? 1 dentro, cai a 0 em `soft` graus.
function inArc(h, a, b, soft) {
  const width = (b - a + 360) % 360, off = (h - a + 360) % 360;
  if (off <= width) return 1;
  return Math.max(0, 1 - Math.min(off - width, 360 - off) / soft);
}

// Cor média medida nas folhas: h, s e v são a referência para manter o claro e o escuro.
export const BASES = {
  blue: { arc: [200, 290], soft: 14, sat: [0.08, 0.16], h: 245, s: 0.35, v: 0.4 },
  red: { arc: [345, 16], soft: 4, sat: [0.55, 0.62], h: 5, s: 0.7, v: 0.45 },
};

// Qual cor de base esta folha tem. O arqueiro tem uma folha só, azul, para todas as facções.
export const dyeBase = (faction, type) => (type === 'archer' || faction === 'lagash' ? 'blue' : faction === 'umma' ? 'red' : null);

function hsvToRgb(h, s, v) {
  const c = v * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = v - c;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return [(r + m) * 255, (g + m) * 255, (b + m) * 255];
}

function tint(d, base, dye) {
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 8) continue;
    const r = d[i], g = d[i + 1], b = d[i + 2];
    const M = Math.max(r, g, b), c = M - Math.min(r, g, b);
    if (!c) continue;
    let h = (M === r ? ((g - b) / c) % 6 : M === g ? (b - r) / c + 2 : (r - g) / c + 4) * 60;
    if (h < 0) h += 360;
    const s = c / M, v = M / 255;
    const w = inArc(h, base.arc[0], base.arc[1], base.soft) * ramp(s, base.sat[0], base.sat[1]);
    if (w <= 0) {
      // Capítulo 3: pele, couro e bronze das folhas ficam em tons escuros de terra (dye.skin), com as luzes preservadas.
      if (dye.skin) {
        const k = inArc(h, 6, 46, 10) * ramp(s, 0.14, 0.3);
        if (k > 0) {
          const v2 = v * (dye.skin + (1 - dye.skin) * v * v * v);
          const [R, G, B] = hsvToRgb(Math.max(8, h - 6), unit(s * 1.04), unit(v2));
          d[i] = r + (R - r) * k; d[i + 1] = g + (G - g) * k; d[i + 2] = b + (B - b) * k;
        }
      }
      continue;
    }
    const delta = ((h - base.h + 540) % 360) - 180;   // guarda um pouco da variação de matiz da pintura
    const [R, G, B] = hsvToRgb((dye.h + delta * 0.4 + 360) % 360, unit((s / base.s) * dye.s), unit((v / base.v) * dye.v));
    d[i] = r + (R - r) * w; d[i + 1] = g + (G - g) * w; d[i + 2] = b + (B - b) * w;
  }
}

let scratch = null;
// Devolve um canvas (reaproveitado: usar antes da próxima chamada) com o recorte já tingido.
export function dyedFrame(image, sx, sy, sw, sh, dye, from) {
  if (!scratch) scratch = document.createElement('canvas');
  if (scratch.width !== sw || scratch.height !== sh) { scratch.width = sw; scratch.height = sh; }
  const x = scratch.getContext('2d', { willReadFrequently: true });
  x.clearRect(0, 0, sw, sh);
  x.drawImage(image, sx, sy, sw, sh, 0, 0, sw, sh);
  const im = x.getImageData(0, 0, sw, sh);
  tint(im.data, BASES[from], dye);
  x.putImageData(im, 0, 0);
  return scratch;
}

const unchanged = (b, d) => b.h === d.h && b.s === d.s && b.v === d.v && !d.skin;
// Como drawImage, com a tinta quando ela muda alguma coisa.
export function drawDyed(ctx, image, sx, sy, sw, sh, dx, dy, dw, dh, dye, from) {
  if (dye && from && !unchanged(BASES[from], dye)) {
    try { ctx.drawImage(dyedFrame(image, sx, sy, sw, sh, dye, from), 0, 0, sw, sh, dx, dy, dw, dh); return; }
    catch { /* canvas sem leitura de pixels: fica a cor da folha */ }
  }
  ctx.drawImage(image, sx, sy, sw, sh, dx, dy, dw, dh);
}
