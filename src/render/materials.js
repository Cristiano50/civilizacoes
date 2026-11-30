// Texturas contínuas em coordenadas do mundo. O padrão é gerado uma vez por material.
const tiles = new Map();
function hash(x, y) {
  let n = Math.imul(x + 173, 1597334677) ^ Math.imul(y + 719, 3812015801);
  n = Math.imul(n ^ (n >>> 15), 2246822519);
  return ((n ^ (n >>> 13)) >>> 0) / 4294967296;
}
function noise(x, y, sx, sy,period=256) {
  const nx = Math.floor(x / sx), ny = Math.floor(y / sy);
  let u = x / sx - nx, v = y / sy - ny;
  u *= u * (3 - 2 * u); v *= v * (3 - 2 * v);
  const sample = (a,b) => hash(a % (period / sx), b % (period / sy));
  const top = sample(nx, ny) * (1-u) + sample(nx+1, ny) * u;
  const bottom = sample(nx, ny+1) * (1-u) + sample(nx+1, ny+1) * u;
  return top * (1-v) + bottom * v;
}
export function surfacePattern(ctx, material) {
  if (tiles.has(material)) return tiles.get(material);
  const tile = document.createElement('canvas');
  const soil=material==='soil',size=soil?1024:material==='clay'?512:256;
  const scale=material==='clay'?2:1;
  tile.width = tile.height = size;
  const tc = tile.getContext('2d'), img = tc.createImageData(size,size);
  const water = material === 'water', clay = material === 'clay', sand = material === 'sand';
  for (let y=0; y<size; y++) for (let x=0; x<size; x++) {
    const broad = noise(x/scale,y/scale,soil?256:64,water?8:soil?128:32,soil?1024:256);
    const fine = noise(x/scale,y/scale,water?32:8,water?2:4,soil?1024:256);
    const d = (broad-.5)*(soil?.55:.85) + (fine-.5)*(soil?.38:.55) + (hash(x,y)-.5)*(water ? .12 : soil?.22:.40);
    const col = material==='stone' ? (d>0?[228,225,210]:[77,80,72]) : sand ? (d > 0 ? [255,240,205] : [170,128,80]) : d > 0 ? (water ? [189,228,209] : [245,222,158]) : (water ? [16,53,60] : [53,45,26]);
    const i = (y*size+x)*4;
    img.data[i]=col[0]; img.data[i+1]=col[1]; img.data[i+2]=col[2];
    img.data[i+3]=sand ? Math.min(64,Math.abs(d)*70) : Math.min(150,Math.abs(d)*(soil?135:clay ? 165 : 170));
  }
  tc.putImageData(img,0,0);
  const pattern = ctx.createPattern(tile,'repeat');
  if(scale!==1)pattern.setTransform(new DOMMatrix().scale(1/scale));
  tiles.set(material,pattern);
  return pattern;
}
