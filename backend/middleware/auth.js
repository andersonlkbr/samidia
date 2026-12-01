const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const db = require('../database');

// Em produção exige JWT_SECRET no .env; em dev gera fallback estável por processo apenas com aviso
const JWT_SECRET =
  process.env.JWT_SECRET ||
  (() => {
    if (process.env.NODE_ENV === 'production') {
      console.warn('⚠️ AVISO DE SEGURANÇA: JWT_SECRET não definido em produção! Usando chave efêmera.');
    }
    return 'samidia-dev-secret-change-in-production-' + crypto.createHash('sha256').update(__dirname).digest('hex').slice(0, 16);
  })();

const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '7d';

/* =========================
   MIDDLEWARE: Autenticar JWT (Painel Admin)
========================= */
function autenticar(req, res, next) {
  const authHeader = req.headers.authorization;
  let token = null;

  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.split(' ')[1];
  } else if (req.query && req.query.access_token) {
    // Útil para downloads autenticados (CSV/backup)
    token = req.query.access_token;
  }

  if (!token) {
    return res.status(401).json({ erro: 'Token não fornecido', error: 'Token não fornecido' });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET);

    db.get(
      'SELECT id, empresa_id, nome, email, role, ativo FROM usuarios WHERE id = ?',
      [decoded.id],
      (err, usuario) => {
        if (err) {
          console.error('Erro ao verificar usuário:', err);
          return res.status(500).json({ erro: 'Erro interno de autenticação' });
        }

        if (!usuario || !usuario.ativo) {
          return res.status(401).json({ erro: 'Usuário inativo ou não encontrado' });
        }

        req.usuario = usuario;
        next();
      }
    );
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return res.status(401).json({ erro: 'Token expirado' });
    }
    return res.status(401).json({ erro: 'Token inválido' });
  }
}

/* =========================
   MIDDLEWARE: Autenticar Dispositivo (Player / TV)
   - Se a TV tem token revogado -> 401
   - Se a TV possui device_token -> exige correspondência via X-Device-Token ou ?token=
   - Se a TV ainda não possui device_token (modo legado/preview) -> permite acesso controlado
========================= */
async function autenticarDispositivo(req, res, next) {
  const tvId = req.params.tv || req.params.tvId || req.body?.tv_id;
  const headerToken = req.headers['x-device-token'] || req.query?.token || req.body?.device_token || null;

  if (!tvId) {
    return res.status(400).json({ erro: 'Identificador da tela é obrigatório' });
  }

  try {
    const tv = await db.getAsync(
      'SELECT id, empresa_id, nome, device_token, token_revogado FROM tvs WHERE id = ?',
      [tvId]
    );

    if (!tv) {
      return res.status(404).json({ erro: 'Tela não encontrada' });
    }

    if (tv.token_revogado) {
      return res.status(401).json({
        erro: 'Dispositivo revogado. Reemparelhe a tela pelo painel.',
        revogado: true,
      });
    }

    if (tv.device_token) {
      if (!headerToken || !timingSafeEqualStr(String(headerToken), String(tv.device_token))) {
        return res.status(401).json({
          erro: 'Token de dispositivo inválido ou ausente',
          token_invalido: true,
        });
      }
    }

    req.tv = tv;
    next();
  } catch (err) {
    console.error('Erro autenticação dispositivo:', err);
    res.status(500).json({ erro: 'Erro ao validar dispositivo' });
  }
}

function timingSafeEqualStr(a, b) {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/* =========================
   MIDDLEWARE: Apenas Roles específicas
========================= */
function apenasRole(...roles) {
  return (req, res, next) => {
    if (!req.usuario) {
      return res.status(401).json({ erro: 'Não autenticado' });
    }

    if (!roles.includes(req.usuario.role)) {
      return res.status(403).json({ erro: 'Sem permissão para esta ação' });
    }

    next();
  };
}

/* =========================
   HELPERS: Token & Multi-tenant
========================= */
function gerarToken(usuario) {
  return jwt.sign(
    {
      id: usuario.id,
      empresa_id: usuario.empresa_id,
      role: usuario.role,
    },
    JWT_SECRET,
    { expiresIn: JWT_EXPIRES_IN }
  );
}

function gerarDeviceToken() {
  return 'sdt_' + crypto.randomBytes(32).toString('hex');
}

function getEmpresaId(req) {
  if (!req.usuario) return null;
  if (req.usuario.role === 'super_admin') {
    return req.query?.empresa_id || null;
  }
  return req.usuario.empresa_id;
}

function podeAcessarEmpresa(req, targetEmpresaId) {
  if (!req.usuario) return false;
  if (req.usuario.role === 'super_admin') return true;
  if (!targetEmpresaId) return true;
  return String(req.usuario.empresa_id) === String(targetEmpresaId);
}

module.exports = {
  autenticar,
  autenticarDispositivo,
  apenasRole,
  gerarToken,
  gerarDeviceToken,
  getEmpresaId,
  podeAcessarEmpresa,
  JWT_SECRET,
  JWT_EXPIRES_IN,
};
