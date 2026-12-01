const express = require('express');
const crypto = require('crypto');
const { v4: uuidv4 } = require('uuid');
const router = express.Router();

const db = require('../database');
const { autenticar, gerarDeviceToken, podeAcessarEmpresa } = require('../middleware/auth');
const { createRateLimiter, getClientIp, registrarAuditoria } = require('../middleware/security');
const { getDefaultTimezoneForUf } = require('../data/regioesBrasil');

const CODE_TTL_MS = 10 * 60 * 1000; // 10 minutos
const MAX_ATTEMPTS = 15;

const pairingInitLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 40,
  message: 'Muitas solicitações de código de pareamento. Aguarde alguns minutos.',
});

const pairingPollLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 60,
  message: 'Limite de consultas de pareamento atingido.',
});

async function generateUniqueCode() {
  for (let i = 0; i < 10; i++) {
    const num = crypto.randomInt(100000, 999999);
    const code = String(num);
    const existing = await db.getAsync('SELECT code FROM pairing_codes WHERE code = ?', [code]);
    if (!existing) return code;
  }
  throw new Error('Não foi possível gerar código único');
}

/* =========================
   POST /api/pairing/init
   Player solicita código temporário de 6 dígitos
========================= */
router.post('/init', pairingInitLimiter, async (req, res) => {
  try {
    const now = Date.now();
    // Limpar códigos expirados antigos
    await db.runAsync('DELETE FROM pairing_codes WHERE expires_at < ?', [now - 3600000]);

    const code = await generateUniqueCode();
    const expiresAt = now + CODE_TTL_MS;
    const info = {
      ip: getClientIp(req),
      versao_android: req.body?.versao_android || null,
      versao_player: req.body?.versao_player || null,
      navegador: req.body?.navegador || req.headers['user-agent'] || null,
      resolucao: req.body?.resolucao || null,
      orientacao: req.body?.orientacao || null,
    };

    await db.runAsync(
      `INSERT INTO pairing_codes (code, device_fingerprint, info_json, status, expires_at, created_at, attempts)
       VALUES (?, ?, ?, 'pendente', ?, ?, 0)`,
      [code, req.body?.device_fingerprint || null, JSON.stringify(info), expiresAt, now]
    );

    res.status(201).json({
      code,
      expires_at: expiresAt,
      expires_in: Math.floor(CODE_TTL_MS / 1000),
    });
  } catch (err) {
    console.error('Erro pairing/init:', err);
    res.status(500).json({ erro: 'Erro ao gerar código de pareamento' });
  }
});

/* =========================
   GET /api/pairing/status/:code
   Player consulta se o código já foi vinculado pelo administrador (uso único)
========================= */
router.get('/status/:code', pairingPollLimiter, async (req, res) => {
  const code = String(req.params.code || '').replace(/\D/g, '').slice(0, 6);
  if (code.length !== 6) {
    return res.status(400).json({ erro: 'Código inválido' });
  }

  try {
    const row = await db.getAsync('SELECT * FROM pairing_codes WHERE code = ?', [code]);
    if (!row) {
      return res.status(404).json({ status: 'invalido', erro: 'Código não encontrado' });
    }

    if (row.attempts >= MAX_ATTEMPTS) {
      return res.status(429).json({ status: 'bloqueado', erro: 'Código bloqueado por excesso de tentativas' });
    }

    const now = Date.now();
    if (row.status === 'consumido') {
      return res.status(410).json({ status: 'consumido', erro: 'Este código já foi utilizado' });
    }

    if (row.status === 'pendente' && row.expires_at < now) {
      await db.runAsync("UPDATE pairing_codes SET status = 'expirado' WHERE code = ?", [code]);
      return res.status(410).json({ status: 'expirado', erro: 'Código expirado. Gere um novo código.' });
    }

    if (row.status === 'pareado' && row.tv_id && row.device_token) {
      // Uso único: marca como consumido após entregar o token ao dispositivo
      await db.runAsync("UPDATE pairing_codes SET status = 'consumido' WHERE code = ?", [code]);
      const tv = await db.getAsync('SELECT id, nome, cidade, estado, orientacao, resolucao FROM tvs WHERE id = ?', [row.tv_id]);
      return res.json({
        status: 'pareado',
        tv_id: row.tv_id,
        device_token: row.device_token,
        tv: tv || null,
      });
    }

    res.json({
      status: row.status,
      expires_at: row.expires_at,
      remaining_seconds: Math.max(0, Math.floor((row.expires_at - now) / 1000)),
    });
  } catch (err) {
    console.error('Erro pairing/status:', err);
    res.status(500).json({ erro: 'Erro ao consultar pareamento' });
  }
});

/* =========================
   POST /api/pairing/claim (Autenticado - Painel Admin)
   Administrador informa o código de 6 dígitos da TV para vincular
========================= */
router.post('/claim', autenticar, async (req, res) => {
  const code = String(req.body?.code || '').replace(/\D/g, '').slice(0, 6);
  const { tv_id, nome, cidade, estado, regiao, noticias_escopo, empresa_id, campanha_id, orientacao, resolucao } = req.body || {};

  if (code.length !== 6) {
    return res.status(400).json({ erro: 'Informe um código válido de 6 dígitos' });
  }

  try {
    const row = await db.getAsync('SELECT * FROM pairing_codes WHERE code = ?', [code]);
    if (!row) {
      return res.status(404).json({ erro: 'Código de pareamento não encontrado' });
    }

    if (row.status !== 'pendente') {
      return res.status(409).json({ erro: `Código não está mais disponível (status: ${row.status})` });
    }

    const now = Date.now();
    if (row.expires_at < now) {
      await db.runAsync("UPDATE pairing_codes SET status = 'expirado' WHERE code = ?", [code]);
      return res.status(410).json({ erro: 'Código expirado. Peça um novo código na tela.' });
    }

    const deviceInfo = row.info_json ? JSON.parse(row.info_json) : {};
    const deviceToken = gerarDeviceToken();
    let targetTvId = tv_id;

    if (targetTvId) {
      const existingTv = await db.getAsync('SELECT * FROM tvs WHERE id = ?', [targetTvId]);
      if (!existingTv) {
        return res.status(404).json({ erro: 'Tela selecionada não encontrada' });
      }
      if (!podeAcessarEmpresa(req, existingTv.empresa_id)) {
        return res.status(403).json({ erro: 'Sem permissão para vincular esta tela' });
      }

      await db.runAsync(
        `UPDATE tvs
         SET device_token = ?, token_revogado = 0, status_player = 'sincronizando',
             ip_observado = COALESCE(?, ip_observado),
             versao_android = COALESCE(?, versao_android),
             versao_player = COALESCE(?, versao_player),
             navegador = COALESCE(?, navegador)
         WHERE id = ?`,
        [deviceToken, deviceInfo.ip, deviceInfo.versao_android, deviceInfo.versao_player, deviceInfo.navegador, targetTvId]
      );
    } else {
      if (!nome || !String(nome).trim()) {
        return res.status(400).json({ erro: 'Informe o nome da nova tela ou selecione uma tela existente' });
      }
      const targetEmpresa =
        req.usuario.role === 'super_admin'
          ? empresa_id || req.usuario.empresa_id
          : req.usuario.empresa_id;

      if (!targetEmpresa) {
        return res.status(400).json({ erro: 'Empresa é obrigatória para criar a tela' });
      }

      targetTvId = uuidv4();
      const pin = String(crypto.randomInt(100000, 999999));
      const ufFinal = estado ? String(estado).trim().toUpperCase().slice(0, 2) : null;
      const tzFinal = getDefaultTimezoneForUf(ufFinal);

      await db.runAsync(
        `INSERT INTO tvs (
          id, empresa_id, nome, cidade, estado, regiao, noticias_escopo, timezone,
          pin, device_token, token_revogado,
          orientacao, resolucao, status_player, ip_observado, versao_android, versao_player, navegador,
          noticias_frequencia, clima_frequencia, noticias_duracao, clima_duracao
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, 'sincronizando', ?, ?, ?, ?, 2, 4, 10, 9)`,
        [
          targetTvId,
          targetEmpresa,
          String(nome).trim(),
          cidade ? String(cidade).trim() : null,
          ufFinal,
          regiao ? String(regiao).trim() : null,
          noticias_escopo || 'auto',
          tzFinal,
          pin,
          deviceToken,
          orientacao || deviceInfo.orientacao || 'horizontal',
          resolucao || deviceInfo.resolucao || '1920x1080',
          deviceInfo.ip || null,
          deviceInfo.versao_android || null,
          deviceInfo.versao_player || null,
          deviceInfo.navegador || null,
        ]
      );
    }

    // Vincular campanha opcional imediatamente
    if (campanha_id) {
      const camp = await db.getAsync('SELECT id, empresa_id FROM campanhas WHERE id = ?', [campanha_id]);
      if (camp && podeAcessarEmpresa(req, camp.empresa_id)) {
        await db.runAsync(
          'INSERT OR IGNORE INTO campanha_tvs (campanha_id, tv_id) VALUES (?, ?)',
          [campanha_id, targetTvId]
        );
      }
    }

    await db.runAsync(
      `UPDATE pairing_codes
       SET status = 'pareado', tv_id = ?, device_token = ?, claimed_at = ?
       WHERE code = ?`,
      [targetTvId, deviceToken, now, code]
    );

    registrarAuditoria(db, req, 'parear_tela_codigo', 'tv', targetTvId, { code, campanha_id: campanha_id || null });

    const tvFinal = await db.getAsync('SELECT * FROM tvs WHERE id = ?', [targetTvId]);
    res.json({
      sucesso: true,
      mensagem: 'Tela vinculada com sucesso! A reprodução iniciará automaticamente.',
      tv: tvFinal,
    });
  } catch (err) {
    console.error('Erro pairing/claim:', err);
    res.status(500).json({ erro: 'Erro ao vincular dispositivo' });
  }
});

module.exports = router;
