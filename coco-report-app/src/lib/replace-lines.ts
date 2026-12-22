import type { SupabaseClient } from '@supabase/supabase-js'

/**
 * Replace a report's child rows. New rows go in before the old ones are removed, so a
 * failure part-way never leaves the report without its entries.
 */
export async function replaceLines(
  supabase: SupabaseClient,
  table: string,
  foreignKey: string,
  parentId: string,
  rows: Record<string, unknown>[]
): Promise<void> {
  const { data: old, error: readError } = await supabase
    .from(table)
    .select('id')
    .eq(foreignKey, parentId)
  if (readError) throw readError

  if (rows.length > 0) {
    const { error } = await supabase
      .from(table)
      .insert(rows.map((row) => ({ ...row, [foreignKey]: parentId })))
    if (error) throw error
  }
  if (old.length > 0) {
    const { error } = await supabase.from(table).delete().in('id', old.map((row) => row.id))
    if (error) throw error
  }
}
