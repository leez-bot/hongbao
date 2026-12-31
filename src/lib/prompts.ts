export interface ThemeOption {
  id: string
  name: string
  emoji: string
  /** 三大主风格：萌系 / 国风 / 游戏CG */
  style: "cute" | "guofeng" | "gamecg" | "other"
  prompt: string
  defaultText: string
  /** 图生视频时的动作描述 */
  motionPrompt: string
  /** 本地动效默认粒子 */
  localEffect: "petals" | "snow" | "sparkles" | "confetti"
}

/** 构建生图提示词：有文字就画进图里；无文字才禁止文字。 */
export function buildPrompt(theme: ThemeOption, text: string): string {
  const trimmed = text.trim()
  if (trimmed) {
    return (
      theme.prompt +
      `, with elegant Chinese calligraphy text "${trimmed}" as a prominent festive centerpiece near the upper-middle area, carefully avoiding the bottom UI zone`
    )
  }
  return theme.prompt + ", no text, no words, no letters, no characters"
}

/**
 * 选了参考图、且参考图确实会发给模型时，在提示词末尾补充参考图的用法。
 * 规则沿用旧版：描述要求保留时保持特征；没说明时只借鉴构图、配色和气质；
 * 不画参考图里的商标和水印，但描述里要求写的文字照常写出。
 */
export function withReferencePrompt(prompt: string): string {
  return [
    prompt,
    "",
    "附带了一张参考图，按描述决定怎么参考：",
    "- 描述要求以参考图里的人物、动物或物品为主体，或要求保留它们时，保持长相、发型等特征一致，让人能认出是同一个。",
    "- 描述没有说明怎么参考时，只借鉴构图、配色和气质，重新绘制。",
    "- 不要画出参考图里的商标和水印。描述里要求写的文字不受影响，照常写出。",
  ].join("\n")
}

export const themeOptions: ThemeOption[] = [
  {
    id: "cute-sheep",
    name: "萌系羊羊",
    emoji: "🐑",
    style: "cute",
    defaultText: "喜气羊羊",
    localEffect: "confetti",
    motionPrompt:
      "The cute chibi sheep gently blinks and nods, soft wool fluff swaying. Golden confetti and red petals float down slowly. Lanterns sway lightly. Warm festive glow pulses softly. Gentle continuous motion, locked camera.",
    prompt:
      "WeChat red packet cover design for Year of the Goat/Sheep 2027, adorable chibi fluffy white sheep with big sparkling anime eyes and rosy cheeks, wearing a tiny red Chinese New Year silk cape with golden embroidery, hugging a glowing golden-trimmed red envelope, surrounded by floating golden confetti red petals and sparkles, warm tangerine-red bokeh background, kawaii cel-shaded illustration, vibrant saturated colors, vertical 3:4 aspect ratio, high quality",
  },
  {
    id: "guofeng-sheep",
    name: "国风瑞羊",
    emoji: "🏯",
    style: "guofeng",
    defaultText: "三阳开泰",
    localEffect: "petals",
    motionPrompt:
      "Red plum blossom petals drift slowly across the scene. Soft ink-wash mist moves through distant mountains. The auspicious sheep's wool and ribbons sway gently in the breeze. Golden clouds swirl subtly at the bottom. Elegant continuous motion, locked camera.",
    prompt:
      "WeChat red packet cover design for Year of the Goat/Sheep 2027, elegant auspicious white sheep with flowing silk ribbons in Chinese ink wash painting blended with anime aesthetics, misty mountain landscape, red plum blossom branches in foreground, golden auspicious clouds rising from below, negative space composition, ethereal eastern mythology atmosphere, red and gold accents on monochrome ink base, vertical 3:4 aspect ratio, high quality",
  },
  {
    id: "gamecg-sheep",
    name: "游戏CG神羊",
    emoji: "⚔️",
    style: "gamecg",
    defaultText: "前程似锦",
    localEffect: "sparkles",
    motionPrompt:
      "Dramatic rim light flickers across ornate golden armor and wool. Tiny sparkles and energy particles drift upward. The mythical sheep's mane moves in a soft wind. Background nebula and lantern glow pulse gently. Cinematic continuous motion, locked camera.",
    prompt:
      "WeChat red packet cover design for Year of the Goat/Sheep 2027, majestic mythical divine sheep with ornate golden armor and glowing crimson jewels, standing on floating golden clouds above a festival night city, dramatic volumetric lighting, highly detailed game CG illustration, luxurious red and gold palette, epic festive atmosphere, vertical 3:4 aspect ratio, high quality",
  },
  {
    id: "gold-sheep",
    name: "国潮鎏金羊",
    emoji: "✨",
    style: "other",
    defaultText: "羊羊得意",
    localEffect: "sparkles",
    motionPrompt:
      "Golden embossed patterns shimmer. Soft light sweeps across the metallic sheep relief. Auspicious clouds drift slowly. Subtle sparkle particles. Locked camera.",
    prompt:
      "WeChat red packet cover design, golden embossed sheep leaping through auspicious clouds, gilded gold craft texture, deep crimson red background with golden cloud patterns, Chinese Guochao national trend style, luxurious and noble, vertical 3:4 aspect ratio, high quality",
  },
  {
    id: "papercut-sheep",
    name: "剪纸福羊",
    emoji: "🏮",
    style: "other",
    defaultText: "万事如意",
    localEffect: "snow",
    motionPrompt:
      "Layered paper-cut shadows shift slightly. Soft snowfall outside. Lantern glow flickers. Gentle festive motion, locked camera.",
    prompt:
      "WeChat red packet cover design, multi-layer Chinese paper cutting art, red paper-cut sheep with golden floral patterns, traditional palace silhouette background, intricate folk paper craft, festive and refined, vertical 3:4 aspect ratio, high quality",
  },
  {
    id: "fortune-sheep",
    name: "吉祥有羊",
    emoji: "💰",
    style: "other",
    defaultText: "恭喜发财",
    localEffect: "confetti",
    motionPrompt:
      "Gold coins and confetti fall slowly. The cartoon sheep hugs the treasure bag with a tiny bounce. Lanterns sway. Cheerful motion, locked camera.",
    prompt:
      "WeChat red packet cover design, cute golden cartoon sheep carrying a treasure bag and gold ingots, festive red background, auspicious clouds, hanging lanterns, Guochao illustration style, cheerful and prosperous, vertical 3:4 aspect ratio, high quality",
  },
  {
    id: "birthday",
    name: "生日",
    emoji: "🎂",
    style: "other",
    defaultText: "生日快乐",
    localEffect: "confetti",
    motionPrompt:
      "Colorful confetti and balloons drift upward gently. Soft sparkles. Joyful continuous motion, locked camera.",
    prompt:
      "WeChat red packet cover design, birthday celebration theme, colorful confetti, balloons, warm pink and gold tones, joyful festive atmosphere, sparkles and stars, flat illustration style, clean composition, vertical 3:4 aspect ratio, high quality",
  },
  {
    id: "wedding",
    name: "婚礼",
    emoji: "💍",
    style: "other",
    defaultText: "百年好合",
    localEffect: "petals",
    motionPrompt:
      "Peony petals fall softly. Soft romantic light pulses on red and gold ornaments. Gentle continuous motion, locked camera.",
    prompt:
      "WeChat red packet cover design, Chinese wedding theme, double happiness symbol, red and gold luxurious, peony flowers, phoenix and dragon motifs, elegant romantic atmosphere, flat illustration, clean design, vertical 3:4 aspect ratio, high quality",
  },
]

export const primaryStyles = themeOptions.filter((t) =>
  ["cute", "guofeng", "gamecg"].includes(t.style)
)
