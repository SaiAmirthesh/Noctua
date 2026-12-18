import { spawn } from 'node:child_process';
import type { Config } from '../config.js';
import type { WorkItem } from '../types.js';
import { fixPrompt } from '../agents/prompts.js';
export interface TirionOutput {
  stdout: string;
  stderr: string;
}
export function runTirion(
  config: Config,
  cwd: string,
  item: WorkItem,
  feedback?: string,
): Promise<TirionOutput> {
  return new Promise((resolve, reject) => {
    const child = spawn(config.TIRION_BIN, ['--prompt', fixPrompt(item, feedback)], {
      cwd,
      shell: false,
      windowsHide: true,
    });
    let stdout = '';
    let stderr = '';
    let settled = false;
    const timer = setTimeout(() => {
      child.kill('SIGTERM');
    }, config.TIRION_TIMEOUT_MINUTES * 60_000);
    child.stdout?.on('data', (b: Buffer) => {
      stdout += b.toString();
    });
    child.stderr?.on('data', (b: Buffer) => {
      stderr += b.toString();
    });
    child.on('error', (error) => {
      settled = true;
      clearTimeout(timer);
      reject(error);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (settled) return;
      if (code !== 0) reject(new Error(`Tirion exited ${code}: ${stderr}`));
      else resolve({ stdout, stderr });
    });
  });
}
