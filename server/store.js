import { mkdirSync, readFileSync, renameSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

// 本地 JSON + 文件存储，后续可替换为数据库和对象存储。
export function createStore(dir) {
  const filesDir = join(dir, 'files');
  const dbPath = join(dir, 'db.json');
  mkdirSync(filesDir, { recursive: true });
  const db = existsSync(dbPath) ? JSON.parse(readFileSync(dbPath, 'utf8')) : { covers: [] };

  function save() {
    writeFileSync(`${dbPath}.tmp`, JSON.stringify(db, null, 2));
    renameSync(`${dbPath}.tmp`, dbPath);
  }

  return {
    all: () => db.covers,
    find: (id) => db.covers.find((c) => c.id === id),
    add: (cover) => {
      db.covers.unshift(cover);
      return cover;
    },
    save,
    writeFile(name, data) {
      writeFileSync(join(filesDir, name), data);
      return name;
    },
    readFile: (name) => readFileSync(join(filesDir, name)),
  };
}
