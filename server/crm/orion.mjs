// Read only. Run on the CRM host to give Orion a consented aggregate snapshot.
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { summary } from './operations.mjs';
const db = new DatabaseSync(
  join(process.env.NN_CRM_HOME || join(homedir(), '.neuronest-crm'), 'crm.sqlite'),
  { readOnly: true },
);
const deals = db
  .prepare('SELECT body FROM deals')
  .all()
  .map((r) => JSON.parse(r.body));
db.close();
console.log(JSON.stringify(summary({ deals }), null, 2));
