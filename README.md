# hongbao · 红包封面工坊

批量制作微信红包封面并上架的小 Demo，先把完整流程跑通。

```
输入主题 + 选择风格 → 批量生成原图 → 确认原图 → 红包效果预览 → 导出 JPEG → 模拟上架 → 模拟店铺
```

## 运行

只需要 Node.js 20.12 或更高版本，没有第三方依赖。

```bash
npm start
```

然后在浏览器打开 <http://127.0.0.1:3000>。

开发时可以用 `npm run dev`，修改服务端代码后会自动重启。

## 怎么体验

1. 在工作台输入几个主题（每行一个），选一种风格，点击“生成封面”。
2. 点击一张封面，确认原图后查看红包效果预览。不满意可以点“换一张”。
3. 点击“导出 JPEG”，得到 957×1278、不超过 500 KB 的上传用图片。
4. 填写商品名和价格，点击“模拟上架”，再到“模拟店铺”查看。

也可以用“一键完成并上架全部”把所有未上架的封面一次走完。

## 目前是模拟的部分

| 环节 | 当前实现 | 以后接入真实服务 |
| --- | --- | --- |
| 图片生成 | `server/providers/image.js` 按风格程序化绘制 SVG，主题暂不影响画面内容 | 实现新的生图服务，接入 AI 生图 API，填入 `IMAGE_API_KEY` |
| 上架 | `server/providers/market.js` 只在本地生成模拟商品编号 | 接入目标平台允许的上架方式；微信红包封面需在[微信红包封面开放平台](https://cover.weixin.qq.com/)提交审核 |
| 数据存储 | `data/` 下的本地 JSON 和图片文件 | 换成数据库和对象存储 |
| 红包预览 | `web/cover.js` 中的近似示意界面 | 实际展示位置以微信平台为准 |

需要改端口或配置服务时，把 `.env.example` 复制为 `.env`。

## 目录结构

```
server/
  index.js            HTTP 服务与接口
  pipeline.js         封面流程：生成 → 确认 → 导出 → 上架
  styles.js           风格目录与生图提示词
  jpeg.js             导出文件的格式、尺寸、大小校验
  store.js            本地存储
  config.js           配置与导出规格
  providers/          生图、上架服务（当前为 mock）
web/
  app.js              页面交互
  cover.js            JPEG 导出与红包预览
```

## 参考

制作流程和导出规格参考了 [vane-gpt-image-skills](https://github.com/VaneAi888/vane-gpt-image-skills/blob/main/docs/wechat-red-packet-cover.md)。实际上传要求请以微信红包封面开放平台为准，使用 AI 生成的图片售卖前请自行确认版权和平台规则。
