import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

const envFile = join(ROOT, '.env');
if (existsSync(envFile) && process.loadEnvFile) process.loadEnvFile(envFile);

export const config = {
  port: Number(process.env.PORT || 3000),
  host: process.env.HOST || '127.0.0.1',
  dataDir: process.env.DATA_DIR || join(ROOT, 'data'),
  imageProvider: process.env.IMAGE_PROVIDER || 'mock',
  marketProvider: process.env.MARKET_PROVIDER || 'mock',
};

// 静态封面的导出规格，来自参考项目的约定；实际上传以微信红包封面开放平台为准。
export const SPEC = {
  width: 957,
  height: 1278,
  maxBytes: 500_000,
  maxBatch: 8,
};
