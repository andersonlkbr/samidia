const express = require('express');
const db = require('../database');
const { autenticarDispositivo } = require('../middleware/auth');
const { getClientIp } = require('../middleware/security');

const router = express.Router();

/* =========================
   POST /api/ping/:tvId
   Heartbeat periódico + telemetria do dispositivo + entrega de comandos pendentes
========================= */
router.post('/:tvId', autenticarDispositivo, async (req, res) => {
  const { tvId } = req.params;
  const now = Date.now();
  const ip = getClientIp(req);
  const b = req.body || {};

  try {
    const updates = ['ultimo_ping = ?', 'ip_observado = ?'];
    const params = [now, ip];

    if (b.status_player !== undefined) {
      updates.push('status_player = ?');
      params.push(String(b.status_player).slice(0, 32));
    }
    if (b.versao_android !== undefined) {
      updates.push('versao_android = ?');
      params.push(String(b.versao_android).slice(0, 64));
    }
    if (b.versao_player !== undefined) {
      updates.push('versao_player = ?');
      params.push(String(b.versao_player).slice(0, 32));
    }
    if (b.navegador !== undefined) {
      updates.push('navegador = ?');
      params.push(String(b.navegador).slice(0, 160));
    }
    if (b.resolucao !== undefined) {
      // Salva a resolução física reportada pelo dispositivo SEM sobrescrever a resolução configurada no painel
      updates.push('resolucao_detectada = ?');
      params.push(String(b.resolucao).slice(0, 32));
    }
    if (b.orientacao !== undefined && (b.orientacao === 'horizontal' || b.orientacao === 'vertical')) {
      // Só atualiza se o dispositivo reportou explicitamente sem sobrescrever config forçada
      // Mantemos separado em diagnostico_json se necessário
    }
    if (b.armazenamento_livre !== undefined && !Number.isNaN(Number(b.armazenamento_livre))) {
      updates.push('armazenamento_livre = ?');
      params.push(Math.round(Number(b.armazenamento_livre)));
    }
    if (b.armazenamento_total !== undefined && !Number.isNaN(Number(b.armazenamento_total))) {
      updates.push('armazenamento_total = ?');
      params.push(Math.round(Number(b.armazenamento_total)));
    }
    if (b.playlist_ativa !== undefined) {
      updates.push('playlist_ativa = ?');
      params.push(String(b.playlist_ativa).slice(0, 128));
    }
    if (b.midia_atual !== undefined) {
      updates.push('midia_atual = ?');
      params.push(String(b.midia_atual).slice(0, 200));
    }
    if (b.progresso_sync !== undefined && !Number.isNaN(Number(b.progresso_sync))) {
      updates.push('progresso_sync = ?');
      params.push(Math.max(0, Math.min(100, Math.round(Number(b.progresso_sync)))));
    }
    if (b.ultimo_erro !== undefined) {
      updates.push('ultimo_erro = ?');
      params.push(b.ultimo_erro ? String(b.ultimo_erro).slice(0, 500) : null);
    }
    if (b.uptime_segundos !== undefined && !Number.isNaN(Number(b.uptime_segundos))) {
      updates.push('uptime_segundos = ?');
      params.push(Math.max(0, Math.round(Number(b.uptime_segundos))));
    }
    if (b.diagnostico !== undefined && typeof b.diagnostico === 'object') {
      updates.push('diagnostico_json = ?');
      params.push(JSON.stringify(b.diagnostico).slice(0, 4000));
    }

    params.push(tvId);
    await db.runAsync(`UPDATE tvs SET ${updates.join(', ')} WHERE id = ?`, params);

    // Buscar comandos pendentes para entrega via polling HTTP
    const pendentes = await db.allAsync(
      `SELECT id, tipo, payload_json, criado_em
       FROM comandos_tv
       WHERE tv_id = ? AND status = 'pendente'
       ORDER BY criado_em ASC
       LIMIT 10`,
      [tvId]
    );

    if (pendentes.length > 0) {
      const ids = pendentes.map((c) => c.id);
      const placeholders = ids.map(() => '?').join(',');
      await db.runAsync(
        `UPDATE comandos_tv SET status = 'entregue', entregue_em = ? WHERE id IN (${placeholders})`,
        [now, ...ids]
      );
    }

    res.json({
      ok: true,
      server_time: now,
      comandos: pendentes.map((c) => ({
        id: c.id,
        tipo: c.tipo,
        payload: c.payload_json ? safeParse(c.payload_json) : null,
        criado_em: c.criado_em,
      })),
    });
  } catch (err) {
    console.error('Erro ping:', err);
    res.status(500).json({ ok: false, erro: 'Erro no heartbeat' });
  }
});

function safeParse(s) {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
}

module.exports = router;
