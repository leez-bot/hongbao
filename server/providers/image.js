import { SPEC, config } from '../config.js';
import { createOpenAIImageProvider } from './openai-image.js';

/**
 * 图片生成服务的统一接口：
 *   generate({ prompt, style, seed, reference }) => Promise<{ ext, mime, data: Buffer }>
 *
 * 图片内容只应包含封面原图本身。
 */
export function createImageProvider(name = config.imageProvider) {
  if (name === 'mock') return mockProvider;
  if (name === 'openai' || name === 'http') return createOpenAIImageProvider(config.image);
  throw new Error(`未知的图片生成服务 "${name}"，可选值为 openai、http 或 mock`);
}

const { width: W, height: H } = SPEC;

const mockProvider = {
  name: 'mock',
  isMock: true,
  ready: true,
  missing: [],
  supportsReference: false,
  notReadyMessage: '',
  async generate({ style, seed }) {
    return { ext: 'svg', mime: 'image/svg+xml', data: Buffer.from(renderSvg(style, seed)) };
  },
};

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const f = (n) => n.toFixed(1);

function renderSvg(style, seed) {
  const rand = rng(seed);
  const r = (lo, hi) => lo + rand() * (hi - lo);
  const pick = (arr) => arr[Math.floor(rand() * arr.length)];
  const ctx = { r, pick, c: style.colors, bg: style.bg };
  const motif = MOTIFS[style.motif](ctx);

  let sparkles = '';
  for (let i = 0; i < 90; i++) {
    sparkles += `<circle cx="${f(r(0, W))}" cy="${f(r(0, H))}" r="${f(r(1, 4))}" fill="${pick(style.colors)}" opacity="${r(0.2, 0.8).toFixed(2)}"/>`;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<defs>
<linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${style.bg[0]}"/><stop offset="1" stop-color="${style.bg[1]}"/></linearGradient>
<radialGradient id="glow"><stop offset="0" stop-color="${style.colors[0]}" stop-opacity=".45"/><stop offset="1" stop-color="${style.colors[0]}" stop-opacity="0"/></radialGradient>
</defs>
<rect width="${W}" height="${H}" fill="url(#bg)"/>
<circle cx="${W / 2}" cy="560" r="520" fill="url(#glow)"/>
${sparkles}
${motif}
</svg>`;
}

function star(x, y, s, color) {
  const k = s * 0.28;
  return `<path d="M${f(x)} ${f(y - s)}Q${f(x + k)} ${f(y - k)} ${f(x + s)} ${f(y)}Q${f(x + k)} ${f(y + k)} ${f(x)} ${f(y + s)}Q${f(x - k)} ${f(y + k)} ${f(x - s)} ${f(y)}Q${f(x - k)} ${f(y - k)} ${f(x)} ${f(y - s)}Z" fill="${color}"/>`;
}

function petalFlower(x, y, s, color, center) {
  let out = '';
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    out += `<circle cx="${f(x + Math.cos(a) * s * 0.55)}" cy="${f(y + Math.sin(a) * s * 0.55)}" r="${f(s * 0.5)}" fill="${color}"/>`;
  }
  return out + `<circle cx="${f(x)}" cy="${f(y)}" r="${f(s * 0.3)}" fill="${center}"/>`;
}

const MOTIFS = {
  cloud({ r, pick, c }) {
    let out = '';
    for (let i = 0; i < 14; i++) {
      const x = r(200, 760);
      const y = r(480, 800);
      out += `<line x1="${f(x)}" y1="${f(y - r(40, 140))}" x2="${f(x)}" y2="${f(y)}" stroke="${pick(c)}" stroke-width="3" opacity=".7"/>`;
      out += `<circle cx="${f(x)}" cy="${f(y)}" r="7" fill="${pick(c)}"/>`;
    }
    for (let i = 0; i < 22; i++) {
      const x = r(230, 730);
      out += `<circle cx="${f(x)}" cy="${f(r(320, 470) - Math.sin(((x - 230) / 500) * Math.PI) * 60)}" r="${f(r(60, 110))}" fill="${pick(c)}" opacity=".85"/>`;
    }
    for (let i = 0; i < 16; i++) out += petalFlower(r(80, 880), r(760, 880), r(16, 30), pick(c), '#fff3b0');
    for (let i = 0; i < 12; i++) out += star(r(60, 900), r(260, 800), r(10, 22), '#fff6d6');
    return out;
  },

  lantern({ r, pick, c }) {
    let out = '';
    const spots = [0, 1, 2, 3, 4].map((i) => ({ x: 150 + i * 165 + r(-25, 25), y: r(380, 700), s: r(70, 110) }));
    spots[2].s = 140;
    spots[2].y = 540;
    for (const { x, y, s } of spots) {
      const color = pick(c.slice(0, 2));
      out += `<line x1="${f(x)}" y1="0" x2="${f(x)}" y2="${f(y)}" stroke="#c9a36a" stroke-width="3" opacity=".6"/>`;
      out += `<circle cx="${f(x)}" cy="${f(y)}" r="${f(s * 1.6)}" fill="${color}" opacity=".15"/>`;
      out += `<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(s)}" ry="${f(s * 0.85)}" fill="${color}"/>`;
      for (const k of [0.35, 0.68]) out += `<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(s * k)}" ry="${f(s * 0.85)}" fill="none" stroke="#ffe08a" stroke-width="3" opacity=".55"/>`;
      out += `<rect x="${f(x - s * 0.4)}" y="${f(y - s * 0.92)}" width="${f(s * 0.8)}" height="${f(s * 0.16)}" rx="4" fill="#ffe08a"/>`;
      out += `<rect x="${f(x - s * 0.4)}" y="${f(y + s * 0.76)}" width="${f(s * 0.8)}" height="${f(s * 0.16)}" rx="4" fill="#ffe08a"/>`;
      out += `<line x1="${f(x)}" y1="${f(y + s * 0.92)}" x2="${f(x)}" y2="${f(y + s * 1.5)}" stroke="#ffcf5c" stroke-width="6"/>`;
    }
    return out;
  },

  firework({ r, pick, c }) {
    let out = '';
    const bursts = [
      [W / 2, 500, 250],
      [r(160, 260), r(340, 420), 120],
      [r(700, 800), r(360, 460), 130],
      [r(200, 300), r(680, 740), 100],
      [r(660, 780), r(680, 740), 100],
    ];
    for (const [x, y, s] of bursts) {
      const color = pick(c);
      for (let i = 0; i < 36; i++) {
        const a = (i / 36) * Math.PI * 2;
        const len = s * r(0.7, 1);
        const x2 = x + Math.cos(a) * len;
        const y2 = y + Math.sin(a) * len;
        out += `<line x1="${f(x + Math.cos(a) * s * 0.15)}" y1="${f(y + Math.sin(a) * s * 0.15)}" x2="${f(x2)}" y2="${f(y2)}" stroke="${color}" stroke-width="4" stroke-linecap="round" opacity=".85"/>`;
        out += `<circle cx="${f(x2)}" cy="${f(y2)}" r="7" fill="${pick(c)}"/>`;
      }
      out += `<circle cx="${f(x)}" cy="${f(y)}" r="14" fill="#fff"/>`;
    }
    return out;
  },

  blossom({ r, pick, c }) {
    let out = `<circle cx="${f(r(380, 580))}" cy="520" r="250" fill="#ffd6a5" opacity=".18"/>`;
    const branches = [
      [-20, 820, 300, 600, 820, 380],
      [300, 640, 400, 480, 420, 300],
      [520, 520, 640, 620, 800, 700],
    ];
    for (const [x1, y1, cx, cy, x2, y2] of branches) {
      const ex = x2 + r(-40, 40);
      const ey = y2 + r(-40, 40);
      out += `<path d="M${x1} ${y1}Q${cx} ${cy} ${f(ex)} ${f(ey)}" stroke="#3b1410" stroke-width="16" fill="none" stroke-linecap="round"/>`;
      for (let i = 1; i <= 6; i++) {
        const t = i / 6;
        const x = (1 - t) ** 2 * x1 + 2 * (1 - t) * t * cx + t ** 2 * ex;
        const y = (1 - t) ** 2 * y1 + 2 * (1 - t) * t * cy + t ** 2 * ey;
        out += petalFlower(x + r(-20, 20), y + r(-20, 20), r(22, 40), pick(c.slice(0, 3)), '#f6c85f');
      }
    }
    for (let i = 0; i < 24; i++) out += `<ellipse cx="${f(r(0, W))}" cy="${f(r(250, H))}" rx="10" ry="6" fill="${pick(c)}" opacity=".7"/>`;
    return out;
  },

  mountain({ r, pick, c }) {
    let out = `<circle cx="${f(r(360, 600))}" cy="${f(r(400, 470))}" r="150" fill="#c62828"/>`;
    for (let layer = 0; layer < 4; layer++) {
      const base = 600 + layer * 130;
      let d = `M0 ${H}L0 ${f(base)}`;
      for (let x = 0; x <= W + 160; x += 160) d += `L${x} ${f(base - r(0, 160))}`;
      d += `L${W} ${H}Z`;
      out += `<path d="${d}" fill="${[c[2], c[0], c[1], c[3]][layer]}"/>`;
    }
    for (let i = 0; i < 6; i++) {
      const x = r(60, 800);
      const y = r(300, 700);
      out += `<path d="M${f(x)} ${f(y)}q30 -40 70 -10q40 -30 70 10z" fill="#fff4dc" opacity=".85"/>`;
    }
    return out;
  },

  starry({ r, pick, c }) {
    let out = '';
    const tilt = r(-0.4, 0.4);
    for (let i = 0; i < 700; i++) {
      const t = r(-1, 1);
      const spread = (r(-1, 1) + r(-1, 1)) * 70;
      const x = W / 2 + t * 480;
      const y = 540 - t * 260 + Math.sin(t * 3 + tilt) * 60 + spread;
      out += `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r(1.5, 6))}" fill="${pick(c)}" opacity="${r(0.4, 1).toFixed(2)}"/>`;
    }
    for (let i = 0; i < 5; i++) {
      const x = r(150, 850);
      const y = r(300, 750);
      out += `<line x1="${f(x)}" y1="${f(y)}" x2="${f(x + 110)}" y2="${f(y - 80)}" stroke="#fff" stroke-width="3" opacity=".6"/>` + star(x, y, 18, '#fff');
    }
    return out;
  },
};
