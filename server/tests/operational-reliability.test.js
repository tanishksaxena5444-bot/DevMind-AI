const test = require('node:test');
const assert = require('node:assert/strict');
const { createGracefulShutdown } = require('../src/lib/graceful-shutdown');

function fakeServer({ closeDelay = 0 } = {}) {
  const calls = { close: 0, closeIdle: 0, closeAll: 0 };
  return {
    calls,
    close(callback) { calls.close += 1; setTimeout(() => callback(), closeDelay); },
    closeIdleConnections() { calls.closeIdle += 1; },
    closeAllConnections() { calls.closeAll += 1; },
  };
}

test('graceful shutdown drains HTTP connections and closes the pool once', async () => {
  const server = fakeServer({ closeDelay: 2 });
  const pool = { calls: 0, async end() { this.calls += 1; } };
  const events = [];
  const shutdown = createGracefulShutdown({ server, pool, logger: { info: (...args) => events.push(args), warn() {}, error() {} }, timeoutMs: 100 });

  const first = shutdown('SIGTERM');
  const second = shutdown('SIGINT');
  assert.equal(first, second, 'repeated signals share the same shutdown operation');
  await first;

  assert.equal(server.calls.close, 1);
  assert.equal(server.calls.closeIdle, 1);
  assert.equal(pool.calls, 1);
  assert.ok(events.some(([fields, message]) => message === 'Shutdown complete' && fields.signal === 'SIGTERM'));
});

test('graceful shutdown force-closes active HTTP connections after its deadline', async () => {
  const server = fakeServer({ closeDelay: 15 });
  const pool = { calls: 0, async end() { this.calls += 1; } };
  const shutdown = createGracefulShutdown({ server, pool, logger: { info() {}, warn() {}, error() {} }, timeoutMs: 2 });
  await shutdown('SIGTERM');
  assert.equal(server.calls.closeAll, 1);
  assert.equal(pool.calls, 1);
});
