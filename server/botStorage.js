import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDbConfigured, query } from './db.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const dataDir = path.join(__dirname, 'data');
const jsonFile = path.join(dataDir, 'debts.json');

let useDatabase = false;

function ensureJsonStore() {
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }
  if (!fs.existsSync(jsonFile)) {
    fs.writeFileSync(jsonFile, JSON.stringify([], null, 2), 'utf-8');
  }
}

function readJsonDebts() {
  ensureJsonStore();
  try {
    const raw = fs.readFileSync(jsonFile, 'utf-8');
    const parsed = JSON.parse(raw || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeJsonDebts(debts) {
  ensureJsonStore();
  fs.writeFileSync(jsonFile, JSON.stringify(debts, null, 2), 'utf-8');
}

function mapRow(row) {
  return {
    id: Number(row.id),
    ownerId: String(row.owner_id),
    debtorName: row.debtor_name,
    amount: Number(row.amount) || 0,
    note: row.note || '',
    createdAt: row.created_at,
  };
}

/**
 * Initialize debt storage (PostgreSQL with local JSON fallback).
 */
export async function initStorage() {
  if (isDbConfigured()) {
    try {
      await query(`
        CREATE TABLE IF NOT EXISTS bot_debts (
          id SERIAL PRIMARY KEY,
          owner_id BIGINT NOT NULL,
          debtor_name TEXT NOT NULL,
          amount BIGINT NOT NULL,
          note TEXT DEFAULT '',
          created_at TIMESTAMPTZ DEFAULT NOW()
        );
      `);
      await query(`
        CREATE INDEX IF NOT EXISTS idx_bot_debts_owner_created
        ON bot_debts (owner_id, created_at DESC);
      `);
      useDatabase = true;
      console.log('Bot xotirasi: PostgreSQL (bot_debts) tayyor.');
      return;
    } catch (err) {
      console.warn('PostgreSQL ulanmadi, lokal JSON ishlatiladi:', err.message);
    }
  }

  ensureJsonStore();
  useDatabase = false;
  console.log('Bot xotirasi: Lokal JSON (server/data/debts.json) tayyor.');
}

/**
 * List all debts belonging to a specific Telegram user.
 */
export async function listDebts(ownerId) {
  const ownerKey = String(ownerId);
  if (useDatabase) {
    const { rows } = await query(
      `SELECT id, owner_id, debtor_name, amount, note, created_at
       FROM bot_debts
       WHERE owner_id = $1
       ORDER BY created_at DESC, id DESC`,
      [ownerKey]
    );
    return rows.map(mapRow);
  }

  return readJsonDebts()
    .filter((item) => String(item.ownerId) === ownerKey)
    .sort((a, b) => Number(b.id) - Number(a.id));
}

/**
 * Add a new debt entry for a specific Telegram user.
 */
export async function addDebt(ownerId, { debtorName, amount, note = '' }) {
  const ownerKey = String(ownerId);
  const cleanName = String(debtorName || '').trim();
  const numericAmount = Math.round(Number(amount));
  const cleanNote = String(note || '').trim();

  if (useDatabase) {
    const { rows } = await query(
      `INSERT INTO bot_debts (owner_id, debtor_name, amount, note)
       VALUES ($1, $2, $3, $4)
       RETURNING id, owner_id, debtor_name, amount, note, created_at`,
      [ownerKey, cleanName, numericAmount, cleanNote]
    );
    return mapRow(rows[0]);
  }

  const all = readJsonDebts();
  const nextId = all.reduce((max, item) => Math.max(max, Number(item.id) || 0), 0) + 1;
  const entry = {
    id: nextId,
    ownerId: ownerKey,
    debtorName: cleanName,
    amount: numericAmount,
    note: cleanNote,
    createdAt: new Date().toISOString(),
  };
  all.push(entry);
  writeJsonDebts(all);
  return entry;
}

/**
 * Delete one debt entry belonging to the given owner.
 */
export async function deleteDebt(ownerId, debtId) {
  const ownerKey = String(ownerId);
  const idNum = Number(debtId);

  if (useDatabase) {
    const { rows } = await query(
      `DELETE FROM bot_debts
       WHERE id = $1 AND owner_id = $2
       RETURNING id, owner_id, debtor_name, amount, note, created_at`,
      [idNum, ownerKey]
    );
    return rows[0] ? mapRow(rows[0]) : null;
  }

  const all = readJsonDebts();
  const idx = all.findIndex(
    (item) => Number(item.id) === idNum && String(item.ownerId) === ownerKey
  );
  if (idx === -1) return null;
  const [removed] = all.splice(idx, 1);
  writeJsonDebts(all);
  return removed;
}

/**
 * Delete all debt entries belonging to the given owner.
 */
export async function clearDebts(ownerId) {
  const ownerKey = String(ownerId);

  if (useDatabase) {
    const { rowCount } = await query(
      `DELETE FROM bot_debts WHERE owner_id = $1`,
      [ownerKey]
    );
    return rowCount || 0;
  }

  const all = readJsonDebts();
  const remaining = all.filter((item) => String(item.ownerId) !== ownerKey);
  const removedCount = all.length - remaining.length;
  writeJsonDebts(remaining);
  return removedCount;
}

/**
 * Compute aggregate statistics for a user's debts.
 */
export async function getDebtStats(ownerId) {
  const debts = await listDebts(ownerId);
  const totalAmount = debts.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
  const uniqueDebtors = new Set(
    debts.map((item) => item.debtorName.trim().toLowerCase()).filter(Boolean)
  ).size;

  return {
    count: debts.length,
    uniqueDebtors,
    totalAmount,
  };
}
