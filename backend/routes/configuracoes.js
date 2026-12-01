const express = require('express');
const fs = require('fs');
const router = express.Router();
const db = require('../database');
const { apenasRole, getEmpresaId } = require('../middleware/auth');
const { registrarAuditoria } = require('../middleware/security');
const { getQueueStatus } = require('../services/mediaQueue');

/* =========================
   GET /api/configuracoes — Configurações gerais + status FFmpeg
========================= */
router.get('/', async (req, res) => {
  try {
    const row = await db.getAsync("SELECT valor_json, atualizado_em FROM configuracoes_sistema WHERE chave = 'geral'");
    const geral = row ? JSON.parse(row.valor_json) : {};
    const mediaQueue = await getQueueStatus();

    res.json({
      geral,
      atualizado_em: row?.atualizado_em || null,
      sistema: {
        versao: '3.0.0',
        node: process.version,
        uptime_segundos: Math.round(process.uptime()),
        memoria_mb: Math.round(process.memoryUsage().rss / 1048576),
        r2_configurado: Boolean(
          process.env.R2_ENDPOINT &&
            !process.env.R2_ENDPOINT.includes('xxxxxxxxxx') &&
            process.env.R2_BUCKET
        ),
        openweather_configurado: Boolean(process.env.OPENWEATHER_API_KEY),
        media_queue: mediaQueue,
      },
    });
  } catch (err) {
    console.error('Erro GET configuracoes:', err);
    res.status(500).json({ erro: 'Erro ao carregar configurações' });
  }
});

/* =========================
   PUT /api/configuracoes — Atualizar configurações gerais
========================= */
router.put('/', apenasRole('super_admin', 'admin'), async (req, res) => {
  const {
    rss_feeds,
    clima_cidade_padrao,
    clima_estado_padrao,
    contingencia_titulo,
    contingencia_subtitulo,
    heartbeat_padrao,
    sync_padrao,
  } = req.body || {};

  try {
    const row = await db.getAsync("SELECT valor_json FROM configuracoes_sistema WHERE chave = 'geral'");
    const atual = row ? JSON.parse(row.valor_json) : {};

    const novo = {
      ...atual,
      ...(Array.isArray(rss_feeds)
        ? { rss_feeds: rss_feeds.map((u) => String(u).trim()).filter((u) => /^https?:\/\//i.test(u)) }
        : {}),
      ...(clima_cidade_padrao !== undefined ? { clima_cidade_padrao: String(clima_cidade_padrao).trim() } : {}),
      ...(clima_estado_padrao !== undefined ? { clima_estado_padrao: String(clima_estado_padrao).trim().toUpperCase().slice(0, 2) } : {}),
      ...(contingencia_titulo !== undefined ? { contingencia_titulo: String(contingencia_titulo).trim() } : {}),
      ...(contingencia_subtitulo !== undefined ? { contingencia_subtitulo: String(contingencia_subtitulo).trim() } : {}),
      ...(heartbeat_padrao !== undefined ? { heartbeat_padrao: Math.max(10, Number(heartbeat_padrao) || 30) } : {}),
      ...(sync_padrao !== undefined ? { sync_padrao: Math.max(30, Number(sync_padrao) || 120) } : {}),
    };

    await db.runAsync(
      `INSERT INTO configuracoes_sistema (chave, valor_json, atualizado_em)
       VALUES ('geral', ?, ?)
       ON CONFLICT(chave) DO UPDATE SET valor_json = excluded.valor_json, atualizado_em = excluded.atualizado_em`,
      [JSON.stringify(novo), Date.now()]
    );

    registrarAuditoria(db, req, 'atualizar_configuracoes_sistema', 'sistema', 'geral');
    res.json({ sucesso: true, geral: novo });
  } catch (err) {
    console.error('Erro PUT configuracoes:', err);
    res.status(500).json({ erro: 'Erro ao salvar configurações' });
  }
});

/* =========================
   GET /api/configuracoes/auditoria — Logs de auditoria
========================= */
router.get('/auditoria', apenasRole('super_admin', 'admin'), async (req, res) => {
  try {
    const empresaId = getEmpresaId(req);
    const limit = Math.min(200, Math.max(10, parseInt(req.query.limit, 10) || 50));
    const rows = await db.allAsync(
      `SELECT a.*, u.nome as usuario_nome, u.email as usuario_email
       FROM audit_logs a
       LEFT JOIN usuarios u ON a.usuario_id = u.id
       ${empresaId ? 'WHERE a.empresa_id = ?' : ''}
       ORDER BY a.criado_em DESC LIMIT ?`,
      empresaId ? [empresaId, limit] : [limit]
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ erro: 'Erro ao carregar auditoria' });
  }
});

/* =========================
   GET /api/configuracoes/backup — Backup do SQLite (super_admin)
========================= */
router.get('/backup', apenasRole('super_admin'), async (req, res) => {
  try {
    // Força flush do WAL antes de baixar
    await db.runAsync('PRAGMA wal_checkpoint(TRUNCATE)');
    if (!fs.existsSync(db.dbPath)) {
      return res.status(404).json({ erro: 'Arquivo de banco de dados não encontrado' });
    }
    registrarAuditoria(db, req, 'download_backup_db', 'sistema', 'database');
    res.setHeader('Content-Type', 'application/x-sqlite3');
    res.setHeader('Content-Disposition', `attachment; filename="samidia-backup-${new Date().toISOString().slice(0, 10)}.sqlite"`);
    fs.createReadStream(db.dbPath).pipe(res);
  } catch (err) {
    console.error('Erro backup:', err);
    res.status(500).json({ erro: 'Erro ao gerar backup' });
  }
});

module.exports = router;
