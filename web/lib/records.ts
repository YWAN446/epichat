/** The entry of a record by a key that comes from data, or undefined for a key it does not name (never a property of every object). */
export function entryOf<T>(record: Record<string, T>, key: string): T | undefined {
  return Object.hasOwn(record, key) ? record[key] : undefined;
}
