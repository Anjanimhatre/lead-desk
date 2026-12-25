import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDb, migrate } from '../server/db.js';
import { startTestServer, addUser } from './helpers.js';

process.env.TZ = 'UTC'; // AWS Lambda's default, whatever the region

function addLead(db, { team = 'sales', createdAt = new Date().toISOString() } = {}) {
  return Number(
    db
      .prepare("INSERT INTO leads (name, email, message, team, created_at) VALUES ('L', 'l@mail.example', 'Hi', ?, ?)")
      .run(team, createdAt).lastInsertRowid,
  );
}

test('1: digest includes a lead received just after midnight IST', async (t) => {
  const s = await startTestServer({ clock: () => new Date('2026-03-11T03:30:00Z') });
  t.after(s.close);
  addLead(s.db, { createdAt: '2026-03-09T19:00:00.000Z' }); // 10 Mar, 00:30 IST
  const res = await s.request('/api/internal/digest', { method: 'POST' });
  assert.equal(res.body.count, 1);
});

test('2: leads today is read from shared data, using the IST day', async (t) => {
  const s = await startTestServer({ clock: () => new Date('2026-03-10T06:00:00Z') });
  t.after(s.close);
  addLead(s.db, { createdAt: '2026-03-09T18:29:59.000Z' }); // yesterday IST
  addLead(s.db, { createdAt: '2026-03-09T18:30:00.000Z' }); // today IST
  // Written without going through this API copy.
  assert.equal((await s.request('/api/stats')).body.leadsToday, 1);
});

test('3: listing leads does not run extra queries per lead', async (t) => {
  const s = await startTestServer();
  t.after(s.close);
  addUser(s.db, { id: 1, role: 'admin', team: 'sales' });
  for (let i = 0; i < 20; i++) addLead(s.db);

  let queries = 0;
  const prepare = s.db.prepare.bind(s.db);
  s.db.prepare = (sql) => {
    const stmt = prepare(sql);
    for (const method of ['all', 'get']) {
      const run = stmt[method].bind(stmt);
      stmt[method] = (...args) => (queries++, run(...args));
    }
    return stmt;
  };

  const res = await s.request('/api/leads', { userId: 1 });
  assert.equal(res.body.length, 20);
  assert.equal(queries, 2); // signed-in user + lead list
});

test('4: a manager only reaches leads of their own team', async (t) => {
  const s = await startTestServer();
  t.after(s.close);
  addUser(s.db, { id: 2, role: 'manager', team: 'sales' });
  const own = addLead(s.db, { team: 'sales' });
  const other = addLead(s.db, { team: 'accounts' });

  const list = await s.request('/api/leads', { userId: 2 });
  assert.deepEqual(list.body.map((l) => l.id), [own]);
  assert.equal((await s.request(`/api/leads/${other}`, { userId: 2 })).status, 404);
  const note = await s.request(`/api/leads/${other}/notes`, { method: 'POST', userId: 2, body: { text: 'x' } });
  assert.equal(note.status, 404);
});

test('5: notes written before the content column keep their text', () => {
  const all = new URL('../server/migrations/', import.meta.url);
  const old = mkdtempSync(join(tmpdir(), 'migrations-'));
  for (const f of ['001_init.sql', '002_notes.sql']) copyFileSync(new URL(f, all), join(old, f));

  const db = openDb();
  migrate(db, old);
  db.exec(`INSERT INTO users VALUES (1, 'A', 'a@test.example', 'admin', 'sales')`);
  addLead(db);
  db.exec(`INSERT INTO notes (lead_id, author_id, body) VALUES (1, 1, 'called them')`);
  migrate(db);

  assert.equal(db.prepare('SELECT content FROM notes').get().content, 'called them');
});

test('6: a double tap creates one lead and one email', async (t) => {
  const s = await startTestServer();
  t.after(s.close);
  const body = { name: 'A', email: 'a@mail.example', message: 'Hi', submission_id: 'abc' };
  const send = () => s.request('/api/leads', { method: 'POST', body });

  const [first, second] = await Promise.all([send(), send()]);

  assert.equal(first.body.id, second.body.id);
  assert.equal(s.db.prepare('SELECT COUNT(*) AS n FROM leads').get().n, 1);
  assert.equal(s.db.prepare('SELECT COUNT(*) AS n FROM outbox').get().n, 1);
});