import 'dotenv/config';
import { loadConfig } from '../src/config.js';

try {
  loadConfig();
  console.log('Configuration is valid.');
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
