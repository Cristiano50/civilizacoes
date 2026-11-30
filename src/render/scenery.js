import {retryArt} from './art-retry.js';
import {loadExpansionArt} from './expansion-art.js';
import {loadNatureArt} from './nature-art.js';
const images = new Map();
const types = ['center','house','granary','storehouse','farm','tablethouse','barracks','quay','monument','tree','palm','poplar','barranco','juncos','palha','lascas','estacas','seixos','stele','canal-1','canal-2','canal-3','farm-salt-medium','farm-salt-high'];

export async function loadScenery() {
  await Promise.all([loadExpansionArt(),loadNatureArt()]);
  await Promise.all(types.map(type => new Promise(resolve => {
    const img = new Image();
    img.onload = () => { images.set(type, img); resolve(); };
    img.onerror = retryArt(img, () => resolve());
    img.src = new URL(type==='house'?'../../art/painted/proportions/mudbrick-house.png':'../../art/cenario/' + type + '.png', import.meta.url);
  })));
}

// O pé do desenho acompanha a frente do lote, em qualquer nível de zoom.
export function drawScenery(ctx, type, maxWidth, maxHeight, foot) {
  const img = images.get(type);
  if (!img) return false;
  const scale = Math.min(maxWidth / img.width, maxHeight / img.height);
  const w = img.width * scale, h = img.height * scale;
  ctx.drawImage(img, -w / 2, foot - h, w, h);
  return true;
}
