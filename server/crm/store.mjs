import { DatabaseSync } from 'node:sqlite';
import { createHash, randomUUID, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { account, lead, apply, check, mapLead, normalize, str } from './domain.mjs';
export const hash = (s) => createHash('sha256').update(s).digest('hex');
export function open(file) {
  const db = new DatabaseSync(file);
  db.exec(`PRAGMA foreign_keys=ON; PRAGMA busy_timeout=4000; PRAGMA journal_mode=WAL;`);
  const version = db.prepare('PRAGMA user_version').get().user_version;
  check(version <= 1, 'Unsupported database version');
  if (!version)
    db.exec(`BEGIN;
 CREATE TABLE owner(id INTEGER PRIMARY KEY CHECK(id=1),salt TEXT,secret TEXT);
 CREATE TABLE sessions(token TEXT PRIMARY KEY,expiry INTEGER);
 CREATE TABLE accounts(id TEXT PRIMARY KEY,body TEXT NOT NULL);
 CREATE TABLE deals(id TEXT PRIMARY KEY,account TEXT REFERENCES accounts(id),body TEXT NOT NULL);
 CREATE TABLE numbers(number TEXT PRIMARY KEY,deal TEXT REFERENCES deals(id));
 CREATE TABLE events(seq INTEGER PRIMARY KEY,op TEXT UNIQUE,digest TEXT,deal TEXT REFERENCES deals(id),action TEXT,at TEXT,stage TEXT,source TEXT UNIQUE);
 PRAGMA user_version=1; COMMIT;`);
  const rows = (table) =>
    db
      .prepare('SELECT body FROM ' + table + ' ORDER BY rowid DESC')
      .all()
      .map((r) => JSON.parse(r.body));
  function state() {
    return {
      accounts: rows('accounts'),
      deals: rows('deals'),
      events: db.prepare('SELECT deal,action,at,stage FROM events ORDER BY seq DESC').all(),
    };
  }
  function mutate(a, trustedSource = null) {
    check(a && typeof a.type === 'string' && typeof a.key === 'string' && /^[a-f0-9-]{36}$/.test(a.key));
    const digest = hash(JSON.stringify(a));
    db.exec('BEGIN IMMEDIATE');
    try {
      const prev = db.prepare('SELECT digest,deal FROM events WHERE op=?').get(a.key);
      if (prev) {
        check(prev.digest === digest, 'Request key reused.', 409);
        db.exec('COMMIT');
        return prev.deal;
      }
      let d,
        source = trustedSource;
      if (['lead', 'import'].includes(a.type)) {
        const input = mapLead(a);
        if (a.type === 'import' && a.context) input.context = str(a.context);
        if (a.type === 'import') {
          source = JSON.stringify([str(a.source, true), str(a.external, true)]);
          const found = db.prepare('SELECT deal FROM events WHERE source=?').get(source);
          if (found) {
            db.exec('COMMIT');
            return found.deal;
          }
        }
        let client;
        if (a.account) {
          const row = db.prepare('SELECT body FROM accounts WHERE id=?').get(a.account);
          check(row);
          client = JSON.parse(row.body);
        } else {
          client = account(input);
          const key = client.contacts[0].normalized;
          check(
            !key || a.distinct || !rows('accounts').some((c) => c.contacts.some((t) => t.normalized === key)),
            'Possible duplicate. Link the existing account or confirm a distinct account.',
            409,
          );
          db.prepare('INSERT INTO accounts VALUES(?,?)').run(client.id, JSON.stringify(client));
        }
        d = lead(input, client);
        db.prepare('INSERT INTO deals VALUES(?,?,?)').run(d.id, d.account, JSON.stringify(d));
      } else {
        const row = db.prepare('SELECT body FROM deals WHERE id=?').get(str(a.deal, true));
        check(row);
        d = JSON.parse(row.body);
        check(
          a.version === d.version,
          'Newer changes exist. Keep your draft and refresh before retrying.',
          409,
        );
        if (a.type === 'payment') {
          const ref = str(a.reference, true).toUpperCase();
          if (/^[A-Z0-9]{8,20}$/.test(ref)) {
            check(
              !rows('deals').some((existing) =>
                existing.invoices.some((i) => i.payments.some((p) => p.reference.toUpperCase() === ref)),
              ),
              'Check existing receipt.',
              409,
            );
          }
        }
        if (a.type === 'contact') {
          const c = JSON.parse(db.prepare('SELECT body FROM accounts WHERE id=?').get(d.account).body);
          c.contacts.push(account({ ...a, client: c.name }).contacts[0]);
          db.prepare('UPDATE accounts SET body=? WHERE id=?').run(JSON.stringify(c), c.id);
        } else apply(d, a);
        if (a.type === 'invoice') {
          const n = d.invoices.at(-1).number.toUpperCase();
          check(
            db.prepare('INSERT OR IGNORE INTO numbers VALUES(?,?)').run(n, d.id).changes,
            'Invoice number already used.',
          );
        }
        d.version++;
        db.prepare('UPDATE deals SET body=? WHERE id=?').run(JSON.stringify(d), d.id);
      }
      db.prepare('INSERT INTO events(op,digest,deal,action,at,stage,source) VALUES(?,?,?,?,?,?,?)').run(
        a.key,
        digest,
        d.id,
        a.type,
        new Date().toISOString(),
        d.stage,
        source,
      );
      db.exec('COMMIT');
      return d.id;
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
  }
  return {
    db,
    state,
    mutate,
    hasOwner: () => !!db.prepare('SELECT id FROM owner').get(),
    reset() {
      const salt = randomBytes(16).toString('hex'),
        pass = randomBytes(18).toString('base64url');
      db.exec('BEGIN');
      db.prepare('INSERT OR REPLACE INTO owner VALUES(1,?,?)').run(
        salt,
        scryptSync(pass, salt, 64).toString('hex'),
      );
      db.exec('DELETE FROM sessions; COMMIT');
      return pass;
    },
    login(pass) {
      const owner = db.prepare('SELECT * FROM owner').get();
      check(
        owner &&
          timingSafeEqual(
            scryptSync(str(pass, false, 128), owner.salt, 64),
            Buffer.from(owner.secret, 'hex'),
          ),
        'Sign-in failed.',
        401,
      );
      const token = randomBytes(32).toString('hex');
      db.prepare('DELETE FROM sessions WHERE expiry<=?').run(Date.now());
      db.prepare('INSERT INTO sessions VALUES(?,?)').run(hash(token), Date.now() + 8 * 3600000);
      return token;
    },
    valid: (token) =>
      !!db.prepare('SELECT token FROM sessions WHERE token=? AND expiry>?').get(hash(token), Date.now()),
    logout: (token) => db.prepare('DELETE FROM sessions WHERE token=?').run(hash(token)),
  };
}
