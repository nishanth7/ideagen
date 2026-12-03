// factory-public: serves idea landing pages and public signup/event endpoints (PM2 app "factory-public").
import 'dotenv/config';
import { createPublicApp } from './routes/factoryPublic.js';
import { getFactoryDomain, getPublicPort, isFactoryEnabled } from './services/factoryConfig.js';
import { connectMongo } from './services/mongoConnection.js';

async function main() {
  if (!isFactoryEnabled()) {
    console.error('[Public] FACTORY_DOMAIN is not set; the factory is disabled. Exiting.');
    process.exit(0);
  }
  await connectMongo('Public');
  const host = process.env.FACTORY_PUBLIC_HOST || '127.0.0.1';
  const port = getPublicPort();
  createPublicApp().listen(port, host, () => {
    console.log(`[Public] Serving *.${getFactoryDomain()} on http://${host}:${port}`);
  });
}

main().catch((err) => {
  console.error('[Public] Failed to start:', err.message);
  process.exit(1);
});
