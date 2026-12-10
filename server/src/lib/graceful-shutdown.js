
function createGracefulShutdown({
  server,
  pool,
  logger,
  onShutdown = () => {},
  timeoutMs = 10000
}) {
  let shutdownPromise;

  return function shutdown(signal = 'shutdown') {
    if (shutdownPromise) return shutdownPromise;

    shutdownPromise = new Promise(resolve => {
      let finished = false;

      const finish = async error => {
        if (finished) return;
        finished = true;

        clearTimeout(forceTimer);

        if (error) {
          logger.error({ err: error }, 'HTTP server close failed');
        }

        try {
          await pool.end();
        } catch (poolError) {
          logger.error(
            { err: poolError },
            'Database pool shutdown failed'
          );
        }

        logger.info({ signal }, 'Shutdown complete');
        resolve();
      };

      logger.info(
        { signal, timeoutMs },
        'Graceful shutdown started'
      );

      // Stop accepting new HTTP requests and allow active requests to finish.
      let workerShutdown;

      try {
        workerShutdown = Promise.resolve(onShutdown());
      } catch (error) {
        workerShutdown = Promise.reject(error);
      }

      const forceTimer = setTimeout(() => {
        logger.warn(
          { timeoutMs },
          'Graceful shutdown deadline reached; closing active connections'
        );

        server.closeAllConnections?.();
      }, timeoutMs);

      forceTimer.unref?.();

      try {
        server.close(error => {
          // Do not close PostgreSQL until the worker has stopped.
          workerShutdown
            .then(() => finish(error))
            .catch(workerError => finish(workerError));
        });

        server.closeIdleConnections?.();
      } catch (error) {
        workerShutdown
          .then(() => finish(error))
          .catch(workerError => finish(workerError));
      }
    });

    return shutdownPromise;
  };
}

module.exports = { createGracefulShutdown };
