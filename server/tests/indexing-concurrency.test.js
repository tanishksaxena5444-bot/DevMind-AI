const test = require('node:test');
const assert = require('node:assert/strict');
const { mapWithConcurrency } = require('../src/services/indexing/concurrency');

test('mapWithConcurrency respects the configured in-flight limit and preserves result order', async () => {
  const active = { count: 0, max: 0 };
  const results = await mapWithConcurrency([5, 4, 3, 2, 1], 2, async (value) => {
    active.count += 1;
    active.max = Math.max(active.max, active.count);
    await new Promise(resolve => setTimeout(resolve, value % 2 ? 8 : 2));
    active.count -= 1;
    return value * 2;
  });

  assert.equal(active.max, 2);
  assert.deepEqual(results, [10, 8, 6, 4, 2]);
});

test('mapWithConcurrency handles empty input without invoking the mapper', async () => {
  let called = false;
  const results = await mapWithConcurrency([], 3, async () => { called = true; });
  assert.deepEqual(results, []);
  assert.equal(called, false);
});

test('mapWithConcurrency rejects invalid concurrency safely by using one worker', async () => {
  const order = [];
  await mapWithConcurrency([1, 2, 3], 0, async value => { order.push(value); });
  assert.deepEqual(order, [1, 2, 3]);
});

test('mapWithConcurrency stops scheduling new work after a mapper error', async () => {
  const started = [];
  await assert.rejects(
    mapWithConcurrency([0, 1, 2, 3], 1, async value => {
      started.push(value);
      if (value === 0) throw new Error('stop');
      return value;
    }),
    /stop/
  );
  assert.deepEqual(started, [0]);
});
