import { DatabaseSync } from "node:sqlite";
import fs from "fs";
import path from "path";

const DATA_DIR = path.join(process.cwd(), "data");
fs.mkdirSync(DATA_DIR, { recursive: true });

let db: DatabaseSync | null = null;

export function getDb(): DatabaseSync {
  if (!db) {
    db = new DatabaseSync(path.join(DATA_DIR, "midie.db"));
    db.exec("PRAGMA journal_mode = WAL;");
    migrate(db);
  }
  return db;
}

function migrate(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      kind TEXT NOT NULL DEFAULT 'chat',
      title TEXT NOT NULL DEFAULT '新对话',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id TEXT NOT NULL,
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      meta TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_messages_session ON messages(session_id, id);
    CREATE TABLE IF NOT EXISTS memory_entries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      layer TEXT NOT NULL,
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      topic TEXT,
      source TEXT NOT NULL DEFAULT 'seed',
      status TEXT NOT NULL DEFAULT 'active',
      dream_id TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS dream_reports (
      id TEXT PRIMARY KEY,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      summary TEXT NOT NULL,
      insights TEXT NOT NULL DEFAULT '[]',
      changes TEXT NOT NULL DEFAULT '[]',
      gaps TEXT NOT NULL DEFAULT '[]',
      applied INTEGER NOT NULL DEFAULT 0,
      mode TEXT NOT NULL DEFAULT 'llm'
    );
    CREATE TABLE IF NOT EXISTS skills (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      trigger TEXT NOT NULL DEFAULT '',
      content TEXT NOT NULL,
      score REAL NOT NULL DEFAULT 0,
      times_used INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS plans (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      city TEXT NOT NULL,
      days INTEGER NOT NULL,
      constraints TEXT NOT NULL DEFAULT '{}',
      content TEXT NOT NULL,
      rating REAL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS feedback (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      plan_id TEXT NOT NULL,
      item TEXT NOT NULL,
      action TEXT NOT NULL,
      note TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS signals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      kind TEXT NOT NULL,
      item TEXT NOT NULL,
      city TEXT,
      type TEXT,
      meta TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_signals_item ON signals(item);
    CREATE TABLE IF NOT EXISTS museums (
      slug TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      city TEXT NOT NULL,
      intro TEXT NOT NULL,
      tags TEXT NOT NULL DEFAULT '[]',
      tips TEXT NOT NULL DEFAULT '[]',
      data TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS taste (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS atlas_nodes (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL,
      name TEXT NOT NULL,
      city TEXT,
      descr TEXT,
      lng REAL,
      lat REAL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS atlas_edges (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      from_id TEXT NOT NULL,
      to_id TEXT NOT NULL,
      rel TEXT NOT NULL,
      label TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_atlas_edges_pair ON atlas_edges(from_id, to_id);
    CREATE TABLE IF NOT EXISTS atlas_workflow (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      input TEXT NOT NULL,
      steps TEXT NOT NULL,
      engine TEXT NOT NULL DEFAULT 'heuristic',
      added INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
}

export function uid(): string {
  return Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
}

export interface Settings {
  provider: "demo" | "openai" | "anthropic";
  baseUrl: string;
  apiKey: string;
  model: string;
  autoDream: boolean;
  dreamHour: number;
}

const DEFAULT_SETTINGS: Settings = {
  provider: "demo",
  baseUrl: "https://api.deepseek.com/v1",
  apiKey: "",
  model: "deepseek-chat",
  autoDream: true,
  dreamHour: 3,
};

export function getSettings(): Settings {
  const rows = getDb().prepare("SELECT key, value FROM settings").all() as { key: string; value: string }[];
  const s = { ...DEFAULT_SETTINGS };
  for (const r of rows) {
    if (r.key in s) {
      (s as Record<string, unknown>)[r.key] = JSON.parse(r.value);
    }
  }
  return s;
}

export function saveSettings(patch: Partial<Settings>): Settings {
  const db = getDb();
  for (const [k, v] of Object.entries(patch)) {
    if (v !== undefined) {
      db.prepare(
        "INSERT INTO settings(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
      ).run(k, JSON.stringify(v));
    }
  }
  return getSettings();
}
