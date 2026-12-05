// Genera los íconos PWA (PNG) sin dependencias: pelota de tenis sobre fondo de marca.
// Uso: node scripts/make-icons.mjs
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';

const INK = [11, 27, 43];
const LIME = [212, 243, 74];
const SEAM = [11, 27, 43];

function crc32(buf) {
  let c = ~0;
  for (const b of buf) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  return ~c >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

function png(size, maskable) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const c = size / 2;
  const ballR = maskable ? size * 0.3 : size * 0.42;
  const corner = maskable ? 0 : size * 0.22;
  const seamR = ballR * 1.05;
  const seamW = Math.max(1.5, size * 0.022);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const px = x + 0.5;
      const py = y + 0.5;
      // Fondo redondeado (transparente fuera de las esquinas salvo en maskable)
      const dx = Math.max(corner - px, 0, px - (size - corner));
      const dy = Math.max(corner - py, 0, py - (size - corner));
      const inBg = corner === 0 || dx * dx + dy * dy <= corner * corner;
      let rgba = inBg ? [...INK, 255] : [0, 0, 0, 0];
      const d = Math.hypot(px - c, py - c);
      if (d <= ballR) {
        rgba = [...LIME, 255];
        const left = Math.abs(Math.hypot(px - (c - ballR * 1.55), py - c) - seamR);
        const right = Math.abs(Math.hypot(px - (c + ballR * 1.55), py - c) - seamR);
        if (left < seamW || right < seamW) rgba = [...SEAM, 255];
      }
      raw.set(rgba, y * (size * 4 + 1) + 1 + x * 4);
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

mkdirSync('public/icons', { recursive: true });
writeFileSync('public/icons/icon-192.png', png(192, false));
writeFileSync('public/icons/icon-512.png', png(512, false));
writeFileSync('public/icons/icon-maskable-512.png', png(512, true));
writeFileSync('public/icons/apple-touch-icon.png', png(180, true));
console.log('Íconos generados en public/icons/');
