import 'dotenv/config';
import { config } from './config.js';
import { createApp } from './app.js';

if (!config.sessionSecretFromEnv) {
  console.warn('[visco] SESSION_SECRET belum diatur. Sesi akan hilang saat server restart.');
}

const app = createApp(config);
const server = app.listen(config.port, '0.0.0.0', () => {
  console.log(`[visco] berjalan di port ${config.port}`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    server.close(() => process.exit(0));
  });
}
