import { DatabaseSync } from 'node:sqlite';

export const db = new DatabaseSync('bot.db');

db.exec(`
    CREATE TABLE IF NOT EXISTS linked_accounts (
        discord_id TEXT PRIMARY KEY,
        steam_id TEXT UNIQUE NOT NULL,
        linked_at INTEGER NOT NULL,
        is_restricted INTEGER DEFAULT 0,
        restriction_expires INTEGER
    );

    CREATE TABLE IF NOT EXISTS giveaways (
        message_id TEXT PRIMARY KEY,
        channel_id TEXT NOT NULL,
        guild_id TEXT NOT NULL,
        host TEXT NOT NULL,
        prize TEXT NOT NULL,
        steam_id TEXT,
        prize_image TEXT,
        requires_steam INTEGER DEFAULT 1,
        key TEXT,
        winner_count INTEGER NOT NULL,
        end_time INTEGER NOT NULL,
        ended INTEGER DEFAULT 0,
        winners TEXT
    );

    CREATE TABLE IF NOT EXISTS entries (
        message_id TEXT NOT NULL,
        discord_id TEXT NOT NULL,
        PRIMARY KEY (message_id, discord_id)
    );
`);

function ensureColumn(table: string, column: string, definition: string) {
    const columns = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
    const exists = columns.some((col) => col.name === column);

    if (!exists) {
        db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`)
    }
}

function dropColumnIfExists(table: string, column: string) {
    const columns = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
    if (columns.some((col) => col.name === column)) {
        db.exec(`ALTER TABLE ${table} DROP COLUMN ${column}`);
    }
}

ensureColumn('giveaways', 'key', 'TEXT');
ensureColumn('giveaways', 'winners', 'TEXT');
ensureColumn('linked_accounts', 'is_restricted', 'INTEGER DEFAULT 0')
ensureColumn('linked_accounts', 'restriction_expires', 'INTEGER')
dropColumnIfExists('linked_accounts', 'restricted_expires');

export interface GiveawayRow {
  message_id: string;
  channel_id: string;
  guild_id: string;
  host: string;
  prize: string;
  steam_id?: string;
  prize_image?: string;
  requires_steam: number;
  key?: string;
  winner_count: number;
  end_time: number;
  ended: number;
  winners: string | null;
}

export interface User {
    discord_id: string;
    steam_id: string;
    linked_at: number;
    is_restricted: number;
    restriction_expires: number | null;
}

export interface Winner {
    discord_id: string;
    has_submitted_proof: boolean;
    times_reminded: number;
}