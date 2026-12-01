const express = require('express');
const fs = require('fs');
const path = require('path');
const db = require('../database');
const { getEmpresaId } = require('../middleware/auth');
const { detectTools } = require('../services/mediaQueue');

const router = express.Router();

function getFolderSizeBytes(dirPath) {
  let total = 0;
  try {
    if (!fs.existsSync(dirPath)) return 0;
    const entries = fs.readdirSync(dirPath, { withFileTypes: true });
    for (const entry of entries) {
      const full = path.join(dirPath, entry.name);
      if (entry.isDirectory()) total += getFolderSizeBytes(full);
      else if (entry.isFile()) total += fs.statSync(full).size;
    }
  } catch (_) {}
  return total;
}

/* =========================
   GET /api/dashboard — Indicadores reais em tempo real
========================= */
router.get('/', async (req, res) => {
  const empresaId = getEmpresaId(req);
  const agora = Date.now();
  const inicioHoje = new Date();
  inicioHoje.setHours(0, 0, 0, 0);
  const inicio7Dias = inicioHoje.getTime() - 6 * 24 * 60 * 60 * 1000;

  try {
    const filtroEmpresa = empresaId ? 'WHERE empresa_id = ?' : '';
    const paramsEmpresa = empresaId ? [empresaId] : [];

    // 1. TVs e classificação real de status
    const tvs = await db.allAsync(
      `SELECT id, nome, ultimo_ping, heartbeat_interval, status_player, progresso_sync, ultimo_erro
       FROM tvs ${filtroEmpresa}`,
      paramsEmpresa
    );

    let online = 0;
    let offline = 0;
    let tvsComErro = 0;
    let tvsSincronizando = 0;
    let tvsAguardando = 0;

    for (const t of tvs) {
      const limite = Math.max((t.heartbeat_interval || 30) * 2.5 * 1000, 75000);
      const isOnline = Boolean(t.ultimo_ping && agora - t.ultimo_ping < limite);
      if (!t.ultimo_ping) {
        tvsAguardando++;
        offline++;
      } else if (isOnline) {
        online++;
        if (t.ultimo_erro || t.status_player === 'erro') tvsComErro++;
        if (t.status_player === 'sincronizando' || (t.progresso_sync !== null && t.progresso_sync < 100)) {
          tvsSincronizando++;
        }
      } else {
        offline++;
      }
    }

    // 2. Campanhas & Playlists
    const [campAtivas, campTotal, midiasAtivas, midiasBytesDb, totalEmpresas] = await Promise.all([
      db.getAsync(
        `SELECT COUNT(*) as total FROM campanhas WHERE ativo = 1 ${empresaId ? 'AND empresa_id = ?' : ''}`,
        paramsEmpresa
      ),
      db.getAsync(`SELECT COUNT(*) as total FROM campanhas ${filtroEmpresa}`, paramsEmpresa),
      db.getAsync(
        empresaId
          ? `SELECT COUNT(DISTINCT m.id) as total FROM midias m LEFT JOIN campanhas c ON m.campanha_id = c.id WHERE m.ativo = 1 AND (m.empresa_id = ? OR c.empresa_id = ?)`
          : 'SELECT COUNT(*) as total FROM midias WHERE ativo = 1',
        empresaId ? [empresaId, empresaId] : []
      ),
      db.getAsync(
        empresaId
          ? `SELECT COALESCE(SUM(m.tamanho_bytes), 0) as total FROM midias m LEFT JOIN campanhas c ON m.campanha_id = c.id WHERE m.empresa_id = ? OR c.empresa_id = ?`
          : 'SELECT COALESCE(SUM(tamanho_bytes), 0) as total FROM midias',
        empresaId ? [empresaId, empresaId] : []
      ),
      db.getAsync('SELECT COUNT(*) as total FROM empresas'),
    ]);

    // 3. Armazenamento real (disco local + registros em DB)
    const uploadsDiskBytes = getFolderSizeBytes(path.join(__dirname, '../../public/uploads'));
    const espacoUsadoBytes = empresaId
      ? midiasBytesDb?.total || 0
      : Math.max(uploadsDiskBytes, midiasBytesDb?.total || 0);

    // 4. Exibições (Proof-of-Play)
    const joinRel = empresaId ? 'INNER JOIN tvs t ON r.tv_id = t.id WHERE t.empresa_id = ?' : 'WHERE 1=1';
    const [exibTotal, exibHoje, errosHoje, ultimaAtiv, histRows, recentesPoP] = await Promise.all([
      db.getAsync(`SELECT COUNT(*) as total FROM relatorios r ${joinRel}`, paramsEmpresa),
      db.getAsync(
        `SELECT COUNT(*) as total FROM relatorios r ${joinRel} AND r.inicio >= ?`,
        [...paramsEmpresa, inicioHoje.getTime()]
      ),
      db.getAsync(
        `SELECT COUNT(*) as total FROM relatorios r ${joinRel} AND r.inicio >= ? AND (r.erro IS NOT NULL OR COALESCE(r.concluida, 1) = 0)`,
        [...paramsEmpresa, inicioHoje.getTime()]
      ),
      db.getAsync(`SELECT MAX(r.inicio) as ultima FROM relatorios r ${joinRel}`, paramsEmpresa),
      db.allAsync(
        `SELECT r.inicio, COALESCE(r.concluida, 1) as concluida
         FROM relatorios r ${joinRel} AND r.inicio >= ?`,
        [...paramsEmpresa, inicio7Dias]
      ),
      db.allAsync(
        `SELECT r.id, r.inicio, r.duracao, r.tipo, COALESCE(r.concluida, 1) as concluida, r.erro,
                t.nome as tv_nome, COALESCE(m.nome, m.url, r.midia_id) as midia_nome
         FROM relatorios r
         LEFT JOIN tvs t ON r.tv_id = t.id
         LEFT JOIN midias m ON r.midia_id = m.id
         ${empresaId ? 'WHERE t.empresa_id = ?' : ''}
         ORDER BY r.inicio DESC LIMIT 10`,
        paramsEmpresa
      ),
    ]);

    // Agrupar histórico dos últimos 7 dias
    const porDia = {};
    for (let i = 6; i >= 0; i--) {
      const d = new Date(inicioHoje.getTime() - i * 24 * 60 * 60 * 1000);
      const key = d.toISOString().slice(0, 10);
      porDia[key] = { data: key, exibicoes: 0, falhas: 0 };
    }
    for (const r of histRows) {
      const key = new Date(r.inicio).toISOString().slice(0, 10);
      if (porDia[key]) {
        porDia[key].exibicoes++;
        if (!r.concluida) porDia[key].falhas++;
      }
    }

    // 5. Últimas atividades (audit_logs)
    const ultimasAtividades = await db.allAsync(
      `SELECT a.id, a.acao, a.entidade, a.entidade_id, a.detalhes_json, a.criado_em, u.nome as usuario_nome
       FROM audit_logs a
       LEFT JOIN usuarios u ON a.usuario_id = u.id
       ${empresaId ? 'WHERE a.empresa_id = ?' : ''}
       ORDER BY a.criado_em DESC LIMIT 10`,
      paramsEmpresa
    );

    const tools = await detectTools();

    res.json({
      // Chaves normalizadas + aliases para compatibilidade total
      totalTVs: tvs.length,
      totalTvs: tvs.length,
      online,
      tvsOnline: online,
      offline,
      tvsOffline: offline,
      tvsComErro,
      tvsSincronizando,
      tvsAguardando,
      campanhasAtivas: campAtivas?.total || 0,
      totalCampanhas: campTotal?.total || 0,
      totalPlaylists: campTotal?.total || 0,
      midiasAtivas: midiasAtivas?.total || 0,
      espacoUsadoBytes,
      exibicoes: exibTotal?.total || 0,
      totalExibicoes: exibTotal?.total || 0,
      exibicoesHoje: exibHoje?.total || 0,
      errosReproducaoHoje: errosHoje?.total || 0,
      ultimaAtividade: ultimaAtiv?.ultima || null,
      totalEmpresas: totalEmpresas?.total || 0,
      ultimasAtividades,
      historicoReproducao: Object.values(porDia),
      reproducoesRecentes: recentesPoP,
      ffmpegDisponivel: tools.ffmpeg,
    });
  } catch (err) {
    console.error('Erro dashboard:', err);
    res.status(500).json({ erro: 'Erro ao carregar dashboard' });
  }
});

module.exports = router;
