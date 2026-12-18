import http from 'http';
import { createApp } from './app';
import { config } from './config';
import { migrate, pool } from './db';
import { initRealtime } from './realtime';
import { redis } from './redis';

async function main() {
  await migrate();
  const server = http.createServer(createApp());
  initRealtime(server, config.corsOrigin);
  server.listen(config.port, () => console.log(`API listening on :${config.port}`));

  const shutdown = async () => {
    console.log('Shutting down...');
    server.close();
    await Promise.allSettled([pool.end(), redis.quit()]);
    process.exit(0);
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
