import { randomUUID } from 'node:crypto';

/**
 * 上架渠道的统一接口：
 *   list({ coverId, title, price, file }) => Promise<{ listingId, channel, status }>
 */
export function createMarketProvider(name) {
  if (name === 'mock') return mockProvider;
  // TODO(真实接入): 在这里接入目标平台允许的上架方式。
  // 微信红包封面需要在微信红包封面开放平台（cover.weixin.qq.com）提交并审核。
  throw new Error(`未知的上架渠道 "${name}"，目前只实现了 mock`);
}

const mockProvider = {
  name: 'mock',
  isMock: true,
  async list() {
    return { listingId: `MOCK-${randomUUID().slice(0, 8).toUpperCase()}`, channel: 'mock', status: 'on_sale' };
  },
};
