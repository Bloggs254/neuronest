// Disposable fictional records. Keep the real owner's database and credentials separate.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
const root = mkdtempSync(join(tmpdir(), 'neuronest-'));
process.env.NN_DISPOSABLE = '1';
process.env.NN_CRM_HOME = join(root, 'studio-sample');
process.env.CRM_PORT ||= '4192';
process.on('exit', () => rmSync(root, { recursive: true, force: true }));
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => process.exit());
for (const cmd of ['setup', 'seed'])
  execFileSync(process.execPath, ['server/crm/main.mjs', cmd], { stdio: 'inherit' });
console.log('Temporary sample workspace. Closing the server removes its records.');
await import('./main.mjs');
