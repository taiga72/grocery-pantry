/**
 * Supabase returns at most 1000 rows per request (the project's "max rows" setting), and says nothing when
 * it cuts a result short. fetchAll asks page by page until a page comes back short, so long histories
 * (a year of receipt lines, hundreds of items) are never silently missing rows.
 */
type PageResult<T> = PromiseLike<{ data: T[] | null; error: { message: string } | null }>;

export const PAGE = 1000;

export async function fetchAll<T>(page: (from: number, to: number) => PageResult<T>, maxRows = 50_000): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; from < maxRows; from += PAGE) {
    const r = await page(from, from + PAGE - 1);
    if (r.error) throw new Error(r.error.message);
    const rows = r.data ?? [];
    out.push(...rows);
    if (rows.length < PAGE) break;
  }
  return out;
}
