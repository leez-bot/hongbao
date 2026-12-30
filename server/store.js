import { mkdirSync, readFileSync, renameSync, writeFileSync, existsSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';

// 本地 JSON + 文件存储，后续可替换为数据库和对象存储。
export function createStore(dir) {
  const filesDir = join(dir, 'files');
  const dbPath = join(dir, 'db.json');
  mkdirSync(filesDir, { recursive: true });
  const db = existsSync(dbPath) ? JSON.parse(readFileSync(dbPath, 'utf8')) : { covers: [], references: [] };
  if (!Array.isArray(db.covers)) db.covers = [];
  if (!Array.isArray(db.references)) db.references = [];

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
    remove(id) {
      db.covers = db.covers.filter((c) => c.id !== id);
    },
    references: () => db.references,
    findReference: (id) => db.references.find((r) => r.id === id),
    addReference(ref) {
      db.references.unshift(ref);
      return ref;
    },
    removeReference(id) {
      const i = db.references.findIndex((r) => r.id === id);
      if (i < 0) return null;
      const [ref] = db.references.splice(i, 1);
      try {
        unlinkSync(join(filesDir, ref.file));
      } catch {
        /* already gone */
      }
      return ref;
    },
    save,
    writeFile(name, data) {
      writeFileSync(join(filesDir, name), data);
      return name;
    },
    readFile: (name) => readFileSync(join(filesDir, name)),
  };
}
