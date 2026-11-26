import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

export function getStats(items) {
  const stats = { total: items.length, baru: 0, dibaca: 0, selesai: 0 };
  for (const item of items) {
    if (Object.hasOwn(stats, item.status)) stats[item.status] += 1;
  }
  return stats;
}

export function createStore({ dataDir }) {
  const filePath = path.join(dataDir, 'aspirations.json');
  let queue = Promise.resolve();

  async function readData() {
    try {
      const raw = await fs.readFile(filePath, 'utf8');
      const data = JSON.parse(raw);
      if (!data || !Array.isArray(data.items)) {
        throw new Error('Format data aspirasi tidak valid.');
      }
      return data;
    } catch (error) {
      if (error.code === 'ENOENT') return { items: [] };
      throw error;
    }
  }

  async function writeData(data) {
    await fs.mkdir(dataDir, { recursive: true });
    const tempPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
    await fs.writeFile(tempPath, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
    await fs.rename(tempPath, filePath);
  }

  function queueTask(task) {
    const next = queue.then(task, task);
    queue = next.catch(() => {});
    return next;
  }

  function createItem(value) {
    const now = new Date().toISOString();
    return {
      id: crypto.randomUUID(),
      message: value.message,
      name: value.name,
      className: value.className,
      anonymous: value.anonymous,
      status: 'baru',
      createdAt: now,
      updatedAt: now,
    };
  }

  async function list() {
    const data = await readData();
    return data.items
      .slice()
      .sort((left, right) => String(right.createdAt).localeCompare(String(left.createdAt)));
  }

  async function add(item) {
    return queueTask(async () => {
      const data = await readData();
      data.items.push(item);
      await writeData(data);
      return item;
    });
  }

  async function update(id, patch) {
    return queueTask(async () => {
      const data = await readData();
      const item = data.items.find((entry) => entry.id === id);
      if (!item) return null;
      Object.assign(item, patch);
      await writeData(data);
      return item;
    });
  }

  async function remove(id) {
    return queueTask(async () => {
      const data = await readData();
      const index = data.items.findIndex((entry) => entry.id === id);
      if (index === -1) return null;
      const [removed] = data.items.splice(index, 1);
      await writeData(data);
      return removed;
    });
  }

  return { filePath, createItem, list, add, update, remove };
}
