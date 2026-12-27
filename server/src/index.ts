import { config } from './config.js';
import { createDatabase } from './db/client.js';
import { seedDatabase } from './db/seed.js';
import { createApp } from './app.js';

async function main() {
  const db = await createDatabase(config.dataDir);
  await seedDatabase(db, false);
  const { app, dispatchService } = createApp(db, {
    escalationTimeoutMs: config.escalationTimeoutMs,
  });
  await dispatchService.resumeActiveGpsLoops();

  const server = app.listen(config.port, '127.0.0.1', () => {
    console.log(`SmartCare AI API running at http://127.0.0.1:${config.port}`);
  });

  const shutdown = async () => {
    dispatchService.clearAllTimers();
    server.close();
    await db.close();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('Failed to start SmartCare AI API:', err);
  process.exit(1);
});
