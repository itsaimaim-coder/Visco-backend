import express from 'express';
import path from 'node:path';
import { createAuth } from './auth.js';
import { createStore, getStats } from './store.js';
import { validateAspiration } from './validate.js';
import { createRateLimit } from './rate-limit.js';

const STATUSES = new Set(['baru', 'dibaca', 'selesai']);

function asyncRoute(handler) {
  return (req, res, next) => {
    Promise.resolve(handler(req, res, next)).catch(next);
  };
}

function sameOrigin(req, res, next) {
  const origin = req.get('origin');
  const fetchSite = req.get('sec-fetch-site');
  if (fetchSite && !['same-origin', 'none'].includes(fetchSite)) {
    return res.status(403).json({ error: 'Permintaan ditolak.' });
  }
  if (!origin) return next();
  let originHost;
  try {
    originHost = new URL(origin).host;
  } catch {
    return res.status(403).json({ error: 'Permintaan ditolak.' });
  }
  if (originHost !== req.get('host')) {
    return res.status(403).json({ error: 'Permintaan ditolak.' });
  }
  next();
}

function sendPage(res, publicDir, fileName) {
  res.setHeader('Cache-Control', 'no-store');
  return res.sendFile(path.join(publicDir, fileName));
}

export function createApp(config) {
  const app = express();
  const auth = createAuth({
    secret: config.sessionSecret,
    username: config.ownerUser,
    password: config.ownerPassword,
    ttlMs: config.sessionTtlMs,
    cookieSecure: config.cookieSecure,
  });
  const store = createStore({ dataDir: config.dataDir });

  app.disable('x-powered-by');
  if (config.trustProxy) app.set('trust proxy', 1);

  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('Content-Security-Policy', [
      "default-src 'self'",
      "script-src 'self'",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com",
      "img-src 'self' data:",
      "connect-src 'self'",
      "base-uri 'none'",
      "form-action 'self'",
      "frame-ancestors 'none'",
    ].join('; '));
    if (config.isProduction) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });

  app.use(express.json({ limit: '32kb' }));

  const loginLimit = createRateLimit({
    windowMs: 15 * 60 * 1000,
    max: 6,
    message: 'Terlalu banyak percobaan masuk. Tunggu 15 menit.',
  });
  const submitLimit = createRateLimit({
    windowMs: 10 * 60 * 1000,
    max: 8,
    message: 'Terlalu banyak surat dari jaringan ini. Tunggu 10 menit.',
  });

  app.get('/', (req, res) => sendPage(res, config.publicDir, 'index.html'));
  app.get('/masuk', (req, res) => {
    if (auth.isAuthenticated(req)) return res.redirect('/dashboard');
    sendPage(res, config.publicDir, 'masuk.html');
  });
  app.get('/dashboard', (req, res) => {
    if (!auth.isAuthenticated(req)) return res.redirect('/masuk');
    sendPage(res, config.publicDir, 'dashboard.html');
  });

  app.get('/api/session', (req, res) => {
    res.json({ authenticated: auth.isAuthenticated(req) });
  });

  app.post('/api/login', sameOrigin, loginLimit, (req, res) => {
    const { username, password } = req.body || {};
    if (!auth.credentialsMatch(username, password)) {
      return res.status(401).json({ error: 'Nama pengguna atau kata sandi salah.' });
    }
    loginLimit.reset(req);
    auth.setSessionCookie(res);
    res.json({ ok: true });
  });

  app.post('/api/logout', sameOrigin, (req, res) => {
    auth.clearSessionCookie(res);
    res.json({ ok: true });
  });

  app.post('/api/aspirations', sameOrigin, submitLimit, asyncRoute(async (req, res) => {
    const result = validateAspiration(req.body);
    if (result.error) {
      return res.status(400).json({ error: result.error });
    }
    const item = store.createItem(result.value);
    await store.add(item);
    res.status(201).json({
      ok: true,
      id: item.id,
      createdAt: item.createdAt,
    });
  }));

  app.get('/api/aspirations', auth.requireAuth, asyncRoute(async (req, res) => {
    const items = await store.list();
    res.json({ items, stats: getStats(items) });
  }));

  app.patch('/api/aspirations/:id', sameOrigin, auth.requireAuth, asyncRoute(async (req, res) => {
    const status = String(req.body?.status || '').trim();
    if (!STATUSES.has(status)) {
      return res.status(400).json({ error: 'Status surat tidak dikenal.' });
    }
    const item = await store.update(req.params.id, {
      status,
      updatedAt: new Date().toISOString(),
    });
    if (!item) return res.status(404).json({ error: 'Surat tidak ditemukan.' });
    res.json({ item });
  }));

  app.delete('/api/aspirations/:id', sameOrigin, auth.requireAuth, asyncRoute(async (req, res) => {
    const item = await store.remove(req.params.id);
    if (!item) return res.status(404).json({ error: 'Surat tidak ditemukan.' });
    res.json({ ok: true });
  }));

  app.get('/healthz', (req, res) => {
    res.json({ ok: true });
  });

  app.use(express.static(config.publicDir, {
    maxAge: config.isProduction ? '1h' : 0,
    setHeaders(res, filePath) {
      if (filePath.endsWith('.html')) {
        res.setHeader('Cache-Control', 'no-store');
      } else if (filePath.endsWith('.js') || filePath.endsWith('.css')) {
        res.setHeader('Cache-Control', 'no-cache');
      }
    },
  }));

  app.use((req, res) => {
    if (req.path.startsWith('/api/')) {
      return res.status(404).json({ error: 'Endpoint tidak ditemukan.' });
    }
    res.status(404).sendFile(path.join(config.publicDir, '404.html'));
  });

  app.use((error, req, res, next) => {
    console.error('[visco]', error);
    if (res.headersSent) return next(error);
    if (req.path.startsWith('/api/')) {
      return res.status(500).json({ error: 'Server gagal memproses permintaan.' });
    }
    res.status(500).sendFile(path.join(config.publicDir, '500.html'));
  });

  return app;
}
