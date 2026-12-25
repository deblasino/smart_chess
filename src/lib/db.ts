import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Analysis, Attempt, Game, LichessPuzzle, Review, Settings } from './types';

interface Schema extends DBSchema {
  settings: { key: string; value: Settings };
  games: { key: string; value: Game; indexes: { username: string } };
  analyses: { key: string; value: Analysis };
  reviews: { key: string; value: Review; indexes: { username: string } };
  attempts: { key: number; value: Attempt; indexes: { username: string } };
  lichess: { key: string; value: LichessPuzzle };
}

let handle: Promise<IDBPDatabase<Schema>> | null = null;

export const db = () =>
  (handle ??= openDB<Schema>('smart-chess', 1, {
    upgrade(d) {
      d.createObjectStore('settings');
      d.createObjectStore('games', { keyPath: 'key' }).createIndex('username', 'username');
      d.createObjectStore('analyses', { keyPath: 'gameKey' });
      d.createObjectStore('reviews', { keyPath: 'puzzleId' }).createIndex('username', 'username');
      d.createObjectStore('attempts', { autoIncrement: true }).createIndex('username', 'username');
      d.createObjectStore('lichess', { keyPath: 'id' });
    },
  }));
