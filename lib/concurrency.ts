/** Runs `fn` over `items` with at most `limit` in flight at once — used
 * everywhere this app fans out to SEC EDGAR/Yahoo/NASDAQ for a batch of
 * tickers, so a page that needs 20-40 lookups doesn't fire them all as
 * one simultaneous burst (which is what trips SEC's rate limiter). */
export async function mapWithConcurrency<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}
