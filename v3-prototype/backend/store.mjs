import { DatabaseSync } from 'node:sqlite';

export function createStore({ path = ':memory:', retention } = {}) {
  const persistent = path !== ':memory:';
  if (persistent && (!Number.isSafeInteger(retention?.executionMs) || retention.executionMs < 1 ||
      !Number.isSafeInteger(retention?.auditMs) || retention.auditMs < 1)) {
    throw new Error('Approved retention is required for persistent data.');
  }
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA secure_delete = ON;
    CREATE TABLE IF NOT EXISTS executions (
      run_id TEXT PRIMARY KEY, updated_at INTEGER NOT NULL, state TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS audit (
      seq INTEGER PRIMARY KEY, run_id TEXT NOT NULL, candidate_id TEXT,
      created_at INTEGER NOT NULL, event TEXT NOT NULL, details TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS audit_run ON audit(run_id, seq);
  `);
  const writeState = db.prepare(`INSERT INTO executions VALUES (?, ?, ?)
    ON CONFLICT(run_id) DO UPDATE SET updated_at = excluded.updated_at, state = excluded.state`);
  const writeEvent = db.prepare('INSERT INTO audit(run_id,candidate_id,created_at,event,details) VALUES (?,?,?,?,?)');
  const fetchState = db.prepare('SELECT state FROM executions WHERE run_id = ?');
  const fetchAudit = db.prepare('SELECT candidate_id, created_at, event, details FROM audit WHERE run_id = ? ORDER BY seq');
  const evictState = db.prepare('DELETE FROM executions WHERE updated_at < ?');
  const evictAudit = db.prepare('DELETE FROM audit WHERE created_at < ?');
  function purge() {
    if (!persistent) return;
    const now = Date.now();
    evictState.run(now - retention.executionMs);
    evictAudit.run(now - retention.auditMs);
  }
  purge();
  const timer = persistent ? setInterval(purge, 60_000).unref() : null;
  return {
    save(state, events = []) {
      db.exec('BEGIN');
      try {
        const now = Date.now();
        writeState.run(state.id, now, JSON.stringify(state));
        for (const { event, candidateId, details } of events) {
          writeEvent.run(state.id, candidateId ?? null, now, event, JSON.stringify(details ?? {}));
        }
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
    read(id) {
      purge();
      const row = fetchState.get(id);
      return row ? JSON.parse(row.state) : null;
    },
    trail(id) {
      purge();
      return fetchAudit.all(id).map(row => ({ ...row, details: JSON.parse(row.details) }));
    },
    close() {
      if (timer) clearInterval(timer);
      db.close();
    },
  };
}
