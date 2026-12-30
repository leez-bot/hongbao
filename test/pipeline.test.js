import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { createPipeline } from '../server/pipeline.js';
import { createStore } from '../server/store.js';

let dir;
let calls;
let logs;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'hongbao-'));
  calls = [];
  logs = [];
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

// 每次生图都停在这里，由测试决定成功还是失败。
const image = {
  name: 'fake',
  ready: true,
  supportsReference: true,
  generate: ({ prompt, reference }) =>
    new Promise((resolve, reject) => {
      const data = Buffer.from('image');
      calls.push({ prompt, reference, ok: () => resolve({ ext: 'png', mime: 'image/png', data }), fail: (m) => reject(new Error(m)) });
    }),
};

function setup(concurrency = 2) {
  const store = createStore(dir);
  const pipeline = createPipeline({ store, image, market: {}, concurrency, log: (line) => logs.push(line) });
  return { store, pipeline };
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 5));
const saved = () => JSON.parse(readFileSync(join(dir, 'db.json'), 'utf8')).covers;

test('提交后立即返回，按并发数排队，一张失败不影响其他张', async () => {
  const { store, pipeline } = setup();
  pipeline.generate({ themes: ['甲', '乙', '丙'] });
  assert.deepEqual(store.all().map((c) => [c.theme, c.batch.index, c.task.state]), [
    ['甲', 1, 'running'],
    ['乙', 2, 'running'],
    ['丙', 3, 'queued'],
  ]);
  calls[1].fail('内容审核未通过');
  await settle();
  assert.equal(calls.length, 3);
  assert.equal(store.all()[1].task.error, '内容审核未通过');
  calls[0].ok();
  calls[2].ok();
  await settle();
  assert.deepEqual(saved().map((c) => [c.status, c.task?.state]), [
    ['draft', undefined],
    ['pending', 'failed'],
    ['draft', undefined],
  ]);
});

test('还有任务时拒绝重复提交，同一张也不能重复重试', async () => {
  const { store, pipeline } = setup();
  pipeline.generate({ themes: ['甲'] });
  assert.throws(() => pipeline.generate({ themes: ['甲'] }), { status: 409 });
  assert.throws(() => pipeline.regenerate(store.all()[0].id), { status: 409 });
  assert.equal(calls.length, 1);
  calls[0].ok();
  await settle();
});

test('换一张失败时保留原图和状态', async () => {
  const { store, pipeline } = setup();
  pipeline.generate({ themes: ['甲'] });
  calls[0].ok();
  await settle();
  const [cover] = store.all();
  pipeline.confirm(cover.id);
  const before = { ...cover };
  pipeline.regenerate(cover.id);
  assert.throws(() => pipeline.confirm(cover.id), { status: 409 });
  calls[1].fail('超时');
  await settle();
  assert.equal(cover.task.state, 'failed');
  assert.deepEqual([cover.status, cover.version, cover.source], [before.status, before.version, before.source]);
});

test('重启后把遗留任务标为中断，不自动重试', async () => {
  const first = setup(1);
  first.pipeline.generate({ themes: ['甲', '乙'] });
  assert.equal(calls.length, 1);

  const { store, pipeline } = setup(1);
  pipeline.recover();
  await settle();
  assert.equal(calls.length, 1);
  assert.deepEqual(saved().map((c) => c.task.state), ['interrupted', 'interrupted']);
  assert.match(store.all()[0].task.error, /可能已经计费/);
  assert.match(store.all()[1].task.error, /没有提交/);

  pipeline.regenerate(store.all()[0].id);
  calls[1].ok();
  await settle();
  assert.equal(store.all()[0].status, 'draft');
  pipeline.discard(store.all()[1].id);
  assert.equal(saved().length, 1);
});

test('终端日志包含开始、用时和失败原因', async () => {
  const { pipeline } = setup();
  pipeline.generate({ themes: ['甲', '乙'] });
  calls[0].ok();
  calls[1].fail('余额不足');
  await settle();
  assert.match(logs[0], /^开始 .*「甲」第 1\/2 张$/);
  assert.ok(logs.some((l) => /^成功 .*「甲」.*用时 \d+\.\d 秒$/.test(l)));
  assert.ok(logs.some((l) => /^失败 .*「乙」.*用时 \d+\.\d 秒：余额不足$/.test(l)));
});

const promptFor = async (theme, { reference, supportsReference = true } = {}) => {
  const store = createStore(dir);
  const pipeline = createPipeline({ store, image: { ...image, supportsReference }, market: {}, log: () => {} });
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  const referenceId = reference ? pipeline.addReference({ name: 'ref.png', data: png }).id : undefined;
  pipeline.generate({ themes: [theme], referenceId });
  await settle();
  calls.at(-1).ok();
  await settle();
  return calls.at(-1).prompt;
};

test('提示词以用户描述为准，不强加风格，也不禁止文字', async () => {
  const prompt = await promptFor('以参考图的小孩为中心，写上“新年快乐”', { reference: true });
  assert.ok(prompt.startsWith('画面描述：以参考图的小孩为中心，写上“新年快乐”\n'));
  assert.doesNotMatch(prompt, /云朵|花瓣|星光|不要照抄|不要出现文字|不出现任何文字/);
  assert.match(prompt, /3:4 竖图/);
  assert.doesNotMatch(prompt.split('\n').slice(1).join(''), /[“”"]|\d%/);
  assert.match(prompt, /逐字准确写出/);
  assert.match(prompt, /描述里要求写的文字不受影响/);
  assert.match(prompt, /保持长相、发型等特征一致/);
  assert.match(prompt, /不要画出参考图里的商标和水印/);
});

test('没有参考图或接口不支持时，提示词不提参考图', async () => {
  assert.doesNotMatch(await promptFor('雪地橘猫'), /参考图/);
  assert.doesNotMatch(await promptFor('雪地橘猫', { reference: true, supportsReference: false }), /参考图/);
});

test('描述最多 500 字', () => {
  const { pipeline } = setup();
  assert.throws(() => pipeline.generate({ themes: ['甲', '长'.repeat(501)] }), { status: 400, message: /第 2 条/ });
  pipeline.generate({ themes: ['长'.repeat(500)] });
  assert.equal(calls.length, 1);
  assert.ok(logs[0].length < 80);
});

test('旧版带风格的封面可以继续换一张', async () => {
  const { store, pipeline } = setup();
  store.add({ id: 'old', theme: '新年好梦', styleId: 'cloud', styleName: '云朵花雨', version: 2, status: 'exported', referenceId: null });
  pipeline.regenerate('old');
  calls[0].ok();
  await settle();
  const cover = store.find('old');
  assert.deepEqual([cover.status, cover.version, cover.task], ['draft', 3, null]);
  assert.doesNotMatch(cover.prompt, /云朵/);
});
