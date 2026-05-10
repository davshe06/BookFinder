import { Database } from '@nozbe/watermelondb';
import SQLiteAdapter from '@nozbe/watermelondb/adapters/sqlite';
import { schema } from './schema';
import { Book } from './models/Book';
import { BookList } from './models/BookList';

const adapter = new SQLiteAdapter({
  schema,
  dbName: 'ShelfMatch',
  // JSI mode for high-performance reads — requires New Architecture (default in SDK 52)
  jsi: true,
  onSetUpError: (error) => {
    console.error('WatermelonDB setup error:', error);
  },
});

export const database = new Database({
  adapter,
  modelClasses: [Book, BookList],
});
