// factory-worker: runs factory background jobs from the MongoDB queue (PM2 app "factory-worker").
import 'dotenv/config';
import { runHealthCheck } from './services/emailHealthService.js';
import { isFactoryEnabled } from './services/factoryConfig.js';
import { sendConfirmationJob } from './services/factoryEmailService.js';
import { startWorkerLoop } from './services/jobQueueService.js';
import { connectMongo } from './services/mongoConnection.js';

export const JOB_HANDLERS = {
  'send-confirmation': (job) => sendConfirmationJob(job),
  'email-health-check': () => runHealthCheck(),
};

const RECURRING = [{ name: 'email-health-check', everyMs: 15 * 60 * 1000 }];

async function main() {
  if (!isFactoryEnabled()) {
    console.error('[Worker] FACTORY_DOMAIN is not set; the factory is disabled. Exiting.');
    process.exit(0);
  }
  await connectMongo('Worker');
  const controller = new AbortController();
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.once(signal, () => {
      console.log(`[Worker] ${signal} received, finishing the current job…`);
      controller.abort();
    });
  }
  console.log('[Worker] Started');
  await startWorkerLoop({ handlers: JOB_HANDLERS, recurring: RECURRING, signal: controller.signal });
  process.exit(0);
}

main().catch((err) => {
  console.error('[Worker] Failed to start:', err.message);
  process.exit(1);
});
