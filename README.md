# hongbao · 红包封面工坊

批量制作微信红包封面并上架的小 Demo。生图走可替换的外部 AI 接口；上架仍是本地模拟。

```
输入主题 + 选择风格 + 可选参考图 → 调用外部 AI 生成原图 → 确认原图 → 红包效果预览 → 导出 JPEG → 模拟上架 → 模拟店铺
```

主题会写进生图提示词，用来约束画面内容。没有配置真实生图时，界面会明确提示，不会用模拟图冒充正式作品。

## 运行

只需要 Node.js 20.12 或更高版本，没有第三方依赖。

```bash
cp .env.example .env
# 编辑 .env，填入外部 AI 的地址、模型名和密钥
npm start
```

然后在浏览器打开 <http://127.0.0.1:3000>。

开发时可以用 `npm run dev`，修改服务端代码后会自动重启。改完 `.env` 后需要重新启动。

## 怎么接外部 AI

本项目默认调用 **OpenAI 兼容的图片 HTTP 接口**，不绑定某一家厂商。你只要准备三样东西：

1. **接口地址** `IMAGE_API_BASE`：该服务的 API 根路径。官方 OpenAI 一般是 `https://api.openai.com/v1`。如果用兼容网关或其它厂商，改成他们文档里的根地址。
2. **模型名** `IMAGE_MODEL`：该服务实际提供的生图模型 ID。不同服务命名不同，以该服务文档为准。
3. **密钥** `IMAGE_API_KEY`：在该服务的控制台申请。密钥只放在本机 `.env` 或运行环境的环境变量里，不要写进代码，也不要提交到仓库。

申请步骤因服务而异，通常是：注册该服务账号 → 开通图片生成能力 → 在控制台创建 API Key → 复制接口地址和可用模型名。费用、额度、可用地区和模型列表都以该服务当前文档和控制台为准，这里不转述价格或未核实的接口细节。

把 `.env.example` 复制为 `.env` 后，至少填写：

```bash
IMAGE_PROVIDER=openai
IMAGE_API_BASE=https://api.openai.com/v1
IMAGE_API_KEY=你的密钥
IMAGE_MODEL=该服务文档中的模型名
```

如果服务不是 OpenAI 官方，只改 `IMAGE_API_BASE`、`IMAGE_MODEL`，以及文档要求的其它可选字段。`IMAGE_PROVIDER=http` 与 `openai` 相同，都走这套兼容接口。

没有 `IMAGE_API_KEY` 或 `IMAGE_MODEL` 时，服务仍可启动，但生成会失败，页面顶部会提示还没接上真实生图。

### 环境变量

| 变量 | 作用 |
| --- | --- |
| `IMAGE_PROVIDER` | `openai` 或 `http` 为真实生图；`mock` 仅本地调试，主题不影响画面 |
| `IMAGE_API_BASE` | 图片接口根地址，默认 `https://api.openai.com/v1` |
| `IMAGE_API_KEY` | 外部 AI 密钥 |
| `IMAGE_MODEL` | 生图模型名 |
| `IMAGE_SIZE` | 可选。发给接口的尺寸，例如某些模型支持的竖图尺寸。留空则不发送，由该服务默认 |
| `IMAGE_QUALITY` | 可选。质量参数，取值以该服务文档为准 |
| `IMAGE_RESPONSE_FORMAT` | 可选。若该服务要求 `b64_json` 或 `url` 再填写。本项目两种返回都能识别 |
| `IMAGE_GENERATE_PATH` | 文生图路径，默认 `/images/generations` |
| `IMAGE_EDIT_PATH` | 带参考图时的路径，默认 `/images/edits` |
| `IMAGE_EDIT_IMAGE_FIELD` | 编辑接口里图片字段名，默认 `image`。若文档要求 `image[]` 再改 |
| `IMAGE_REFERENCE` | `edits`（默认）会在有参考图时调用编辑接口；`off` 则不传参考图 |
| `IMAGE_TIMEOUT_MS` | 等待生图的超时毫秒数，默认 `120000` |
| `PORT` / `HOST` | 本地服务端口和监听地址 |
| `MARKET_PROVIDER` | 上架渠道，目前只支持 `mock` |

无参考图时，服务会向 `{IMAGE_API_BASE}{IMAGE_GENERATE_PATH}` 发送 JSON，字段包括 `model`、`prompt`、`n`，以及你填写了的 `size`、`quality`、`response_format`。请求头使用 `Authorization: Bearer <IMAGE_API_KEY>`。

有参考图且 `IMAGE_REFERENCE=edits` 时，改为向 `{IMAGE_API_BASE}{IMAGE_EDIT_PATH}` 发送 `multipart/form-data`，附上参考图文件和同样的提示词。是否支持编辑接口、字段名和尺寸限制，都以该服务文档为准。若接口返回错误，页面会显示失败原因，不会改用模拟图顶替。

## 参考图怎么用

1. 在工作台“参考图”处选择一张 PNG、JPEG、WebP 或 GIF，大小不超过 8 MB。
2. 上传成功后，左侧会显示这张参考图；刷新页面后仍可从缩略图里重新选中。
3. 点击“生成封面”。如果当前接口开启了参考图，服务会把这张图和主题提示词一起发给模型。
4. 不想用参考图时，点“移除参考图”。这只会取消本次选用，不会删除已上传的文件。

参考图只存在本地 `data/` 目录。请只上传你有权使用的图片。

## 怎么体验

1. 配好真实生图后，在工作台输入几个主题（每行一个），选一种风格，可再上传参考图，点击“生成封面”。
2. 点击一张封面，确认原图后查看红包效果预览。不满意可以点“换一张”。
3. 点击“导出 JPEG”，得到 957×1278、不超过 500 KB 的上传用图片。
4. 填写商品名和价格，点击“模拟上架”，再到“模拟店铺”查看。

也可以用“一键完成并上架全部”把所有未上架的封面一次走完。

## 目前是模拟的部分

| 环节 | 当前实现 | 以后接入真实服务 |
| --- | --- | --- |
| 图片生成 | 默认调用外部 OpenAI 兼容图片接口；未配置时明确提示未接通 | 更换 `IMAGE_API_BASE` / `IMAGE_MODEL` 即可换服务 |
| 上架 | `server/providers/market.js` 只在本地生成模拟商品编号 | 接入目标平台允许的上架方式；微信红包封面需在[微信红包封面开放平台](https://cover.weixin.qq.com/)提交审核 |
| 数据存储 | `data/` 下的本地 JSON 和图片文件 | 换成数据库和对象存储 |
| 红包预览 | `web/cover.js` 中的近似示意界面 | 实际展示位置以微信平台为准 |

## 目录结构

```
server/
  index.js                 HTTP 服务与接口
  pipeline.js              封面流程：生成 → 确认 → 导出 → 上架
  styles.js                风格目录与生图提示词
  jpeg.js                  导出文件的格式、尺寸、大小校验
  image-bytes.js           识别上传图和生成图的格式
  store.js                 本地存储
  config.js                配置与导出规格
  providers/image.js       生图服务入口
  providers/openai-image.js  OpenAI 兼容图片 HTTP 接口
  providers/market.js      模拟上架
web/
  app.js                   页面交互
  cover.js                 JPEG 导出与红包预览
```

## 参考

制作流程和导出规格参考了 [vane-gpt-image-skills](https://github.com/VaneAi888/vane-gpt-image-skills/blob/main/docs/wechat-red-packet-cover.md)。实际上传要求请以微信红包封面开放平台为准，使用 AI 生成的图片售卖前请自行确认版权和平台规则。接口字段、模型和限制以你所选用的外部 AI 服务文档为准。
