import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DB_PATH = process.env.DB_PATH || path.join(__dirname, '../../data/telecom.db');

// Ensure data directory exists
const dataDir = path.dirname(DB_PATH);
if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
}

let dbInstance = null;

export function getDatabase() {
    if (!dbInstance) {
        dbInstance = new DatabaseSync(DB_PATH);
        // Enable foreign keys
        dbInstance.exec('PRAGMA foreign_keys = ON;');
        dbInstance.exec('PRAGMA journal_mode = WAL;');
    }
    return dbInstance;
}

export function initDatabase() {
    const db = getDatabase();
    const schemaPath = path.join(__dirname, 'schema.sql');
    const schemaSql = fs.readFileSync(schemaPath, 'utf8');
    db.exec(schemaSql);
    return db;
}

export function queryAll(sql, params = []) {
    const db = getDatabase();
    const stmt = db.prepare(sql);
    return stmt.all(...params);
}

export function queryOne(sql, params = []) {
    const db = getDatabase();
    const stmt = db.prepare(sql);
    const results = stmt.all(...params);
    return results.length > 0 ? results[0] : null;
}

export function execute(sql, params = []) {
    const db = getDatabase();
    const stmt = db.prepare(sql);
    return stmt.run(...params);
}

export function transaction(fn) {
    const db = getDatabase();
    db.exec('BEGIN IMMEDIATE TRANSACTION;');
    try {
        const result = fn(db);
        db.exec('COMMIT;');
        return result;
    } catch (error) {
        db.exec('ROLLBACK;');
        throw error;
    }
}
