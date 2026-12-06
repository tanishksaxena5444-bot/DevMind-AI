function createGracefulShutdown({ server, pool, logger, onShutdown = () => {}, timeoutMs = 10000 }) {
  let shutdownPromise;
  return function shutdown(signal = 'shutdown') {
    if (shutdownPromise) return shutdownPromise;
    shutdownPromise = new Promise(resolve => {
      let finished = false;
      const finish = async error => {
        if (finished) return;
        finished = true;
        clearTimeout(forceTimer);
        if (error) logger.error({ err: error }, 'HTTP server close failed');
        try { await pool.end(); }
        catch (poolError) { logger.error({ err: poolError }, 'Database pool shutdown failed'); }
        logger.info({ signal }, 'Shutdown complete');
        resolve();
      };
      onShutdown();
      logger.info({ signal, timeoutMs }, 'Graceful shutdown started');
      const forceTimer = setTimeout(() => {
        logger.warn({ timeoutMs }, 'Graceful shutdown deadline reached; closing active connections');
        server.closeAllConnections?.();
      }, timeoutMs);
      forceTimer.unref?.();
      try {
        server.close(error => { finish(error); });
        server.closeIdleConnections?.();
      } catch (error) {
        finish(error);
      }
    });
    return shutdownPromise;
  };
}

module.exports = { createGracefulShutdown };
