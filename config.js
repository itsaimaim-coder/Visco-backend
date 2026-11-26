import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(currentDir, '..');
const isProduction = process.env.NODE_ENV === 'production' || Boolean(process.env.RENDER);

export const config = {
  root,
  publicDir: path.join(root, 'public'),
  dataDir: process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(root, 'data'),
  port: Number(process.env.PORT) || 3000,
  isProduction,
  sessionSecret: process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex'),
  sessionSecretFromEnv: Boolean(process.env.SESSION_SECRET),
  sessionTtlMs: 8 * 60 * 60 * 1000,
  cookieSecure: process.env.COOKIE_SECURE
    ? process.env.COOKIE_SECURE === '1'
    : isProduction,
  ownerUser: process.env.OWNER_USER || 'VISCO',
  ownerPassword: process.env.OWNER_PASSWORD || 'VISCOVIDATRA',
  websiteUrl: process.env.WEBSITE_URL || 'https://ViscoVidatra.com',
  trustProxy: process.env.TRUST_PROXY === '1' || isProduction,
};
