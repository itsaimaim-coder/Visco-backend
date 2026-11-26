import crypto from 'node:crypto';

const COOKIE_NAME = 'visco_session';

function digest(value) {
  return crypto.createHash('sha256').update(String(value), 'utf8').digest();
}

function safeCompare(left, right) {
  const a = digest(left);
  const b = digest(right);
  return crypto.timingSafeEqual(a, b);
}

function sign(payload, secret) {
  return crypto.createHmac('sha256', secret).update(payload).digest('base64url');
}

export function createAuth(options) {
  const {
    secret,
    username,
    password,
    ttlMs = 8 * 60 * 60 * 1000,
    cookieSecure = false,
  } = options;

  function createToken() {
    const payload = Buffer.from(JSON.stringify({
      sub: 'owner',
      exp: Date.now() + ttlMs,
      nonce: crypto.randomBytes(8).toString('hex'),
    }), 'utf8').toString('base64url');
    return `${payload}.${sign(payload, secret)}`;
  }

  function verifyToken(token) {
    if (typeof token !== 'string') return false;
    const parts = token.split('.');
    if (parts.length !== 2 || !parts[0] || !parts[1]) return false;
    const expected = sign(parts[0], secret);
    const given = Buffer.from(parts[1], 'utf8');
    const wanted = Buffer.from(expected, 'utf8');
    if (given.length !== wanted.length || !crypto.timingSafeEqual(given, wanted)) return false;
    try {
      const data = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
      return data.sub === 'owner'
        && typeof data.exp === 'number'
        && data.exp > Date.now();
    } catch {
      return false;
    }
  }

  function readCookies(req) {
    const header = req.headers?.cookie || '';
    const result = {};
    for (const part of header.split(';')) {
      const index = part.indexOf('=');
      if (index === -1) continue;
      const key = part.slice(0, index).trim();
      const value = part.slice(index + 1).trim();
      if (!key) continue;
      try {
        result[key] = decodeURIComponent(value);
      } catch {
        result[key] = value;
      }
    }
    return result;
  }

  function isAuthenticated(req) {
    return verifyToken(readCookies(req)[COOKIE_NAME]);
  }

  function credentialsMatch(inputUser, inputPassword) {
    return safeCompare(String(inputUser || '').trim().toUpperCase(), String(username).trim().toUpperCase())
      && safeCompare(String(inputPassword || ''), String(password));
  }

  function setSessionCookie(res) {
    res.cookie(COOKIE_NAME, createToken(), {
      httpOnly: true,
      sameSite: 'lax',
      secure: cookieSecure,
      maxAge: ttlMs,
      path: '/',
    });
  }

  function clearSessionCookie(res) {
    res.clearCookie(COOKIE_NAME, {
      httpOnly: true,
      sameSite: 'lax',
      secure: cookieSecure,
      path: '/',
    });
  }

  function requireAuth(req, res, next) {
    if (!isAuthenticated(req)) {
      return res.status(401).json({ error: 'Sesi berakhir. Masuk lagi untuk membuka kotak masuk.' });
    }
    next();
  }

  return {
    cookieName: COOKIE_NAME,
    createToken,
    verifyToken,
    isAuthenticated,
    credentialsMatch,
    setSessionCookie,
    clearSessionCookie,
    requireAuth,
  };
}
