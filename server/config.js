import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

const envFile = join(ROOT, '.env');
if (existsSync(envFile) && process.loadEnvFile) process.loadEnvFile(envFile);

function env(name, fallback = '') {
  const value = process.env[name];
  return value == null || value === '' ? fallback : value;
}

export const config = {
  port: Number(process.env.PORT || 3000),
  host: process.env.HOST || '127.0.0.1',
  dataDir: process.env.DATA_DIR || join(ROOT, 'data'),
  imageProvider: env('IMAGE_PROVIDER', 'openai'),
  marketProvider: env('MARKET_PROVIDER', 'mock'),
  image: {
    apiKey: env('IMAGE_API_KEY'),
    apiBase: env('IMAGE_API_BASE', 'https://api.openai.com/v1').replace(/\/+$/, ''),
    model: env('IMAGE_MODEL'),
    size: env('IMAGE_SIZE'),
    quality: env('IMAGE_QUALITY'),
    responseFormat: env('IMAGE_RESPONSE_FORMAT'),
    generatePath: env('IMAGE_GENERATE_PATH', '/images/generations'),
    editPath: env('IMAGE_EDIT_PATH', '/images/edits'),
    editImageField: env('IMAGE_EDIT_IMAGE_FIELD', 'image'),
    // edits：multipart 发到编辑接口；json：以 data URI 放进文生图 JSON；off：不传参考图。
    referenceMode: env('IMAGE_REFERENCE', 'edits'),
    timeoutMs: Number(env('IMAGE_TIMEOUT_MS', '300000')),
    concurrency: Math.max(1, Math.floor(Number(env('IMAGE_CONCURRENCY', '2'))) || 1),
  },
};

// 静态封面的导出规格，来自参考项目的约定；实际上传以微信红包封面开放平台为准。
export const SPEC = {
  width: 957,
  height: 1278,
  maxBytes: 500_000,
  maxBatch: 8,
  // 千问建议提示词不超过 4500 Token，500 字加上固定要求仍有充足余量。
  maxDescription: 500,
  maxReferenceBytes: 8_000_000,
  maxReferences: 12,
  // 裁好的 957×1278 PNG，未压缩约 4.9 MB。
  maxImportBytes: 8_000_000,
};
