# hongbao · 红包封面工坊

批量制作微信红包封面并上架的小 Demo。生图走可替换的外部 AI 接口；上架仍是本地模拟。

```
写画面描述 + 可选参考图 → 调用外部 AI 生成原图 ┐
                 导入成品图 → 裁剪到封面比例 ┴→ 确认原图 → 红包效果预览 → 导出 JPEG → 模拟上架 → 模拟店铺
```

画面内容只由你写的描述和参考图决定，应用只补充微信封面需要的构图要求。没有配置真实生图时，界面会明确提示，不会用模拟图冒充正式作品。

## 运行

只需要 Node.js 20.12 或更高版本，没有第三方依赖。

```bash
cp .env.example .env
# 编辑 .env，填入业务空间 ID 和密钥；只用“导入成品图”可以先不填
npm start
```

然后在浏览器打开 <http://127.0.0.1:3000>。

开发时可以用 `npm run dev`，修改服务端代码后会自动重启。改完 `.env` 后需要重新启动。

## 接入千问（默认配置）

`.env.example` 已按阿里云百炼的千问 `qwen-image-3.5`（北京地域）填好，只差业务空间 ID 和密钥：

1. 用阿里云主账号打开[百炼](https://www.aliyun.com/product/bailian)，同意协议即开通。提示未实名时，先完成实名认证。
2. 在控制台选择**华北 2（北京）**地域，打开 API Key 页面，创建并立即保存密钥。新密钥只完整显示一次，各地域的密钥不通用。见[官方说明](https://help.aliyun.com/zh/model-studio/get-api-key)。
3. 点击控制台右上角的图标，复制业务空间 ID。密钥要属于同一个业务空间。见[官方说明](https://help.aliyun.com/zh/model-studio/obtain-the-app-id-and-workspace-id)。
4. 在 `.env` 里改这两行，再重启服务：

```bash
# 把 {WorkspaceId} 连同大括号一起换成业务空间 ID
IMAGE_API_BASE=https://{WorkspaceId}.cn-beijing.maas.aliyuncs.com/compatible-mode/v1
IMAGE_API_KEY=你的密钥
```

其余几项保持 `.env.example` 的默认值即可：

```bash
IMAGE_PROVIDER=openai
IMAGE_MODEL=qwen-image-3.5
IMAGE_SIZE=960x1280
IMAGE_REFERENCE=json
IMAGE_TIMEOUT_MS=300000
```

用 `qwen-image-3.5` 前要知道两点：

- **参考图另收费**：输入图和输出图分别按张计费，见[模型价格](https://help.aliyun.com/zh/model-studio/qwen-image-3-5)。`qwen-image-2.1-turbo` 只按输出图计费。
- **推理可能在境外节点进行**：3.5 在北京地域的部署范围是“中国弹性区”，推理可能在中国内地以外的可用地域进行，见[官方说明](https://help.aliyun.com/zh/model-studio/beijing-access-information)。`qwen-image-2.1-turbo` 仅在境内推理。

常带参考图，或者素材有保密要求时，可以把 `IMAGE_MODEL` 改回 `qwen-image-2.1-turbo`，其余配置不变，重启后生效。

密钥只放在本机 `.env` 或环境变量里，不要写进代码，也不要提交到仓库。价格和免费额度以[百炼价格页](https://help.aliyun.com/zh/model-studio/model-pricing)为准。

业务空间 ID、密钥或模型名没填时，服务仍可启动，也能导入成品图，但不能生成，页面顶部会提示缺哪一项。

### 换成其它服务

只有**不带参考图**的生成，才可能只改 `IMAGE_API_BASE`、`IMAGE_API_KEY`、`IMAGE_MODEL` 就换服务，而且对方要兼容 OpenAI 的 `/images/generations`，`IMAGE_SIZE` 也要按对方文档调整。

**带参考图时，各家格式不同**，还要选对 `IMAGE_REFERENCE`：

| 服务 | `IMAGE_REFERENCE` | 说明 |
| --- | --- | --- |
| 阿里云百炼千问 | `json` | 见[接口文档](https://help.aliyun.com/zh/model-studio/qwen-image-generation-and-editing-api-reference) |
| OpenAI | `edits` | 以 multipart 上传到 `/images/edits` |
| 火山 Seedream | `json` | 按[接口文档](https://docs.volcengine.com/docs/ark/image-generation-api?lang=zh)格式相同，未实测。默认会加“AI 生成”水印 |
| xAI Grok | `off` | 参考图格式[不同](https://docs.grok.com/developers/model-capabilities/images/editing)，目前没有适配 |
| 阿里云百炼万相 | 不支持 | 接口格式不同，文字出图也要另写适配 |

### 环境变量

| 变量 | 作用 |
| --- | --- |
| `IMAGE_PROVIDER` | `openai` 或 `http` 为真实生图；`mock` 仅本地调试，固定图案，描述不影响画面 |
| `IMAGE_API_BASE` | 图片接口根地址，不填时为 `https://api.openai.com/v1` |
| `IMAGE_API_KEY` | 外部 AI 密钥 |
| `IMAGE_MODEL` | 生图模型名 |
| `IMAGE_SIZE` | 可选。发给接口的尺寸，例如某些模型支持的竖图尺寸。留空则不发送，由该服务默认 |
| `IMAGE_QUALITY` | 可选。质量参数，取值以该服务文档为准 |
| `IMAGE_RESPONSE_FORMAT` | 可选。若该服务要求 `b64_json` 或 `url` 再填写。本项目两种返回都能识别 |
| `IMAGE_GENERATE_PATH` | 文生图路径，默认 `/images/generations` |
| `IMAGE_REFERENCE` | 参考图怎么传：`json` 放进文生图的 JSON 请求；`edits` 以文件上传到编辑接口；`off` 不传。不填时为 `edits`，`.env.example` 里是 `json` |
| `IMAGE_EDIT_PATH` | 仅 `edits` 使用。编辑接口路径，默认 `/images/edits` |
| `IMAGE_EDIT_IMAGE_FIELD` | 仅 `edits` 使用。图片字段名，默认 `image`。若文档要求 `image[]` 再改 |
| `IMAGE_TIMEOUT_MS` | 等待生图的超时毫秒数，默认 `300000`，也就是 300 秒。这也是 Node 自带请求的上限，填更大的数不会等更久 |
| `IMAGE_CONCURRENCY` | 同时提交几张，默认 `2`，其余排队。接口提示请求过于频繁时改为 `1` |
| `PORT` / `HOST` | 本地服务端口和监听地址 |
| `MARKET_PROVIDER` | 上架渠道，目前只支持 `mock` |

无参考图时，服务会向 `{IMAGE_API_BASE}{IMAGE_GENERATE_PATH}` 发送 JSON，字段包括 `model`、`prompt`、`n`，以及你填写了的 `size`、`quality`、`response_format`。请求头使用 `Authorization: Bearer <IMAGE_API_KEY>`。

有参考图时：

- `IMAGE_REFERENCE=json`：仍发到同一个地址，JSON 里多一个 `image` 字段，内容是 `data:图片类型;base64,...`。
- `IMAGE_REFERENCE=edits`：改为向 `{IMAGE_API_BASE}{IMAGE_EDIT_PATH}` 发送 `multipart/form-data`，附上参考图文件和同样的提示词。

若接口返回错误，页面会显示失败原因，不会改用模拟图顶替。

## 导入成品图

在 Cursor、Grok 或其它工具里出好的图，可以直接做成封面，不需要配置生图密钥：

1. 把图片保存到电脑。Cursor 的 agent 出图后，默认存在当前项目的 `assets/` 文件夹；网页或聊天工具里的图，下载原图即可。
2. 在工作台右上角点“导入成品图”，选择 PNG、JPEG、WebP 或 GIF，不超过 30 MB。GIF 只取一帧静态画面。
3. 比例和封面不同时，窗口里会框出保留的画面，框外变暗的部分会被裁掉，并标出裁掉多少。拖动方框或滑块可以调整位置。图片只按比例缩放，不会拉伸变形。
4. 填好名称，点“按框内画面导入”。之后和生成的封面一样，依次确认、预览、导出。

应用只保存裁好的 957×1278 画面，不保存原文件。想重新裁剪，再导入一次即可。出图时直接要求 3:4 竖图，能少裁一些。

## 怎么写画面描述

**每行单独生成一张封面**，几行不会合成一张图。同一张图的要求都写在同一行，最多 500 个字。写清楚主体、场景、风格和配色。要写在封面上的字，用引号标出来，例如：

- 新年：`一只戴红围巾的橘猫坐在雪地里，身后是暖黄色灯笼和飘落的雪花，水彩插画，写上“新年快乐”四个字`
- 生日，保留参考图里的人物：`以参考图里的小孩为主角，保持长相和发型，戴着生日帽抱着小羊玩偶，3D 卡通风格，上方用圆润的彩色字写上“生日快乐”四个字`
- 指定字体和位置：`红色剪纸风格的小羊和祥云，画面中下部用金色书法写上“羊年大吉”四个字`

描述里写了要放的字，提示词会要求模型逐字写准、不加别的字、字体与画面协调。描述没提文字时，不作要求，也不禁止。

应用还会自动补充：3:4 竖图、不画头像和按钮，以及避开会被微信界面挡住的位置。按[官方封面设计指引](https://cover.weixin.qq.com/cgi-bin/mmcover-bin/readtemplate?t=page/index.html#/doc?page=design)的示意图测量，头像、昵称和祝福语约在画面高度的 20%～45%，“开”按钮和下摆约从 86% 开始。文字适合放在最上方 20% 以内，或 45%～85% 之间。

在封面详情里展开“实际发送的提示词”，可以看到完整内容。千问默认还会在服务端改写提示词，改写后的内容这里看不到。模型不一定每次都照做，尤其是文字和人物长相，导出前请逐字、逐张检查。

## 参考图怎么用

1. 在工作台“参考图”处选择一张 PNG、JPEG、WebP 或 GIF，大小不超过 8 MB。
2. 上传成功后，左侧会显示这张参考图；刷新页面后仍可从缩略图里重新选中。
3. 点击“生成 N 张封面”。如果当前接口开启了参考图，服务会把这张图和每条描述一起发给模型。
4. 想保留图里的人物、宠物或物品，要在描述里写明；没写明时，只借鉴构图、配色和气质。提示词会要求不画图里的商标和水印，不影响你在描述里要求写的字。
5. 不想用参考图时，点“移除参考图”。这只会取消本次选用，不会删除已上传的文件。

参考图只存在本地 `data/` 目录。请只上传你有权使用的图片。

## 怎么体验

1. 配好真实生图后，在工作台写画面描述，每行一张，可再上传参考图，点击“生成 N 张封面”。
2. 点击一张封面，确认原图后查看红包效果预览。不满意可以点“换一张”。
3. 点击“导出 JPEG”，得到 957×1278、不超过 500 KB 的上传用图片。
4. 填写商品名和价格，点击“模拟上架”，再到“模拟店铺”查看。

### 生成进度

- 点击后，每条描述先出现一张占位卡，显示第几张和已用时间。出一张显示一张。
- 某张失败时，只在那张卡上显示原因，点“重试”只重新生成这一张。“换一张”失败时，原来的图会保留。
- 生成在本地服务里进行，刷新或关闭页面都不影响，也不会重复提交。全部结束前不能再提交新的一批。
- 服务中途停止时，没完成的会在重启后标为“已中断”，不会自动重试。已经提交给接口的那张可能已经计费，是否重试由你决定。
- 终端会打印每张图的开始、用时和失败原因，不打印密钥和参考图内容。

也可以用“一键完成并上架全部”把所有未上架的封面一次走完。

## 目前是模拟的部分

| 环节 | 当前实现 | 以后接入真实服务 |
| --- | --- | --- |
| 图片生成 | 已支持真实接口，默认配置为千问；未配置时明确提示未接通 | 填好 `.env` 即可使用。换服务见“换成其它服务”，参考图格式要一并核对 |
| 上架 | `server/providers/market.js` 只在本地生成模拟商品编号 | 接入目标平台允许的上架方式；微信红包封面需在[微信红包封面开放平台](https://cover.weixin.qq.com/)提交审核 |
| 数据存储 | `data/` 下的本地 JSON 和图片文件 | 换成数据库和对象存储 |
| 红包预览 | `web/cover.js` 中的近似示意界面，遮挡位置按官方示意图测量 | 实际展示位置以微信平台为准 |

## 目录结构

```
server/
  index.js                 HTTP 服务与接口
  pipeline.js              封面流程：生成或导入 → 确认 → 导出 → 上架
  prompt.js                生图提示词：用户描述加封面固定要求
  jpeg.js                  导出文件的格式、尺寸、大小校验
  image-bytes.js           识别上传图和生成图的格式
  store.js                 本地存储
  config.js                配置与导出规格
  providers/image.js       生图服务入口
  providers/openai-image.js  OpenAI 兼容图片 HTTP 接口
  providers/market.js      模拟上架
web/
  app.js                   页面交互
  cover.js                 裁剪、JPEG 导出与红包预览
test/                      生图请求格式与任务进度测试，运行 npm test
```

## 售卖前要留意的规则

以下是对官方条款的摘录，不是法律意见，以条款最新版本为准。

- **封面上的文字**：[微信红包封面审核标准](https://support.weixin.qq.com/cgi-bin/mmsupportacctnodeweb-bin/pages/RZue8BGXifzTKk1I)规定，文字仅限主体名称、价值观、自有商标和必要的祝福语，所以可以写“新年快乐”这类祝福语。不能放广告语、二维码、联系方式、口令。有外文时要提供中文翻译，审核会延长到一个月。
- **真人肖像**：[官方封面设计指引](https://cover.weixin.qq.com/cgi-bin/mmcover-bin/readtemplate?t=page/index.html#/doc?page=design)建议尽量不出现真实人物肖像；包含时，需要提供肖像权证明材料。用真人照片当参考图、并要求保留长相时要留意这一条。
- **商用**：[百炼服务协议](https://terms.alicdn.com/legal-agreement/terms/common_platform_service/20230728213935489/20230728213935489.html)里没有看到禁止把 API 生成的图用于商业用途的条款。第 7.5～7.7 条要求你自行判断权利归属、评估侵权风险，并说明别人可能得到相似的图。
- **不要用体验页的图**：在百炼控制台“体验”里生成的图[不得商用，也不得提供给第三方](https://terms.alicdn.com/legal-agreement/terms/common_platform_service/20260716114753386/20260716114753386.html)。
- **标识**：[《人工智能生成合成内容标识办法》](https://www.cac.gov.cn/2025-03/14/c_1743654684782215.htm)第十条要求，用户在网上发布 AI 生成内容时主动声明，并使用平台提供的标识功能。千问接口默认不加可见水印。
- **元数据**：本应用裁剪和导出时会重新编码图片，原文件里的元数据（可能包含 AI 来源标识）不会保留，发布时请自行声明。

## 参考

制作流程和导出规格参考了 [vane-gpt-image-skills](https://github.com/VaneAi888/vane-gpt-image-skills/blob/main/docs/wechat-red-packet-cover.md)。实际上传要求请以微信红包封面开放平台为准，使用 AI 生成的图片售卖前请自行确认版权和平台规则。接口字段、模型和限制以你所选用的外部 AI 服务文档为准。
