import { EventEmitter } from 'node:events';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { runTirion } from '../src/integrations/tirion.js';
import { testConfig } from './helpers.js';

const spawnMock = vi.hoisted(() => vi.fn());
vi.mock('node:child_process', () => ({ spawn: spawnMock }));
beforeEach(() => spawnMock.mockReset());
describe('Tirion process wrapper', () => {
  it('captures stdout and stderr from a successful --prompt call', async () => {
    const child = new EventEmitter() as EventEmitter & {
      stdout: EventEmitter;
      stderr: EventEmitter;
      kill: ReturnType<typeof vi.fn>;
    };
    child.stdout = new EventEmitter();
    child.stderr = new EventEmitter();
    child.kill = vi.fn();
    spawnMock.mockImplementation(() => {
      setImmediate(() => {
        child.stdout.emit('data', Buffer.from('fixed'));
        child.stderr.emit('data', Buffer.from('note'));
        child.emit('close', 0);
      });
      return child;
    });
    const item = {
      sonarIssueKey: 'A1',
      rule: 'java:S1',
      type: 'BUG' as const,
      severity: 'MAJOR' as const,
      component: 'p:A.java',
      message: 'null',
      priorityScore: 1,
    };
    await expect(runTirion(testConfig(), 'worktree', item)).resolves.toEqual({
      stdout: 'fixed',
      stderr: 'note',
    });
    expect(spawnMock).toHaveBeenCalledWith(
      'tirion',
      ['--prompt', expect.stringContaining('A1')],
      expect.objectContaining({ cwd: 'worktree' }),
    );
  });
  it('rejects a non-zero Tirion exit', async () => {
    const child = new EventEmitter() as EventEmitter & {
      stdout: EventEmitter;
      stderr: EventEmitter;
      kill: ReturnType<typeof vi.fn>;
    };
    child.stdout = new EventEmitter();
    child.stderr = new EventEmitter();
    child.kill = vi.fn();
    spawnMock.mockImplementation(() => {
      setImmediate(() => {
        child.stderr.emit('data', Buffer.from('failed'));
        child.emit('close', 3);
      });
      return child;
    });
    const item = {
      sonarIssueKey: 'A1',
      rule: 'java:S1',
      type: 'BUG' as const,
      severity: 'MAJOR' as const,
      component: 'p:A.java',
      message: 'null',
      priorityScore: 1,
    };
    await expect(runTirion(testConfig(), 'worktree', item)).rejects.toThrow('Tirion exited 3');
  });
});
