import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { StateStore, readJson, writeJsonAtomic } from '../src/state/store.js';
const dirs: string[] = [];
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((d) => rm(d, { recursive: true, force: true })));
});
describe('atomic state store', () => {
  it('writes readable JSON and loads the current run', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'noctua-state-'));
    dirs.push(dir);
    const store = new StateStore(dir);
    const run = {
      runId: 'r1',
      status: 'running' as const,
      startedAt: 'now',
      deadline: 'later',
      cycle: 0,
      items: {},
      events: [],
    };
    await store.save(run);
    expect(await store.load()).toEqual(run);
    expect(await readFile(store.currentPath, 'utf8')).toContain('"runId": "r1"');
  });
  it('returns undefined for missing files and atomically replaces previous content', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'noctua-state-'));
    dirs.push(dir);
    expect(await readJson(join(dir, 'missing.json'))).toBeUndefined();
    await writeJsonAtomic(join(dir, 'item.json'), { step: 1 });
    await writeJsonAtomic(join(dir, 'item.json'), { step: 2 });
    expect(await readJson(join(dir, 'item.json'))).toEqual({ step: 2 });
  });
});
