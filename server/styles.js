export const STYLES = [
  {
    id: 'cloud',
    name: '云朵花雨',
    motif: 'cloud',
    bg: ['#120d24', '#3a1f4f'],
    colors: ['#ff8fab', '#ffc2d1', '#b8a1ff', '#ffd166', '#8ee3ef'],
    prompt: '梦幻夜空中的彩色云朵，飘落的花瓣与星光',
  },
  {
    id: 'lantern',
    name: '夜色灯笼',
    motif: 'lantern',
    bg: ['#1c0b0b', '#6e1717'],
    colors: ['#ff4d3d', '#ffb347', '#ffe08a', '#e8344e'],
    prompt: '夜晚悬挂的红金灯笼，暖光照亮四周',
  },
  {
    id: 'firework',
    name: '新年烟花',
    motif: 'firework',
    bg: ['#070b22', '#1d2a63'],
    colors: ['#ffd166', '#ff6b6b', '#7bdff2', '#f7a1ff'],
    prompt: '夜空中绽放的彩色烟花，节日氛围',
  },
  {
    id: 'blossom',
    name: '梅花报春',
    motif: 'blossom',
    bg: ['#7a1016', '#c8402f'],
    colors: ['#ffe5d9', '#ffb4a2', '#ffd6a5', '#f6c85f'],
    prompt: '红色底上盛开的梅花枝，国风喜庆',
  },
  {
    id: 'mountain',
    name: '金色山河',
    motif: 'mountain',
    bg: ['#f6d7a7', '#e8825a'],
    colors: ['#b8322a', '#8c1f24', '#f2b134', '#5a1a2a'],
    prompt: '红日与金色层叠山峦，祥云环绕',
  },
  {
    id: 'starry',
    name: '星河流光',
    motif: 'starry',
    bg: ['#05050f', '#27204a'],
    colors: ['#ffffff', '#a0c4ff', '#ffc8dd', '#fde4cf', '#caffbf'],
    prompt: '深色星空中流动的星河与流星',
  },
];

export function getStyle(id) {
  return STYLES.find((s) => s.id === id);
}

export function buildPrompt(theme, style, { hasReference } = {}) {
  return [
    `微信红包封面插画，3:4 竖图。主题：${theme}。`,
    `画面必须围绕这个主题来画，让人一眼能看出主题内容。`,
    `风格：${style.prompt}。`,
    '主体位于画面中上部，避开顶部头像、昵称、祝福语区域和底部开红包按钮区域。',
    '画面中不要出现文字、头像、按钮或红包下摆。',
    hasReference
      ? '请参考附带参考图的构图、配色和材质气质重新绘制，不要照抄参考图里的文字、商标或具体人物。'
      : '',
  ].join('');
}
