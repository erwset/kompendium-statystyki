// Generator ikon aplikacji (PNG) tylko z wbudowanych modułów Node: zlib + ręczne kodowanie PNG z CRC.
// Motyw: niebieskie słupki histogramu, pomarańczowy punkt i linia bazowa na jednolitym tle.
// Kolory z src/styles/tokens.css (motyw jasny). Uruchomienie: node scripts/make-icons.mjs
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'public', 'icons');

const COLORS = {
  bg: '#f4f5f7', // --bg
  blue: '#0072b2', // --c-blue
  orange: '#e69f00', // --c-orange
  ink: '#1b2430', // --ink
};

/** Wysokości słupków jako ułamek największej (kształt dzwonu, lekko niesymetryczny). */
const BARS = [0.24, 0.46, 0.74, 1, 0.7, 0.42, 0.2];

function hex(c) {
  const n = parseInt(c.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/**
 * Kolor punktu (x, y) w układzie 0..1 całej ikony; margin = ułamek boku zostawiony wokół rysunku.
 * Zwraca nazwę koloru z COLORS (ostatni pasujący kształt wygrywa).
 */
function shapeAt(x, y, margin) {
  const box = 1 - 2 * margin;
  const left = margin;
  const bottom = 1 - margin;
  // współrzędne wewnątrz pola rysunku (0..1)
  const u = (x - left) / box;
  const v = (bottom - y) / box; // 0 na dole, 1 na górze
  let color = 'bg';
  if (u < 0 || u > 1 || v < 0 || v > 1) return color;

  const lineH = 0.035;
  const maxBar = 0.66;
  const slot = 1 / BARS.length;
  const gap = slot * 0.14;
  const i = Math.min(BARS.length - 1, Math.floor(u / slot));
  const inBarX = u >= i * slot + gap / 2 && u <= (i + 1) * slot - gap / 2;
  if (inBarX && v >= lineH && v <= lineH + BARS[i] * maxBar) color = 'blue';
  if (v < lineH) color = 'ink';

  // pomarańczowy punkt nad najwyższym słupkiem
  const top = BARS.indexOf(Math.max(...BARS));
  const cx = (top + 0.5) * slot;
  const cy = 0.88;
  const r = 0.095;
  if ((u - cx) ** 2 + (v - cy) ** 2 <= r * r) color = 'orange';
  return color;
}

/** Rysuje ikonę z wygładzaniem: 4 × 4 próbki na piksel, kolory uśredniane. */
function render(size, margin) {
  const S = 4;
  const rgb = Object.fromEntries(Object.entries(COLORS).map(([k, v]) => [k, hex(v)]));
  const px = Buffer.alloc(size * size * 4);
  for (let py = 0; py < size; py++) {
    for (let pxX = 0; pxX < size; pxX++) {
      let r = 0;
      let g = 0;
      let b = 0;
      for (let sy = 0; sy < S; sy++) {
        for (let sx = 0; sx < S; sx++) {
          const c = rgb[shapeAt((pxX + (sx + 0.5) / S) / size, (py + (sy + 0.5) / S) / size, margin)];
          r += c[0];
          g += c[1];
          b += c[2];
        }
      }
      const o = (py * size + pxX) * 4;
      px[o] = Math.round(r / (S * S));
      px[o + 1] = Math.round(g / (S * S));
      px[o + 2] = Math.round(b / (S * S));
      px[o + 3] = 255;
    }
  }
  return px;
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (const byte of buf) c = CRC_TABLE[(c ^ byte) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

/** PNG RGBA 8 bitów: sygnatura, IHDR, IDAT (wiersze z filtrem 0, zlib), IEND. */
function encodePng(size, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bity na kanał
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// margin 0,12 dla zwykłych ikon; 0,22 dla „maskable”: rysunek mieści się w kole bezpieczeństwa (promień 40% boku).
const ICONS = [
  { file: 'icon-192.png', size: 192, margin: 0.12 },
  { file: 'icon-512.png', size: 512, margin: 0.12 },
  { file: 'icon-512-maskable.png', size: 512, margin: 0.22 },
  { file: 'apple-touch-icon.png', size: 180, margin: 0.12 },
];

mkdirSync(OUT, { recursive: true });
for (const icon of ICONS) {
  const png = encodePng(icon.size, render(icon.size, icon.margin));
  writeFileSync(join(OUT, icon.file), png);
  console.log(`${icon.file}: ${icon.size}×${icon.size}, ${png.length} B`);
}
