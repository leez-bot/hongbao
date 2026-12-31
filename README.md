# 🧧 红包封面 AI 工坊（羊年动态版）

用 AI 生成微信红包封面：静态底图 → 本地动效 / AI 图生视频 → 按微信规格导出。

本仓库基于 [majiayu000/hongbao](https://github.com/majiayu000/hongbao)（MIT）改造，主要变化：

- **生图与生视频分开配置**，可接不同服务、地址、模型和密钥
- **内置三大风格改为羊年**：萌系羊羊 / 国风瑞羊 / 游戏CG神羊
- **封面可带文字**（有文字就画进图；留空才禁止文字）
- **生图 / 动效有进度提示**
- 默认生图可走阿里云百炼千问 `qwen-image-3.5`（OpenAI 兼容）；默认视频走**本地粒子动效**（无需密钥）

![Next.js](https://img.shields.io/badge/Next.js-16-black)
![Node.js](https://img.shields.io/badge/Node.js-20.9+-339933)
![License](https://img.shields.io/badge/License-MIT-green)

## 它能做什么

- **AI 文生图**：可配置 OpenAI 兼容接口（默认千问）或 AtlasCloud 等
- **本地动效**：Node.js 粒子（花瓣/雪花/光斑/彩屑）+ 随依赖安装的 FFmpeg 编码，不消耗视频额度
- **AI 图生视频**：独立 `VIDEO_*` 配置（如 Kling via AtlasCloud）
- **一键编码**：导出约 960×1280、H.264、约 2.5 秒、码率上限 2800 kbps
- **Web 界面**：选羊年主题 → 写祝福语 → 生成 → 做动效 → 下载

## 快速开始

```bash
git clone https://github.com/leez-bot/hongbao.git
cd hongbao

npm install
npm run dev
# 浏览器打开 http://127.0.0.1:3000
```

只需要 Node.js 20.9 或更高版本，不需要 Python，也不用单独安装 FFmpeg（`npm install` 会通过 `ffmpeg-static` 带上）。

要用真实 AI 生图时，复制 `.env.example` 为 `.env`，填写 `IMAGE_*`；只用本地动效时保持 `VIDEO_PROVIDER=local` 即可。只想先看界面流程，可把 `IMAGE_PROVIDER` 设为 `mock`。

也可以把环境变量放在 `.env.local`（Next.js 会自动加载）。密钥不要提交到仓库。

## 生图配置（IMAGE_*）

| 变量 | 说明 |
|------|------|
| `IMAGE_PROVIDER` | `openai`（默认）/ `atlascloud` / `mock` |
| `IMAGE_API_BASE` | 接口根地址 |
| `IMAGE_API_KEY` | 密钥 |
| `IMAGE_MODEL` | 模型名，默认 `qwen-image-3.5` |
| `IMAGE_SIZE` | 如 `960x1280`（OpenAI 兼容时） |
| `IMAGE_GENERATE_PATH` | 默认 `/images/generations` |
| `IMAGE_TIMEOUT_MS` | 默认 300000 |
| `IMAGE_REFERENCE` | 参考图怎么传：`json`（默认，千问）/ `edits`（OpenAI）/ `off`（不传） |
| `IMAGE_EDIT_PATH` | 仅 `edits` 使用，默认 `/images/edits` |
| `IMAGE_EDIT_IMAGE_FIELD` | 仅 `edits` 使用，默认 `image` |

### 千问（默认示例）

1. 开通[阿里云百炼](https://www.aliyun.com/product/bailian)，在**华北 2（北京）**创建 API Key
2. 复制业务空间 ID，把 `.env` 里 `IMAGE_API_BASE` 的 `{WorkspaceId}` 换掉，并填写 `IMAGE_API_KEY`
3. 保持 `IMAGE_PROVIDER=openai`、`IMAGE_MODEL=qwen-image-3.5`

`qwen-image-3.5` 参考图另计费，推理可能在境外节点；详见百炼文档。可改回 `qwen-image-2.1-turbo`。

### AtlasCloud 生图示例

```bash
IMAGE_PROVIDER=atlascloud
IMAGE_API_BASE=https://api.atlascloud.ai/api/v1
IMAGE_API_KEY=你的密钥
IMAGE_MODEL=google/imagen4
```

## 参考图

页面左侧「参考图（可选）」可以点击选择图片，也可以把图片拖进去。支持 PNG、JPEG、WebP、GIF，不超过 8 MB。选好后会显示预览，可以「换一张」或点 × 移除。

生成静态封面时，如果选了参考图，它会和提示词一起发给生图接口：

- `IMAGE_REFERENCE=json`（默认，适合千问）：参考图以 data URI 放进文生图请求 JSON 的 `image` 字段。
- `IMAGE_REFERENCE=edits`（适合 OpenAI）：参考图以 multipart 文件上传到 `IMAGE_EDIT_PATH`。没有选参考图时仍走普通文生图接口。
- `IMAGE_REFERENCE=off`：不把参考图传给模型。

服务端按文件头判断真实格式，不支持的格式或超过 8 MB 会直接报错。

提示词里会补充参考图的用法：描述要求保留参考图里的人物、动物或物品时，保持长相、发型等特征；描述没说明怎么参考时，只借鉴构图、配色和气质；不画参考图里的商标和水印，描述里要求写的文字照常写出。想保留参考图里的主体，请在「自定义提示词」里写明，例如「以参考图里的小羊为主角，保持长相」。

如果当前生图方式用不了参考图（`IMAGE_PROVIDER=mock`、`atlascloud`，或 `IMAGE_REFERENCE=off`），参考图区域会用黄色文字说明「参考图不会发给模型」，生成后也会提示这张图没有使用参考图，不会假装参考图已经生效。

## 生视频配置（VIDEO_*）

| 变量 | 说明 |
|------|------|
| `VIDEO_PROVIDER` | `local`（默认）/ `atlascloud` / `custom` / `off` |
| `VIDEO_API_KEY` | AI 视频密钥；可留空并复用 `IMAGE_API_KEY` |
| `VIDEO_API_BASE` | 默认 AtlasCloud |
| `VIDEO_MODEL` | 默认 Kling `kwaivgi/kling-v3.0-pro/image-to-video` |
| `VIDEO_GENERATE_PATH` | 默认 `/model/generateVideo` |
| `VIDEO_EXPORT_DURATION_SEC` | 最终成片时长，默认 2.5 |
| `FFMPEG_BIN` | 可选，指定 ffmpeg 可执行文件；默认用 `ffmpeg-static` 自带的 |

`VIDEO_PROVIDER=local` 时不需要视频密钥，界面上的「本地动效」即可导出合格 MP4。  
「AI 图生视频」需要 `atlascloud` 或 `custom` 且密钥就绪。

## 三大羊年风格

| 风格 | 主题 | 特点 |
|------|------|------|
| 🎀 萌系 | 萌系羊羊 | Q 版绵羊、红金披风、送红包、暖色治愈 |
| 🏯 国风 | 国风瑞羊 | 水墨+动漫、瑞羊与梅、留白、红金点缀 |
| ⚔️ 游戏CG | 游戏CG神羊 | 神羊铠甲、戏剧光影、华丽节日夜景 |

另有国潮鎏金羊、剪纸福羊、吉祥有羊，以及生日/婚礼等通用主题。

## 微信红包动态封面规格（导出目标）

| 参数 | 建议 |
|------|------|
| 分辨率 | 960×1280（偶数，便于 H.264） |
| 编码 | H.264 / yuv420p |
| 时长 | 1–3 秒（本项目默认约 2.5s） |
| 帧率 | ≤30（本地动效 25fps） |
| 码率 | **&lt;2800 kbps**（等于 3000 也可能被拒） |
| 大小 | &lt;20MB |

实际上传以[微信红包封面开放平台设计指引](https://cover.weixin.qq.com/cgi-bin/mmcover-bin/readtemplate?t=page/index.html#/doc?page=design)为准。

## 命令行脚本（可选）

```bash
# 本地动效（任意底图）
node scripts/animate_local.mjs --input path/to/cover.png --output out.mp4 --effect petals

# --effect 可选 petals / snow / sparkles / confetti
```

## 开发说明

- 前端：Next.js（`src/app`）
- 生图：`src/lib/providers/image.ts`
- 生视频 / 本地动效：`src/lib/providers/video.ts` + `src/lib/animate-local.mjs`（Node.js）
- 主题与提示词：`src/lib/prompts.ts`

```bash
npm test          # 不调用付费接口的单元检查
npm run build     # 生产构建
```

## License

MIT。包含对 [majiayu000/hongbao](https://github.com/majiayu000/hongbao) 的致谢与版权声明，见 `LICENSE`。
