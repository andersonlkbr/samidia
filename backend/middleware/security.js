const zlib = require('zlib');

/* ==========================
   HEADERS DE SEGURANÇA
========================== */
function securityHeaders(req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-XSS-Protection', '1; mode=block');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.removeHeader('X-Powered-By');
  next();
}

/* ==========================
   COMPRESSÃO GZIP LEVE (sem dependência externa)
========================== */
function gzipCompression(req, res, next) {
  const accept = String(req.headers['accept-encoding'] || '');
  if (!accept.includes('gzip')) return next();

  const origJson = res.json.bind(res);
  res.json = function (body) {
    const str = JSON.stringify(body);
    if (str.length < 1024) {
      return origJson(body);
    }
    zlib.gzip(Buffer.from(str, 'utf8'), (err, compressed) => {
      if (err) return origJson(body);
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Vary', 'Accept-Encoding');
      res.send(compressed);
    });
  };
  next();
}

/* ==========================
   RATE LIMITER EM MEMÓRIA (com limpeza automática)
========================== */
function createRateLimiter({ windowMs = 60000, max = 100, keyFn, message = 'Muitas requisições. Tente novamente em instantes.' } = {}) {
  const hits = new Map();

  // Limpeza periódica para evitar vazamento de memória
  const cleanupTimer = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of hits.entries()) {
      if (entry.resetAt <= now) hits.delete(key);
    }
  }, Math.max(windowMs, 60000));
  if (cleanupTimer.unref) cleanupTimer.unref();

  return function rateLimiter(req, res, next) {
    if (process.env.DISABLE_RATE_LIMIT === '1') return next();
    const ip = getClientIp(req);
    const key = keyFn ? keyFn(req, ip) : ip;
    const now = Date.now();
    let entry = hits.get(key);

    if (!entry || entry.resetAt <= now) {
      entry = { count: 1, resetAt: now + windowMs };
      hits.set(key, entry);
    } else {
      entry.count += 1;
    }

    res.setHeader('X-RateLimit-Limit', String(max));
    res.setHeader('X-RateLimit-Remaining', String(Math.max(0, max - entry.count)));

    if (entry.count > max) {
      const retrySec = Math.ceil((entry.resetAt - now) / 1000);
      res.setHeader('Retry-After', String(retrySec));
      return res.status(429).json({ erro: message, error: message, retry_after: retrySec });
    }
    next();
  };
}

function getClientIp(req) {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.length > 0) {
    return fwd.split(',')[0].trim();
  }
  return req.socket?.remoteAddress || req.ip || 'unknown';
}

/* ==========================
   VALIDAÇÃO DE ASSINATURA DE ARQUIVO (MAGIC BYTES)
========================== */
const ALLOWED_MIME_MAP = {
  'image/jpeg': 'imagem',
  'image/jpg': 'imagem',
  'image/png': 'imagem',
  'image/webp': 'imagem',
  'video/mp4': 'video',
  'video/webm': 'video',
};

function validateFileSignature(buffer, mimetype, originalname) {
  if (!buffer || buffer.length < 12) {
    return { valid: false, reason: 'Arquivo vazio ou corrompido' };
  }

  const ext = (originalname || '').split('.').pop().toLowerCase();
  const blockedExts = ['exe', 'sh', 'bat', 'php', 'js', 'mjs', 'cjs', 'html', 'htm', 'svg', 'xml', 'jsp', 'asp', 'dll'];
  if (blockedExts.includes(ext)) {
    return { valid: false, reason: `Extensão .${ext} não permitida por segurança` };
  }

  // Magic bytes
  const b0 = buffer[0], b1 = buffer[1], b2 = buffer[2], b3 = buffer[3];
  const isJpeg = b0 === 0xff && b1 === 0xd8 && b2 === 0xff;
  const isPng = b0 === 0x89 && b1 === 0x50 && b2 === 0x4e && b3 === 0x47;
  const isWebp =
    buffer.slice(0, 4).toString('ascii') === 'RIFF' &&
    buffer.slice(8, 12).toString('ascii') === 'WEBP';
  const isMp4 = buffer.slice(4, 8).toString('ascii') === 'ftyp';
  const isWebm = b0 === 0x1a && b1 === 0x45 && b2 === 0xdf && b3 === 0xa3;

  if (isJpeg) return { valid: true, tipo: 'imagem', detectedMime: 'image/jpeg', ext: 'jpg' };
  if (isPng) return { valid: true, tipo: 'imagem', detectedMime: 'image/png', ext: 'png' };
  if (isWebp) return { valid: true, tipo: 'imagem', detectedMime: 'image/webp', ext: 'webp' };
  if (isMp4) return { valid: true, tipo: 'video', detectedMime: 'video/mp4', ext: 'mp4' };
  if (isWebm) return { valid: true, tipo: 'video', detectedMime: 'video/webm', ext: 'webm' };

  return {
    valid: false,
    reason: 'Formato de arquivo não suportado ou assinatura binária inválida. Envie JPG, PNG, WebP, MP4 ou WebM.',
  };
}

/* ==========================
   SANITIZAÇÃO DE TEXTO / HTML
========================== */
function stripHtml(str) {
  if (typeof str !== 'string') return '';
  return str
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?>[\s\S]*?<\/style>/gi, '')
    .replace(/<[^>]+>/g, '')
    .trim();
}

function sanitizeSafeHtml(html) {
  if (typeof html !== 'string') return '';
  return html
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/on\w+\s*=\s*(['"]).*?\1/gi, '')
    .replace(/on\w+\s*=\s*[^\s>]+/gi, '')
    .replace(/javascript:/gi, '')
    .trim();
}

/* ==========================
   LOG DE AUDITORIA
========================== */
function registrarAuditoria(db, req, acao, entidade, entidadeId = null, detalhes = null) {
  try {
    const usuarioId = req?.usuario?.id || null;
    const empresaId = req?.usuario?.empresa_id || null;
    const ip = req ? getClientIp(req) : null;
    db.run(
      `INSERT INTO audit_logs (usuario_id, empresa_id, acao, entidade, entidade_id, detalhes_json, ip, criado_em)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [usuarioId, empresaId, acao, entidade, entidadeId, detalhes ? JSON.stringify(detalhes) : null, ip, Date.now()],
      () => {}
    );
  } catch (_) {
    // Auditoria nunca deve derrubar uma requisição principal
  }
}

module.exports = {
  securityHeaders,
  gzipCompression,
  createRateLimiter,
  getClientIp,
  validateFileSignature,
  ALLOWED_MIME_MAP,
  stripHtml,
  sanitizeSafeHtml,
  registrarAuditoria,
};
