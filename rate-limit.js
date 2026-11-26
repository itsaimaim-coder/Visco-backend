function clientKey(req) {
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

export function createRateLimit(options) {
  const {
    windowMs,
    max,
    message = 'Terlalu banyak permintaan. Coba lagi nanti.',
  } = options;
  const hits = new Map();

  const timer = setInterval(() => {
    const now = Date.now();
    for (const [key, record] of hits) {
      if (record.resetAt <= now) hits.delete(key);
    }
  }, windowMs);
  timer.unref?.();

  function limit(req, res, next) {
    const key = clientKey(req);
    const now = Date.now();
    let record = hits.get(key);
    if (!record || record.resetAt <= now) {
      record = { count: 0, resetAt: now + windowMs };
      hits.set(key, record);
    }
    record.count += 1;
    if (record.count > max) {
      const retryAfter = Math.max(1, Math.ceil((record.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfter));
      return res.status(429).json({
        error: message,
        retryAfter,
      });
    }
    next();
  }

  limit.reset = (req) => hits.delete(clientKey(req));
  limit.resetAll = () => hits.clear();

  return limit;
}
