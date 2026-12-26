// Generates bespoke JSON Forge app icons ({ } glyph on #345747 forest green).
import { deflateSync, crc32 } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';

function u32(n) {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n >>> 0);
  return b;
}

function chunk(type, data) {
  const input = Buffer.concat([Buffer.from(type), data]);
  return Buffer.concat([u32(data.length), input, u32(crc32(input))]);
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function distSegment(px, py, ax, ay, bx, by) {
  const vx = bx - ax, vy = by - ay;
  const wx = px - ax, wy = py - ay;
  const lenSq = vx * vx + vy * vy || 1;
  const t = clamp((wx * vx + wy * vy) / lenSq, 0, 1);
  const dx = px - (ax + vx * t);
  const dy = py - (ay + vy * t);
  return Math.hypot(dx, dy);
}

// Signed distance to a left curly brace "{" centered at (0,0) in normalized [-1, 1] space.
function distBrace(x, y, stroke) {
  const ax = Math.abs(x); // mirrored check performed by caller via sign
  void ax;
  // Upper half polyline (x <= 0 side, smoothly rounded by arc approximation)
  const pts = [
    [-0.14, -0.52],
    [-0.25, -0.52],
    [-0.31, -0.49],
    [-0.34, -0.42],
    [-0.34, -0.14],
    [-0.36, -0.06],
    [-0.42, -0.015],
    [-0.46, 0.0],
    [-0.42, 0.015],
    [-0.36, 0.06],
    [-0.34, 0.14],
    [-0.34, 0.42],
    [-0.31, 0.49],
    [-0.25, 0.52],
    [-0.14, 0.52]
  ];
  let best = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const d = distSegment(x, y, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]);
    if (d < best) best = d;
  }
  return best - stroke;
}

// Minimalist geometric "{ · }" mark in normalized [-1, 1] coordinates.
function alphaAt(nx, ny) {
  const stroke = 0.068;
  const left = distBrace(nx, ny, stroke);
  const right = distBrace(-nx, ny, stroke);
  const dotTop = Math.hypot(nx, ny + 0.09) - 0.052;
  const dotBot = Math.hypot(nx, ny - 0.09) - 0.052;
  // Center subtle diamond / colon dot
  const centerDot = Math.hypot(nx, ny) - 0.062;
  const d = Math.min(left, right, centerDot);
  void dotTop;
  void dotBot;
  // Thin hairline framing rule (subtle badge feel)
  const bx = Math.abs(nx) - 0.72;
  const by = Math.abs(ny) - 0.72;
  const corner = 0.16;
  const box = Math.hypot(Math.max(bx + corner, 0), Math.max(by + corner, 0)) +
    Math.min(Math.max(bx + corner, by + corner), 0) - corner;
  const frame = Math.abs(box) - 0.018;
  const dAll = Math.min(d, frame + 0.008);
  const edge = 0.014;
  return clamp(0.5 - dAll / edge, 0, 1);
}

const bg = [0x34, 0x57, 0x47]; // #345747 forest green
const fg = [0xf5, 0xf3, 0xec]; // #f5f3ec warm cream
const subtle = [0x46, 0x6f, 0x5c]; // soft frame highlight

mkdirSync('icons', { recursive: true });
for (const n of [180, 192, 512]) {
  const raw = Buffer.alloc((n * 3 + 1) * n);
  for (let y = 0; y < n; y++) {
    raw[y * (n * 3 + 1)] = 0; // filter none
    for (let x = 0; x < n; x++) {
      // 2x2 supersampling for crisp anti-aliased strokes
      let r = 0, g = 0, b = 0;
      for (const oy of [-0.25, 0.25]) {
        for (const ox of [-0.25, 0.25]) {
          const nx = ((x + 0.5 + ox) / n) * 2 - 1;
          const ny = ((y + 0.5 + oy) / n) * 2 - 1;
          const stroke = 0.068;
          const dBrace = Math.min(distBrace(nx, ny, stroke), distBrace(-nx, ny, stroke));
          const dDot = Math.hypot(nx, ny) - 0.064;
          const aGlyph = clamp(0.5 - Math.min(dBrace, dDot) / 0.014, 0, 1);

          const bx = Math.abs(nx) - 0.74;
          const by = Math.abs(ny) - 0.74;
          const corner = 0.16;
          const box = Math.hypot(Math.max(bx + corner, 0), Math.max(by + corner, 0)) +
            Math.min(Math.max(bx + corner, by + corner), 0) - corner;
          const aFrame = clamp(0.5 - (Math.abs(box) - 0.016) / 0.014, 0, 1) * 0.55;

          // Layer background -> subtle frame -> crisp glyph
          let pr = bg[0] * (1 - aFrame) + subtle[0] * aFrame;
          let pg = bg[1] * (1 - aFrame) + subtle[1] * aFrame;
          let pb = bg[2] * (1 - aFrame) + subtle[2] * aFrame;

          pr = pr * (1 - aGlyph) + fg[0] * aGlyph;
          pg = pg * (1 - aGlyph) + fg[1] * aGlyph;
          pb = pb * (1 - aGlyph) + fg[2] * aGlyph;

          r += pr; g += pg; b += pb;
        }
      }
      const off = y * (n * 3 + 1) + 1 + x * 3;
      raw[off] = Math.round(r / 4);
      raw[off + 1] = Math.round(g / 4);
      raw[off + 2] = Math.round(b / 4);
    }
  }
  void alphaAt;
  const png = Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', Buffer.concat([u32(n), u32(n), Buffer.from([8, 2, 0, 0, 0])])),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ]);
  writeFileSync('icons/app-' + n + '.png', png);
}
console.log('Generated icons/app-180.png, app-192.png, app-512.png');
