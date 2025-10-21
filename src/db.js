const path = require('path');
const fs = require('fs');
const sqlite3 = require('sqlite3').verbose();
const bcrypt = require('bcryptjs');

const DATA_DIR = path.join(__dirname, '..', 'data');
const DB_PATH = path.join(DATA_DIR, 'app.sqlite');

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function runAsync(db, sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function (err) {
      if (err) return reject(err);
      resolve(this);
    });
  });
}

function getAsync(db, sql, params = []) {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => {
      if (err) return reject(err);
      resolve(row);
    });
  });
}

function allAsync(db, sql, params = []) {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => {
      if (err) return reject(err);
      resolve(rows);
    });
  });
}

async function initDb() {
  ensureDataDir();

  const db = new sqlite3.Database(DB_PATH);

  // Enable foreign keys and WAL for better concurrency
  await runAsync(db, 'PRAGMA foreign_keys = ON;');
  await runAsync(db, 'PRAGMA journal_mode = WAL;');

  // Schema
  await runAsync(
    db,
    `CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'admin',
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    );`
  );

  await runAsync(
    db,
    `CREATE TABLE IF NOT EXISTS donors (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      blood_group TEXT NOT NULL,
      dob TEXT,
      gender TEXT,
      phone TEXT,
      email TEXT,
      address TEXT,
      last_donated_at TEXT,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    );`
  );

  await runAsync(
    db,
    `CREATE TABLE IF NOT EXISTS donations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      donor_id INTEGER NOT NULL,
      blood_group TEXT NOT NULL,
      volume_ml INTEGER NOT NULL,
      donation_date TEXT NOT NULL,
      bag_id TEXT NOT NULL UNIQUE,
      tested INTEGER NOT NULL DEFAULT 1,
      expires_at TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'stored',
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (donor_id) REFERENCES donors(id) ON DELETE CASCADE
    );`
  );

  await runAsync(
    db,
    `CREATE TABLE IF NOT EXISTS requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      patient_name TEXT NOT NULL,
      blood_group_needed TEXT NOT NULL,
      units_ml INTEGER NOT NULL,
      requested_date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      fulfilled_at TEXT
    );`
  );

  await runAsync(
    db,
    `CREATE TABLE IF NOT EXISTS allocations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      request_id INTEGER NOT NULL,
      donation_id INTEGER NOT NULL,
      allocated_ml INTEGER NOT NULL,
      allocated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (request_id) REFERENCES requests(id) ON DELETE CASCADE,
      FOREIGN KEY (donation_id) REFERENCES donations(id) ON DELETE CASCADE
    );`
  );

  // Seed default admin user
  const existingAdmin = await getAsync(db, 'SELECT id FROM users WHERE username = ?', ['admin']);
  if (!existingAdmin) {
    const hash = await bcrypt.hash('admin123', 10);
    await runAsync(db, 'INSERT INTO users (username, password_hash, role) VALUES (?, ?, ?)', [
      'admin',
      hash,
      'admin',
    ]);
    // Also seed a few donors for convenience
    await runAsync(db, 'INSERT INTO donors (name, blood_group, phone, email, address) VALUES (?, ?, ?, ?, ?)', [
      'John Doe',
      'O+',
      '5550001',
      'john@example.com',
      '123 Main St',
    ]);
    await runAsync(db, 'INSERT INTO donors (name, blood_group, phone, email, address) VALUES (?, ?, ?, ?, ?)', [
      'Jane Smith',
      'A-',
      '5550002',
      'jane@example.com',
      '456 Oak Ave',
    ]);
  }

  // Helper API
  db.helpers = { runAsync, getAsync, allAsync };

  return db;
}

module.exports = { initDb, DB_PATH };
