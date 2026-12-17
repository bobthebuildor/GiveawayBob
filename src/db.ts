import { DatabaseSync } from 'node:sqlite';

export const db = new DatabaseSync('bot.db');

db.exec(`
    CREATE TABLE IF NOT EXISTS linked_accounts (
        discord_id TEXT PRIMARY KEY,
        steam_id TEXT UNIQUE NOT NULL,
        linked_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS giveaways (
        message_id TEXT PRIMARY KEY,
        channel_id TEXT NOT NULL,
        guild_id TEXT NOT NULL,
        host TEXT NOT NULL,
        prize TEXT NOT NULL,
        prize_image TEXT,
        winner_count INTEGER NOT NULL,
        end_time INTEGER NOT NULL,
        ended INTEGER DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS entries (
        message_id TEXT NOT NULL,
        discord_id TEXT NOT NULL,
        PRIMARY KEY (message_id, discord_id)
    );
`);

export interface GiveawayRow {
  message_id: string;
  channel_id: string;
  guild_id: string;
  host: string;
  prize: string;
  prize_image: string;
  winner_count: number;
  end_time: number;
  ended: number;
}