import { appSchema, tableSchema } from '@nozbe/watermelondb';

export const schema = appSchema({
  version: 1,
  tables: [
    tableSchema({
      name: 'books',
      columns: [
        { name: 'supabase_id', type: 'string', isOptional: true },
        { name: 'list_id', type: 'string' },
        { name: 'title', type: 'string' },
        { name: 'author', type: 'string' },
        { name: 'isbn', type: 'string', isOptional: true },
        { name: 'cover_url', type: 'string', isOptional: true },
        { name: 'cover_cached_path', type: 'string', isOptional: true },
        { name: 'status', type: 'string' },
        { name: 'normalized_index', type: 'string' },
        { name: 'created_at', type: 'number' },
        { name: 'updated_at', type: 'number' },
      ],
    }),
    tableSchema({
      name: 'lists',
      columns: [
        { name: 'supabase_id', type: 'string', isOptional: true },
        { name: 'join_code', type: 'string' },
        { name: 'name', type: 'string' },
        { name: 'created_at', type: 'number' },
      ],
    }),
  ],
});
