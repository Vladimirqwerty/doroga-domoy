/* Генератор PNG-иконок для PWA (без внешних зависимостей). */
import zlib from 'node:zlib';
import fs from 'node:fs';
import path from 'node:path';

const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    t[n] = c;
  }
  return t;
})();

function crc32(buf) {
  let c = -1;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td), 0);
  return Buffer.concat([len, td, crc]);
}

function encodePNG(w, h, rgba) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0;
    rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;   // bit depth
  ihdr[9] = 6;   // RGBA
  ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

/* --- Мини-растеризатор --- */
function canvas(w, h) {
  const px = Buffer.alloc(w * h * 4);
  const set = (x, y, r, g, b, a = 255) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    const i = (y * w + x) * 4;
    const ia = a / 255, na = 1 - ia;
    px[i] = Math.round(r * ia + px[i] * na);
    px[i + 1] = Math.round(g * ia + px[i + 1] * na);
    px[i + 2] = Math.round(b * ia + px[i + 2] * na);
    px[i + 3] = Math.min(255, px[i + 3] + a);
  };
  return {
    w, h, px,
    rect(x, y, rw, rh, col) {
      for (let yy = y; yy < y + rh; yy++) for (let xx = x; xx < x + rw; xx++) set(xx, yy, col[0], col[1], col[2], col[3] ?? 255);
    },
    circle(cx, cy, r, col) {
      for (let yy = Math.floor(cy - r); yy <= Math.ceil(cy + r); yy++)
        for (let xx = Math.floor(cx - r); xx <= Math.ceil(cx + r); xx++) {
          const d = Math.hypot(xx + 0.5 - cx, yy + 0.5 - cy);
          if (d <= r) {
            const a = col[3] ?? 255;
            const edge = Math.min(1, Math.max(0, r - d));
            set(xx, yy, col[0], col[1], col[2], Math.round(a * edge));
          }
        }
    },
    png() { return encodePNG(w, h, px); }
  };
}

function drawIcon(size, maskable) {
  const c = canvas(size, size);
  const S = size;
  // фон
  c.rect(0, 0, S, S, [14, 22, 18, 255]);
  for (let y = 0; y < S; y++) {
    const t = y / S;
    for (let x = 0; x < S; x++) {
      const g = Math.round(22 + t * 14);
      c.rect(x, y, 1, 1, [g, Math.round(g * 1.55), Math.round(g * 1.25), 255]);
    }
  }
  const pad = maskable ? S * 0.14 : S * 0.07;
  const inner = S - pad * 2;
  // земля
  c.rect(pad, pad + inner * 0.62, inner, inner * 0.38, [42, 58, 40, 255]);
  // стены базы
  const wallH = inner * 0.30;
  c.rect(pad, pad + inner * 0.32, inner, wallH, [110, 78, 44, 255]);
  c.rect(pad, pad + inner * 0.32, inner, inner * 0.06, [140, 100, 58, 255]);
  // проём двери
  c.rect(pad + inner * 0.44, pad + inner * 0.44, inner * 0.12, inner * 0.18, [22, 28, 24, 255]);
  // солнечная панель на крыше
  const px = pad + inner * 0.58, py = pad + inner * 0.12, pw = inner * 0.32, ph = inner * 0.18;
  c.rect(px, py, pw, ph, [30, 52, 72, 255]);
  c.rect(px, py, pw, ph, [126, 224, 208, 90]);
  c.rect(px, py, pw, ph * 0.18, [150, 240, 225, 255]);
  // зомби
  const zx = pad + inner * 0.18, zy = pad + inner * 0.72, zr = inner * 0.14;
  c.circle(zx, zy, zr, [92, 138, 84, 255]);
  c.circle(zx - zr * 0.35, zy - zr * 0.3, zr * 0.26, [244, 224, 122, 255]);
  c.circle(zx + zr * 0.35, zy - zr * 0.3, zr * 0.26, [244, 224, 122, 255]);
  // выживший
  const hx = pad + inner * 0.74, hy = pad + inner * 0.66, hr = inner * 0.12;
  c.circle(hx, hy, hr, [79, 143, 208, 255]);
  c.circle(hx, hy - hr * 0.25, hr * 0.55, [232, 211, 180, 255]);
  return c.png();
}

const outDir = path.resolve(process.argv[2] || 'icons');
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'icon-192.png'), drawIcon(192, false));
fs.writeFileSync(path.join(outDir, 'icon-512.png'), drawIcon(512, false));
fs.writeFileSync(path.join(outDir, 'icon-maskable-512.png'), drawIcon(512, true));
console.log('Иконки готовы:', outDir);
