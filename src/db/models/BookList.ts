import { Model } from '@nozbe/watermelondb';
import { field } from '@nozbe/watermelondb/decorators';

export class BookList extends Model {
  static table = 'lists';

  @field('supabase_id') supabaseId!: string | null;
  @field('join_code') joinCode!: string;
  @field('name') name!: string;
  @field('created_at') createdAt!: number;
}
