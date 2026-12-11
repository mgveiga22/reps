// Generates the PWA PNG icons with no dependencies.
// Run: node tools/make-icons.mjs
import zlib from 'node:zlib';
import fs from 'node:fs';
import path from 'node:path';

const OUT = path.join(process.cwd(), 'icons');

const table = (() => {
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
  for (const b of buf) c = table[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}

function png(size, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const stride = size * 4;
  const raw = Buffer.alloc((stride + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  return Buffer.concat([
    sig,
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---------- drawing (supersampled) ----------
const SS = 4; // supersampling factor

function insideRoundRect(x, y, rx, ry, w, h, r) {
  if (x < rx || y < ry || x > rx + w || y > ry + h) return false;
  const cx = Math.min(Math.max(x, rx + r), rx + w - r);
  const cy = Math.min(Math.max(y, ry + r), ry + h - r);
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
}

function renderIcon(size) {
  const W = size * SS;
  const px = Buffer.alloc(size * size * 4);

  // brand green background, full bleed (safe for maskable)
  const top = [32, 178, 108];
  const bottom = [16, 122, 74];

  // dumbbell geometry
  const barW = W * 0.52;
  const barH = W * 0.062;
  const barX = (W - barW) / 2;
  const barY = W / 2 - barH / 2;
  const plateW = W * 0.085;
  const plateH = W * 0.26;
  const plateR = W * 0.035;
  const plateGap = W * 0.045;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let rSum = 0,
        gSum = 0,
        bSum = 0,
        aSum = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const X = x * SS + sx + 0.5;
          const Y = y * SS + sy + 0.5;
          const t = Y / W;
          let r = top[0] + (bottom[0] - top[0]) * t;
          let g = top[1] + (bottom[1] - top[1]) * t;
          let b = top[2] + (bottom[2] - top[2]) * t;
          let white = 0;

          if (insideRoundRect(X, Y, barX, barY, barW, barH, barH / 2)) white = 1;

          const leftOuterX = barX - plateGap - plateW;
          const rightOuterX = barX + barW + plateGap;
          if (insideRoundRect(X, Y, leftOuterX, W / 2 - plateH / 2, plateW, plateH, plateR))
            white = 1;
          if (insideRoundRect(X, Y, rightOuterX, W / 2 - plateH / 2, plateW, plateH, plateR))
            white = 1;

          if (white) {
            // keep a hint of the brand tint in the glyph
            r = 244;
            g = 252;
            b = 247;
          }
          rSum += r;
          gSum += g;
          bSum += b;
          aSum += 255;
        }
      }
      const i = (y * size + x) * 4;
      const n = SS * SS;
      px[i] = Math.round(rSum / n);
      px[i + 1] = Math.round(gSum / n);
      px[i + 2] = Math.round(bSum / n);
      px[i + 3] = 255;
    }
  }
  return png(size, px);
}

fs.mkdirSync(OUT, { recursive: true });
for (const size of [180, 192, 512]) {
  const file = path.join(OUT, `icon-${size}.png`);
  fs.writeFileSync(file, renderIcon(size));
  console.log('wrote', file);
}
fs.writeFileSync(
  path.join(OUT, 'icon.svg'),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#20b26c"/><stop offset="1" stop-color="#107a4a"/>
  </linearGradient></defs>
  <rect width="512" height="512" fill="url(#g)"/>
  <g fill="#f4fcf7">
    <rect x="123" y="237" width="266" height="32" rx="16"/>
    <rect x="63" y="176" width="44" height="133" rx="18"/>
    <rect x="118" y="204" width="34" height="77" rx="15"/>
    <rect x="405" y="176" width="44" height="133" rx="18"/>
    <rect x="360" y="204" width="34" height="77" rx="15"/>
  </g>
</svg>
`
);
console.log('wrote icons/icon.svg');
