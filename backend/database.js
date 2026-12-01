const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const dbPath = process.env.DB_PATH || path.join(__dirname, 'database.sqlite');

const db = new sqlite3.Database(dbPath, (err) => {
  if (err) {
    console.error('❌ Erro ao conectar SQLite:', err.message);
  } else {
    if (process.env.NODE_ENV !== 'test') {
      console.log('✅ SQLite conectado:', dbPath);
    }
  }
});

// Configurações de performance, concorrência e integridade
db.serialize(() => {
  db.run('PRAGMA journal_mode = WAL;');
  db.run('PRAGMA synchronous = NORMAL;');
  db.run('PRAGMA busy_timeout = 5000;');
  db.run('PRAGMA foreign_keys = ON;');
  db.run('PRAGMA temp_store = MEMORY;');
});

// Helpers baseados em Promise (mantendo compatibilidade total com callbacks)
db.getAsync = function (sql, params = []) {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => {
      if (err) reject(err);
      else resolve(row);
    });
  });
};

db.allAsync = function (sql, params = []) {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => {
      if (err) reject(err);
      else resolve(rows || []);
    });
  });
};

db.runAsync = function (sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function (err) {
      if (err) reject(err);
      else resolve({ lastID: this.lastID, changes: this.changes });
    });
  });
};

// Serialização simples de transações para evitar nested BEGIN no SQLite
let txQueue = Promise.resolve();
db.withTransaction = function (fn) {
  const runTx = async () => {
    await db.runAsync('BEGIN IMMEDIATE TRANSACTION');
    try {
      const result = await fn();
      await db.runAsync('COMMIT');
      return result;
    } catch (err) {
      try {
        await db.runAsync('ROLLBACK');
      } catch (_) {
        // Ignora erro de rollback se transação já fechou
      }
      throw err;
    }
  };
  const next = txQueue.then(runTx, runTx);
  txQueue = next.catch(() => {});
  return next;
};

// Executar migrations versionadas
const { runMigrations } = require('./migrations');
db.ready = runMigrations(db).catch((err) => {
  console.error('❌ Erro fatal nas migrations:', err);
  throw err;
});

db.dbPath = dbPath;

module.exports = db;
