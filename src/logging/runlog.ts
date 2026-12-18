import { appendFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { timestampIST } from './time.js';
export class RunLogger {
  constructor(
    readonly runDir: string,
    private secrets: string[] = [],
  ) {}
  async log(agent: string, message: string, data: Record<string, unknown> = {}): Promise<void> {
    await mkdir(this.runDir, { recursive: true });
    const at = timestampIST();
    const clean = (value: unknown): unknown => {
      if (typeof value === 'string')
        return this.secrets.reduce(
          (text, secret) => (secret ? text.replaceAll(secret, '[REDACTED]') : text),
          value,
        );
      if (Array.isArray(value)) return value.map(clean);
      if (value && typeof value === 'object')
        return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, clean(v)]));
      return value;
    };
    const safeData = clean(data) as Record<string, unknown>;
    const suffix = Object.entries(safeData)
      .map(([k, v]) => `${k}=${String(v).replace(/\s+/g, '_')}`)
      .join(' ');
    await Promise.all([
      appendFile(
        join(this.runDir, 'run.log'),
        `${at} [${agent}] ${message}${suffix ? ` ${suffix}` : ''}\n`,
      ),
      appendFile(
        join(this.runDir, 'events.jsonl'),
        `${JSON.stringify({ at, agent, message, ...safeData })}\n`,
      ),
    ]);
  }
}
