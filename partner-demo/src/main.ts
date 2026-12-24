import { fileURLToPath } from 'node:url';
import { startApp } from './app.ts';

// Last resort: this desk must stay up whatever goes wrong in the background.
process.on('unhandledRejection', e => console.error('Unhandled rejection:', e));
process.on('uncaughtException', e => console.error('Uncaught exception:', e));

const app = await startApp({
  file: fileURLToPath(new URL('../.data/dispatch.sqlite', import.meta.url)),
  port: 4100,
  url: process.env.ZIMMA_URL ?? 'http://127.0.0.1:4200',
  // Obviously fake development values. Set the same ones on the Zimma server.
  key: process.env.PARTNER_DEMO_KEY ?? 'zk_FAKE_dev_only_demo_dispatch',
  secret: process.env.PARTNER_DEMO_SECRET ?? 'FAKE_dev_only_signing_secret',
}).catch((e: unknown) => { console.error(e); process.exit(1); });
console.log(`Demo Dispatch (invented demo system) on ${app.url}`);
