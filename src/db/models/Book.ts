import { Model } from '@nozbe/watermelondb';
import { field } from '@nozbe/watermelondb/decorators';

export class Book extends Model {
  static table = 'books';

  @field('supabase_id') supabaseId!: string | null;
  @field('list_id') listId!: string;
  @field('title') title!: string;
  @field('author') author!: string;
  @field('isbn') isbn!: string | null;
  @field('cover_url') coverUrl!: string | null;
  @field('cover_cached_path') coverCachedPath!: string | null;
  @field('status') status!: string;
  @field('normalized_index') normalizedIndex!: string;
  @field('pushed') pushed!: boolean;
  @field('created_at') createdAt!: number;
  @field('updated_at') updatedAt!: number;
}
