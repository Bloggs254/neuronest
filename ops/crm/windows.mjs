import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

if (Number(process.versions.node.split('.')[0]) !== 24) throw Error('Install Node.js 24 LTS first.');
process.chdir(fileURLToPath(new URL('../../', import.meta.url)));
const mode = process.argv[2] || 'start';
const home = join(process.env.LOCALAPPDATA, 'NeuroNest', 'CRM');
process.env.NN_CRM_HOME = home;
process.env.CRM_PORT = '4191';
delete process.env.NN_CRM_ORIGIN;
delete process.env.NN_DISPOSABLE;
if (mode === 'hosted') process.env.NN_CRM_ORIGIN = 'https://crm.neuronest.co.ke';
if (!['start', 'serve', 'hosted', 'backup', 'report'].includes(mode)) throw Error('Unknown command.');
if (!existsSync(join(home, 'crm.sqlite'))) {
  if (mode !== 'start') throw Error('Run Start NeuroNest.cmd first.');
  const setup = spawnSync(process.execPath, ['server/crm/main.mjs', 'setup'], { stdio: 'inherit' });
  if (setup.status !== 0) throw Error('Owner setup failed.');
  console.log('Keep this password private. Open the local address below in your browser.');
}
if (mode === 'report') {
  await import('../../server/crm/orion.mjs');
} else {
  process.argv[2] = mode === 'backup' ? 'backup' : 'serve';
  await import('../../server/crm/main.mjs');
}
