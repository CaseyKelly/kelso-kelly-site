import { sql, type DbEvent } from '@/lib/db';

export async function listFrom(date: string): Promise<DbEvent[]> {
  return (await sql`SELECT * FROM events WHERE date >= ${date}::date ORDER BY id`) as DbEvent[];
}

export async function listBefore(date: string): Promise<DbEvent[]> {
  return (await sql`SELECT * FROM events WHERE date < ${date}::date ORDER BY id`) as DbEvent[];
}

export async function find(id: number): Promise<DbEvent | null> {
  const rows = (await sql`SELECT * FROM events WHERE id = ${id}`) as DbEvent[];
  return rows[0] ?? null;
}
