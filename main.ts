// The World Today — Sunday 6 December 2026.
// A newspaper front page drawn from scratch in Node 22 (standard library only):
// a 5x7 pixel font written for this entry, flat vector illustrations, and a
// hand-rolled PNG encoder. No network, no clock, no randomness: two runs
// write byte-identical files.
//
// Lead: former US Army major Nidal Hasan executed by a 14-soldier firing
// squad at Fort Hood, Texas, on Saturday 5 December 2026 — the first US
// military execution since 1961. Supporting stories, all first reported
// 4–5 December 2026: the Jikeng tunnel fire in Fujian, China (26 dead);
// a US F-16 down near the Strait of Hormuz, pilot rescued by a drone boat;
// the Reko Diq mine attack in Balochistan, Pakistan (8 killed); the
// Saudi-led coalition's decisive response to Houthi missiles aimed at
// Riyadh; MI6: more than 600,000 Russian troops killed in Ukraine.
//
// Run: mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { join } from 'node:path';

const W = 1024;
const H = 1024;

// ---- palette: newsprint ----
const PAPER: RGB = [247, 243, 232];
const INK: RGB = [20, 20, 20];
const RED: RGB = [176, 30, 30];
const BLUE: RGB = [29, 78, 137];
const SKY: RGB = [198, 214, 228];
const GREY: RGB = [90, 90, 90];
const LIGHTGREY: RGB = [210, 205, 190];
const ORANGE: RGB = [224, 110, 20];
const GOLD: RGB = [214, 164, 32];
const DARKBLUE: RGB = [24, 48, 80];
const GREEN: RGB = [46, 110, 62];

type RGB = [number, number, number];

// ---- canvas ----
const px = new Uint8Array(W * H * 3);
function setPixel(x: number, y: number, c: RGB): void {
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  const i = (y * W + x) * 3;
  px[i] = c[0]; px[i + 1] = c[1]; px[i + 2] = c[2];
}
function fillRect(x: number, y: number, w: number, h: number, c: RGB): void {
  for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) setPixel(i, j, c);
}
function hline(x: number, y: number, w: number, c: RGB, t = 1): void { fillRect(x, y, w, t, c); }
function vline(x: number, y: number, h: number, c: RGB, t = 1): void { fillRect(x, y, t, h, c); }
function line(x0: number, y0: number, x1: number, y1: number, c: RGB): void {
  const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let err = dx + dy, x = x0, y = y0;
  for (;;) {
    setPixel(x, y, c);
    if (x === x1 && y === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x += sx; }
    if (e2 <= dx) { err += dx; y += sy; }
  }
}
function disc(cx: number, cy: number, r: number, c: RGB): void {
  for (let y = -r; y <= r; y++) {
    const half = Math.floor(Math.sqrt(r * r - y * y));
    for (let x = -half; x <= half; x++) setPixel(cx + x, cy + y, c);
  }
}
function ring(cx: number, cy: number, r: number, t: number, c: RGB): void {
  for (let a = 0; a < 360; a += 1) {
    const rad = (a * Math.PI) / 180;
    for (let k = 0; k < t; k++) {
      setPixel(Math.round(cx + (r - k) * Math.cos(rad)), Math.round(cy + (r - k) * Math.sin(rad)), c);
    }
  }
}
function poly(points: Array<[number, number]>, c: RGB): void {
  let minY = H, maxY = 0;
  for (const [, y] of points) { if (y < minY) minY = y; if (y > maxY) maxY = y; }
  for (let y = minY; y <= maxY; y++) {
    const xs: number[] = [];
    for (let i = 0; i < points.length; i++) {
      const [x0, y0] = points[i];
      const [x1, y1] = points[(i + 1) % points.length];
      if ((y0 <= y && y1 > y) || (y1 <= y && y0 > y)) {
        xs.push(Math.round(x0 + ((y - y0) * (x1 - x0)) / (y1 - y0)));
      }
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      for (let x = xs[k]; x <= xs[k + 1]; x++) setPixel(x, y, c);
    }
  }
}

// ---- PNG encoder (filter 0 rows, zlib level 9) ----
const CRC_TABLE: Uint32Array = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td), 0);
  return Buffer.concat([len, td, crc]);
}
function encodePNG(): Buffer {
  const raw = Buffer.alloc(H * (1 + W * 3));
  for (let y = 0; y < H; y++) {
    raw[y * (1 + W * 3)] = 0;
    raw.set(px.subarray(y * W * 3, (y + 1) * W * 3), y * (1 + W * 3) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(raw, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---- 5x7 pixel font, drawn from scratch for this entry ----
// Each glyph: 7 rows of 5 bits, '#' = on.
const GLYPHS: Record<string, string[]> = {
  A: ['.###.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  B: ['####.', '#...#', '#...#', '####.', '#...#', '#...#', '####.'],
  C: ['.###.', '#...#', '#....', '#....', '#....', '#...#', '.###.'],
  D: ['####.', '#...#', '#...#', '#...#', '#...#', '#...#', '####.'],
  E: ['#####', '#....', '#....', '####.', '#....', '#....', '#####'],
  F: ['#####', '#....', '#....', '####.', '#....', '#....', '#....'],
  G: ['.###.', '#...#', '#....', '#.###', '#...#', '#...#', '.####'],
  H: ['#...#', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  I: ['.###.', '..#..', '..#..', '..#..', '..#..', '..#..', '.###.'],
  J: ['..###', '...#.', '...#.', '...#.', '...#.', '#..#.', '.##..'],
  K: ['#...#', '#..#.', '#.#..', '##...', '#.#..', '#..#.', '#...#'],
  L: ['#....', '#....', '#....', '#....', '#....', '#....', '#####'],
  M: ['#...#', '##.##', '#.#.#', '#.#.#', '#...#', '#...#', '#...#'],
  N: ['#...#', '##..#', '#.#.#', '#..##', '#...#', '#...#', '#...#'],
  O: ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  P: ['####.', '#...#', '#...#', '####.', '#....', '#....', '#....'],
  Q: ['.###.', '#...#', '#...#', '#...#', '#.#.#', '#..#.', '.##.#'],
  R: ['####.', '#...#', '#...#', '####.', '#.#..', '#..#.', '#...#'],
  S: ['.####', '#....', '#....', '.###.', '....#', '....#', '####.'],
  T: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '..#..'],
  U: ['#...#', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  V: ['#...#', '#...#', '#...#', '#...#', '#...#', '.#.#.', '..#..'],
  W: ['#...#', '#...#', '#...#', '#.#.#', '#.#.#', '##.##', '#...#'],
  X: ['#...#', '#...#', '.#.#.', '..#..', '.#.#.', '#...#', '#...#'],
  Y: ['#...#', '#...#', '.#.#.', '..#..', '..#..', '..#..', '..#..'],
  Z: ['#####', '....#', '...#.', '..#..', '.#...', '#....', '#####'],
  '0': ['.###.', '#...#', '#..##', '#.#.#', '##..#', '#...#', '.###.'],
  '1': ['..#..', '.##..', '..#..', '..#..', '..#..', '..#..', '.###.'],
  '2': ['.###.', '#...#', '....#', '...#.', '..#..', '.#...', '#####'],
  '3': ['####.', '....#', '....#', '.###.', '....#', '....#', '####.'],
  '4': ['...#.', '..##.', '.#.#.', '#..#.', '#####', '...#.', '...#.'],
  '5': ['#####', '#....', '####.', '....#', '....#', '#...#', '.###.'],
  '6': ['..##.', '.#...', '#....', '####.', '#...#', '#...#', '.###.'],
  '7': ['#####', '....#', '...#.', '..#..', '.#...', '.#...', '.#...'],
  '8': ['.###.', '#...#', '#...#', '.###.', '#...#', '#...#', '.###.'],
  '9': ['.###.', '#...#', '#...#', '.####', '....#', '...#.', '.##..'],
  ' ': ['.....', '.....', '.....', '.....', '.....', '.....', '.....'],
  '.': ['.....', '.....', '.....', '.....', '.....', '.##..', '.##..'],
  ',': ['.....', '.....', '.....', '.....', '.##..', '..#..', '.#...'],
  ':': ['.....', '.##..', '.##..', '.....', '.##..', '.##..', '.....'],
  ';': ['.....', '.##..', '.##..', '.....', '.##..', '..#..', '.#...'],
  "'": ['..#..', '..#..', '.#...', '.....', '.....', '.....', '.....'],
  '"': ['.#.#.', '.#.#.', '.....', '.....', '.....', '.....', '.....'],
  '-': ['.....', '.....', '.....', '.###.', '.....', '.....', '.....'],
  '(': ['...#.', '..#..', '.#...', '.#...', '.#...', '..#..', '...#.'],
  ')': ['.#...', '..#..', '...#.', '...#.', '...#.', '..#..', '.#...'],
  '/': ['....#', '...#.', '...#.', '..#..', '.#...', '.#...', '#....'],
  '&': ['.##..', '#..#.', '#.#..', '.#...', '#.#.#', '#..#.', '.##.#'],
  '%': ['##..#', '##.#.', '...#.', '..#..', '.#...', '#.##.', '#..##'],
  '!': ['..#..', '..#..', '..#..', '..#..', '..#..', '.....', '..#..'],
  '?': ['.###.', '#...#', '....#', '...#.', '..#..', '.....', '..#..'],
  '+': ['.....', '..#..', '..#..', '.###.', '..#..', '..#..', '.....'],
  '=': ['.....', '.....', '#####', '.....', '#####', '.....', '.....'],
  '*': ['.....', '..#..', '#.#.#', '.###.', '#.#.#', '..#..', '.....'],
  '\u2022': ['.....', '.....', '.##..', '.##..', '.##..', '.....', '.....'],
};

function textWidth(text: string, scale: number): number {
  return text.length * 6 * scale - scale;
}
function drawText(x: number, y: number, text: string, scale: number, c: RGB): void {
  let cx = x;
  for (const ch of text) {
    const g = GLYPHS[ch] ?? GLYPHS['?'];
    for (let r = 0; r < 7; r++) {
      for (let col = 0; col < 5; col++) {
        if (g[r][col] === '#') fillRect(cx + col * scale, y + r * scale, scale, scale, c);
      }
    }
    cx += 6 * scale;
  }
}
function drawTextCentered(cx: number, y: number, text: string, scale: number, c: RGB): void {
  drawText(cx - Math.floor(textWidth(text, scale) / 2), y, text, scale, c);
}
function wrapText(text: string, maxW: number, scale: number): string[] {
  const words = text.split(' ');
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const next = cur ? cur + ' ' + w : w;
    if (textWidth(next, scale) <= maxW) { cur = next; continue; }
    if (cur) lines.push(cur);
    cur = w;
  }
  if (cur) lines.push(cur);
  return lines;
}
function drawPara(x: number, y: number, text: string, scale: number, maxW: number, c: RGB, lh?: number): number {
  const lines = wrapText(text, maxW, scale);
  const step = lh ?? 9 * scale;
  lines.forEach((ln, i) => drawText(x, y + i * step, ln, scale, c));
  return y + lines.length * step;
}

// ---- illustrations (flat vector scenes, drawn from scratch) ----

// Lead art: Fort Hood at dusk — base buildings, a lone chair with a
// target, and a row of four rifles standing at rest.
function drawLeadArt(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, SKY);
  disc(x + 46, y + 38, 24, GOLD); // low sun, clear of the flag
  fillRect(x, y + h - 118, w, 118, DARKBLUE); // ground
  // base buildings
  fillRect(x + 14, y + h - 190, 96, 72, INK);
  fillRect(x + 122, y + h - 214, 70, 96, INK);
  fillRect(x + 204, y + h - 176, 110, 58, INK);
  for (let i = 0; i < 5; i++) fillRect(x + 26 + i * 16, y + h - 178, 8, 10, GOLD);
  for (let i = 0; i < 3; i++) fillRect(x + 132 + i * 18, y + h - 202, 8, 10, GOLD);
  // flag pole with US-style stripes block
  vline(x + 330, y + 26, 96, INK, 3);
  fillRect(x + 333, y + 26, 52, 30, RED);
  for (let i = 0; i < 3; i++) fillRect(x + 333, y + 32 + i * 10, 52, 4, PAPER);
  // the chair and the target
  fillRect(x + 44, y + h - 96, 52, 8, INK);
  fillRect(x + 44, y + h - 96, 8, 52, INK);
  fillRect(x + 88, y + h - 96, 8, 52, INK);
  fillRect(x + 44, y + h - 116, 8, 22, INK);
  ring(x + 176, y + h - 88, 34, 5, PAPER);
  ring(x + 176, y + h - 88, 22, 5, RED);
  disc(x + 176, y + h - 88, 9, RED);
  // four rifles at rest, barrels up
  for (let i = 0; i < 4; i++) {
    const rx = x + 236 + i * 30;
    fillRect(rx, y + h - 128, 7, 84, INK);
    fillRect(rx - 3, y + h - 142, 13, 16, INK);
    line(rx + 3, y + h - 128, rx + 16, y + h - 112, INK);
  }
  // caption bar
  fillRect(x, y + h - 26, w, 26, INK);
  drawText(x + 10, y + h - 19, 'FORT HOOD, TEXAS', 1, PAPER);
  drawText(x + w - 10 - textWidth('1:17 PM', 1), y + h - 19, '1:17 PM', 1, GOLD);
}

// Tunnel fire: a dark arch, flames, smoke and a trapped bus.
function drawTunnelArt(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, [40, 40, 44]);
  // tunnel mouth
  poly([[x + 20, y + h], [x + 20, y + 40], [x + w / 2, y + 6], [x + w - 20, y + 40], [x + w - 20, y + h]], [24, 24, 28]);
  // flames
  poly([[x + 60, y + h - 30], [x + 84, y + 52], [x + 104, y + h - 30]], ORANGE);
  poly([[x + 96, y + h - 30], [x + 128, y + 34], [x + 156, y + h - 30]], [232, 60, 20]);
  poly([[x + 140, y + h - 30], [x + 168, y + 62], [x + 192, y + h - 30]], ORANGE);
  // smoke
  disc(x + 84, y + 34, 16, GREY);
  disc(x + 122, y + 22, 20, GREY);
  disc(x + 164, y + 36, 15, GREY);
  // bus silhouette behind the flames
  fillRect(x + w - 150, y + h - 66, 118, 40, [90, 90, 96]);
  for (let i = 0; i < 5; i++) fillRect(x + w - 142 + i * 22, y + h - 58, 14, 12, GOLD);
  disc(x + w - 122, y + h - 24, 9, INK);
  disc(x + w - 52, y + h - 24, 9, INK);
}

// F-16 over the Gulf: sky, sea, a jet in profile and a drone boat.
function drawJetArt(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, SKY);
  fillRect(x, y + h - 52, w, 52, BLUE);
  for (let i = 0; i < 4; i++) {
    hline(x + 8 + i * 90, y + h - 44 + (i % 2) * 14, 64, [120, 170, 210], 3);
  }
  // jet: fuselage with pointed nose, wing sweeping down, tail fin up
  const jx = x + 40, jy = y + 34;
  poly([[jx, jy + 18], [jx + 150, jy + 18], [jx + 178, jy + 26], [jx + 150, jy + 32], [jx, jy + 32]], INK);
  poly([[jx + 70, jy + 32], [jx + 104, jy + 60], [jx + 120, jy + 32]], INK);
  poly([[jx + 8, jy + 18], [jx + 26, jy - 6], [jx + 36, jy + 18]], INK);
  disc(jx + 158, jy + 25, 4, RED);
  // parachute and drone boat below
  poly([[jx + 250, y + 26], [jx + 300, y + 26], [jx + 275, y + 62]], [232, 60, 20]);
  line(jx + 250, y + 26, jx + 275, y + 66, INK);
  line(jx + 300, y + 26, jx + 275, y + 66, INK);
  fillRect(jx + 268, y + 66, 14, 12, INK);
  fillRect(x + w - 96, y + h - 30, 72, 14, INK);
  fillRect(x + w - 84, y + h - 44, 12, 16, INK);
  disc(x + w - 60, y + h - 48, 5, RED);
}

// Mine attack: a headframe tower over desert hills.
function drawMineArt(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, [238, 226, 196]);
  disc(x + w - 44, y + 30, 20, GOLD);
  poly([[x, y + h], [x + 120, y + h - 46], [x + 240, y + h]], [190, 160, 110]);
  poly([[x + 150, y + h], [x + 300, y + h - 60], [x + w, y + h]], [170, 140, 92]);
  // headframe
  const mx = x + 60;
  line(mx, y + h - 18, mx + 34, y + 18, INK);
  line(mx + 68, y + h - 18, mx + 34, y + 18, INK);
  line(mx + 8, y + h - 44, mx + 60, y + h - 44, INK);
  line(mx + 16, y + h - 70, mx + 52, y + h - 70, INK);
  fillRect(mx + 26, y + 12, 16, 14, INK);
  disc(mx + 34, y + 34, 10, INK);
  ring(mx + 34, y + 34, 10, 3, GOLD);
  // warning triangle (top-anchored so it fits any box height)
  poly([[x + w - 66, y + 34], [x + w - 30, y + 34], [x + w - 48, y + 2]], RED);
  drawText(x + w - 52, y + 18, '!', 2, PAPER);
}

// Ukraine toll: two bars — 600,000+ killed, 1.6M casualties in all.
// Heights are relative to the box so any box height works.
function drawChartArt(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, PAPER);
  const base = y + h - 24;
  hline(x + 8, base, w - 16, INK, 2);
  const b1h = h - 40, b2h = Math.round((h - 40) * 0.62);
  fillRect(x + 46, base - b1h, 64, b1h, RED);
  fillRect(x + 150, base - b2h, 64, b2h, GREY);
  drawText(x + 46, base - b1h - 12, '600K+', 1, RED);
  drawText(x + 150, base - b2h - 12, '1.6M', 1, INK);
  drawText(x + 46, base + 6, 'KILLED', 1, INK);
  drawText(x + 150, base + 6, 'ALL LOSSES', 1, INK);
  drawText(x + w - 8 - textWidth('MI6', 1), y + 8, 'MI6', 1, GREY);
}

// ---- page layout ----
const M = 28; // margin
const CW = W - 2 * M; // 968

function rule(y: number, t = 2): void { hline(M, y, CW, INK, t); }

function build(): void {
  fillRect(0, 0, W, H, PAPER);

  // Masthead
  drawTextCentered(W / 2, 26, 'THE WORLD TODAY', 8, INK);
  rule(112, 4);
  rule(118, 1);
  drawTextCentered(W / 2, 128, 'SUNDAY 6 DECEMBER 2026', 3, RED);
  drawTextCentered(W / 2, 158, 'FORT HOOD \u2022 FUJIAN \u2022 HORMUZ \u2022 BALOCHISTAN \u2022 RIYADH \u2022 UKRAINE', 2, GREY);
  rule(186, 2);

  // ---- Lead story ----
  const leadY = 200;
  drawText(M, leadY, 'FORT HOOD, TEXAS - 1:17 PM', 2, RED);
  drawText(M, leadY + 30, 'HASAN EXECUTED', 5, INK);
  drawText(M, leadY + 72, 'BY FIRING SQUAD', 5, INK);
  drawText(M, leadY + 114, 'AT FORT HOOD', 5, INK);
  const subY = drawPara(M, leadY + 168, 'FIRST U.S. MILITARY EXECUTION SINCE 1961', 2, 560, INK);
  drawPara(M, subY + 8, 'FORMER ARMY MAJ. NIDAL HASAN, 56, WAS SHOT BY A 14-SOLDIER FIRING SQUAD AT FORT HOOD ON SATURDAY. FOUR FIRED LIVE ROUNDS, NINE FIRED BLANKS. DEAD AT 1:17 PM BEFORE 55 VICTIMS AND FAMILY.', 2, 560, INK, 17);
  drawLeadArt(620, leadY - 6, 376, 268);

  rule(482, 2);

  // ---- Row 2: two stories ----
  const r2y = 498;
  const colW = 468;
  // Fujian (left)
  drawText(M, r2y, '26 DEAD IN CHINA', 3, INK);
  drawText(M, r2y + 26, 'TUNNEL FIRE', 3, INK);
  drawTunnelArt(M, r2y + 58, colW, 96);
  drawPara(M, r2y + 166, 'A TRUCK TYRE CAUGHT FIRE IN THE JIKENG TUNNEL IN FUJIAN LATE FRIDAY. SMOKE TRAPPED A BUS OF ABOUT 40 PEOPLE. 22 DIED AT THE SCENE, FOUR MORE IN HOSPITAL.', 2, colW, INK);
  // F-16 (right)
  const rx = M + colW + 32;
  drawText(rx, r2y, 'F-16 DOWN IN', 3, INK);
  drawText(rx, r2y + 26, 'THE GULF', 3, INK);
  drawJetArt(rx, r2y + 58, colW, 96);
  drawPara(rx, r2y + 166, 'A U.S. F-16 WENT DOWN NEAR THE STRAIT OF HORMUZ ON FRIDAY. THE PILOT EJECTED AND WAS PICKED UP BY AN UNMANNED DRONE BOAT. THE CAUSE IS UNDER INVESTIGATION.', 2, colW, INK);

  rule(742, 2);

  // ---- Row 3: two stories ----
  const r3y = 756;
  drawText(M, r3y, '8 KILLED AT', 3, INK);
  drawText(M, r3y + 26, 'PAKISTAN MINE', 3, INK);
  drawMineArt(M, r3y + 58, colW, 74);
  drawPara(M, r3y + 140, "GUNMEN STORMED BARRICK'S REKO DIQ MINE IN BALOCHISTAN. EIGHT HOSTAGES KILLED, INCLUDING ONE AUSTRALIAN AND TWO SOUTH AFRICANS.", 2, colW, INK, 17);
  drawText(rx, r3y, '600,000 RUSSIAN', 3, INK);
  drawText(rx, r3y + 26, 'DEAD, MI6 SAYS', 3, INK);
  drawChartArt(rx, r3y + 58, colW, 74);
  drawPara(rx, r3y + 140, 'MI6 CHIEF: MORE THAN 600,000 RUSSIAN TROOPS KILLED IN UKRAINE, WITH 1.6 MILLION CASUALTIES IN ALL.', 2, colW, INK, 17);

  rule(954, 2);

  // ---- In brief strip + footer ----
  drawText(M, 966, 'IN BRIEF:', 2, RED);
  drawText(M + textWidth('IN BRIEF: ', 2), 966, 'RIYADH: SAUDI COALITION VOWS DECISIVE RESPONSE TO HOUTHI MISSILES.', 2, INK);
  drawTextCentered(W / 2, 998, 'SOURCES: REUTERS, AP, CNN, WSJ, XINHUA - SUNDAY 6 DECEMBER 2026', 1, GREY);
}

build();
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
mkdirSync(outDir, { recursive: true });
const png = encodePNG();
writeFileSync(join(outDir, 'entry.png'), png);
console.log(`wrote entry.png ${png.length} bytes, ${W}x${H}`);
