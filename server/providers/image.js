import { SPEC, config } from '../config.js';
import { createOpenAIImageProvider } from './openai-image.js';

/**
 * 图片生成服务的统一接口：
 *   generate({ prompt, seed, reference }) => Promise<{ ext, mime, data: Buffer }>
 *
 * 图片内容只应包含封面原图本身。
 */
export function createImageProvider(name = config.imageProvider) {
  if (name === 'mock') return mockProvider;
  if (name === 'openai' || name === 'http') return createOpenAIImageProvider(config.image);
  throw new Error(`未知的图片生成服务 "${name}"，可选值为 openai、http 或 mock`);
}

const { width: W, height: H } = SPEC;

// 模拟图不反映画面描述，只用一套固定的灯笼图案和配色。
const BACKGROUND = ['#1c0b0b', '#6e1717'];
const COLORS = ['#ff4d3d', '#ffb347', '#ffe08a', '#e8344e'];

const mockProvider = {
  name: 'mock',
  isMock: true,
  ready: true,
  missing: [],
  supportsReference: false,
  notReadyMessage: '',
  async generate({ seed }) {
    return { ext: 'svg', mime: 'image/svg+xml', data: Buffer.from(renderSvg(seed)) };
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

function renderSvg(seed) {
  const rand = rng(seed);
  const r = (lo, hi) => lo + rand() * (hi - lo);
  const pick = (arr) => arr[Math.floor(rand() * arr.length)];

  let sparkles = '';
  for (let i = 0; i < 90; i++) {
    sparkles += `<circle cx="${f(r(0, W))}" cy="${f(r(0, H))}" r="${f(r(1, 4))}" fill="${pick(COLORS)}" opacity="${r(0.2, 0.8).toFixed(2)}"/>`;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<defs>
<linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${BACKGROUND[0]}"/><stop offset="1" stop-color="${BACKGROUND[1]}"/></linearGradient>
<radialGradient id="glow"><stop offset="0" stop-color="${COLORS[0]}" stop-opacity=".45"/><stop offset="1" stop-color="${COLORS[0]}" stop-opacity="0"/></radialGradient>
</defs>
<rect width="${W}" height="${H}" fill="url(#bg)"/>
<circle cx="${W / 2}" cy="560" r="520" fill="url(#glow)"/>
${sparkles}
${lanterns(r, pick)}
</svg>`;
}

function lanterns(r, pick) {
  let out = '';
  const spots = [0, 1, 2, 3, 4].map((i) => ({ x: 150 + i * 165 + r(-25, 25), y: r(380, 700), s: r(70, 110) }));
  spots[2].s = 140;
  spots[2].y = 540;
  for (const { x, y, s } of spots) {
    const color = pick(COLORS.slice(0, 2));
    out += `<line x1="${f(x)}" y1="0" x2="${f(x)}" y2="${f(y)}" stroke="#c9a36a" stroke-width="3" opacity=".6"/>`;
    out += `<circle cx="${f(x)}" cy="${f(y)}" r="${f(s * 1.6)}" fill="${color}" opacity=".15"/>`;
    out += `<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(s)}" ry="${f(s * 0.85)}" fill="${color}"/>`;
    for (const k of [0.35, 0.68]) out += `<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(s * k)}" ry="${f(s * 0.85)}" fill="none" stroke="#ffe08a" stroke-width="3" opacity=".55"/>`;
    out += `<rect x="${f(x - s * 0.4)}" y="${f(y - s * 0.92)}" width="${f(s * 0.8)}" height="${f(s * 0.16)}" rx="4" fill="#ffe08a"/>`;
    out += `<rect x="${f(x - s * 0.4)}" y="${f(y + s * 0.76)}" width="${f(s * 0.8)}" height="${f(s * 0.16)}" rx="4" fill="#ffe08a"/>`;
    out += `<line x1="${f(x)}" y1="${f(y + s * 0.92)}" x2="${f(x)}" y2="${f(y + s * 1.5)}" stroke="#ffcf5c" stroke-width="6"/>`;
  }
  return out;
}
