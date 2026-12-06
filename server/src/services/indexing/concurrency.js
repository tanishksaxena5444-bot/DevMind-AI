/**
 * Run async work with a fixed upper bound on in-flight tasks.
 * Results retain input order. If a mapper throws, no new tasks are scheduled;
 * already-running tasks are allowed to settle before the error is rethrown.
 */
async function mapWithConcurrency(items, concurrency, mapper) {
  if (!Array.isArray(items)) throw new TypeError('items must be an array');
  if (typeof mapper !== 'function') throw new TypeError('mapper must be a function');
  if (items.length === 0) return [];

  const requested = Number.isFinite(Number(concurrency)) ? Math.floor(Number(concurrency)) : 1;
  const limit = Math.max(1, Math.min(items.length, requested || 1));
  const results = new Array(items.length);
  let cursor = 0;
  let firstError = null;

  async function runWorker() {
    while (!firstError) {
      const index = cursor;
      cursor += 1;
      if (index >= items.length) return;
      try {
        results[index] = await mapper(items[index], index);
      } catch (error) {
        if (!firstError) firstError = error;
        return;
      }
    }
  }

  await Promise.all(Array.from({ length: limit }, () => runWorker()));
  if (firstError) throw firstError;
  return results;
}

module.exports = { mapWithConcurrency };
