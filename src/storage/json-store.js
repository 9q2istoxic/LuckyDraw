import fs from 'node:fs/promises';
import path from 'node:path';

export class JsonStore {
  constructor(file) {
    this.file = file;
    this.queue = Promise.resolve();
  }

  async init(defaultValue) {
    await fs.mkdir(path.dirname(this.file), { recursive: true });
    try {
      await fs.access(this.file);
    } catch {
      await this.#write(defaultValue);
    }
  }

  async read() {
    const raw = await fs.readFile(this.file, 'utf8');
    return JSON.parse(raw);
  }

  async update(mutator) {
    this.queue = this.queue.then(async () => {
      const current = await this.read();
      const next = await mutator(current);
      await this.#write(next);
      return next;
    });
    return this.queue;
  }

  async #write(value) {
    const temp = `${this.file}.tmp`;
    await fs.writeFile(temp, JSON.stringify(value, null, 2));
    await fs.rename(temp, this.file);
  }
}
