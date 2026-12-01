const express = require('express');
const db = require('../database');
const { autenticar, autenticarDispositivo, getEmpresaId, podeAcessarEmpresa } = require('../middleware/auth');

const router = express.Router();

/* ===============================
   POST /api/relatorio — Registrar exibição (unitário ou lote offline)
   Autenticado pelo dispositivo (X-Device-Token ou modo legado)
================================ */
router.post('/', autenticarDispositivo, async (req, res) => {
  const body = req.body || {};
  const eventos = Array.isArray(body.eventos) ? body.eventos : [body];

  if (eventos.length === 0) {
    return res.status(400).json({ erro: 'Nenhum evento informado' });
  }

  let inseridos = 0;
  let duplicados = 0;

  try {
    const tvEmpresaId = req.tv?.empresa_id || null;

    await db.withTransaction(async () => {
      for (const ev of eventos.slice(0, 200)) {
        const tvId = req.tv.id;
        const tipo = ev.tipo || 'imagem';
        const midiaId = ev.midia_id || null;
        let campanhaId = ev.campanha_id || null;

        if (!campanhaId && midiaId && midiaId !== 'fallback') {
          const m = await db.getAsync('SELECT campanha_id FROM midias WHERE id = ?', [midiaId]);
          if (m) campanhaId = m.campanha_id;
        }

        const inicio = Number(ev.inicio) || Date.now();
        const duracao = Math.max(0, Math.round(Number(ev.duracao) || 0));
        const fim = Number(ev.fim) || inicio + duracao * 1000;
        const erro = ev.erro ? String(ev.erro).slice(0, 300) : null;
        // Nunca contabiliza como concluída se houve erro ou marcação explícita de interrupção
        const concluida = erro ? 0 : ev.concluida === false || ev.concluida === 0 ? 0 : 1;
        const eventoId = ev.evento_id ? String(ev.evento_id).slice(0, 100) : null;

        const r = await db.runAsync(
          `INSERT OR IGNORE INTO relatorios
           (tv_id, campanha_id, empresa_id, midia_id, tipo, inicio, fim, duracao, concluida, erro, evento_id)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [tvId, campanhaId, tvEmpresaId, midiaId, tipo, inicio, fim, duracao, concluida, erro, eventoId]
        );
        if (r.changes > 0) inseridos++;
        else duplicados++;
      }
    });

    res.json({ ok: true, inseridos, duplicados });
  } catch (err) {
    console.error('Erro salvar relatório PoP:', err);
    res.status(500).json({ erro: 'Erro ao registrar Proof of Play' });
  }
});

/* ===============================
   Helper de filtro compartilhado (GET / e Export CSV)
================================ */
function buildReportFilters(req) {
  const empresaId = getEmpresaId(req);
  const { tv_id, campanha_id, midia_id, anunciante, data_inicio, data_fim, concluida } = req.query;

  const where = ['1=1'];
  const params = [];

  if (empresaId) {
    where.push('(r.empresa_id = ? OR t.empresa_id = ?)');
    params.push(empresaId, empresaId);
  }
  if (tv_id) {
    where.push('r.tv_id = ?');
    params.push(tv_id);
  }
  if (campanha_id) {
    where.push('r.campanha_id = ?');
    params.push(campanha_id);
  }
  if (midia_id) {
    where.push('r.midia_id = ?');
    params.push(midia_id);
  }
  if (anunciante) {
    where.push('c.anunciante LIKE ?');
    params.push(`%${anunciante}%`);
  }
  if (data_inicio) {
    const ts = new Date(`${data_inicio}T00:00:00`).getTime();
    if (!Number.isNaN(ts)) {
      where.push('r.inicio >= ?');
      params.push(ts);
    }
  }
  if (data_fim) {
    const ts = new Date(`${data_fim}T23:59:59.999`).getTime();
    if (!Number.isNaN(ts)) {
      where.push('r.inicio <= ?');
      params.push(ts);
    }
  }
  if (concluida === '1' || concluida === '0') {
    where.push('COALESCE(r.concluida, 1) = ?');
    params.push(Number(concluida));
  }

  return { whereSql: where.join(' AND '), params };
}

/* ===============================
   GET /api/relatorio — Consulta completa com filtros e paginação
================================ */
router.get('/', autenticar, async (req, res) => {
  try {
    const { whereSql, params } = buildReportFilters(req);
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(200, Math.max(10, parseInt(req.query.limit, 10) || 50));
    const offset = (page - 1) * limit;

    const baseJoin = `
      FROM relatorios r
      LEFT JOIN tvs t ON r.tv_id = t.id
      LEFT JOIN campanhas c ON r.campanha_id = c.id
      LEFT JOIN midias m ON r.midia_id = m.id
      LEFT JOIN empresas e ON COALESCE(r.empresa_id, t.empresa_id) = e.id
      WHERE ${whereSql}
    `;

    const [resumoRow, countRow, itens] = await Promise.all([
      db.getAsync(
        `SELECT
           COUNT(*) as totalExibicoes,
           SUM(CASE WHEN COALESCE(r.concluida, 1) = 1 THEN 1 ELSE 0 END) as concluidas,
           SUM(CASE WHEN COALESCE(r.concluida, 1) = 0 THEN 1 ELSE 0 END) as interrompidas,
           SUM(CASE WHEN r.erro IS NOT NULL THEN 1 ELSE 0 END) as erros,
           SUM(CASE WHEN r.tipo = 'imagem' THEN COALESCE(r.duracao, 0) ELSE 0 END) as tempoImagens,
           SUM(CASE WHEN r.tipo = 'video' THEN COALESCE(r.duracao, 0) ELSE 0 END) as tempoVideos,
           SUM(COALESCE(r.duracao, 0)) as tempoTotal
         ${baseJoin}`,
        params
      ),
      db.getAsync(`SELECT COUNT(*) as total ${baseJoin}`, params),
      db.allAsync(
        `SELECT r.id, r.tv_id, t.nome as tv_nome, r.campanha_id, c.nome as campanha_nome,
                c.anunciante, e.nome as empresa_nome, r.midia_id,
                COALESCE(m.nome, m.url) as midia_nome, m.url as midia_url,
                r.tipo, r.inicio, r.fim, r.duracao, COALESCE(r.concluida, 1) as concluida, r.erro
         ${baseJoin}
         ORDER BY r.inicio DESC
         LIMIT ? OFFSET ?`,
        [...params, limit, offset]
      ),
    ]);

    res.json({
      resumo: {
        totalExibicoes: resumoRow?.totalExibicoes || 0,
        concluidas: resumoRow?.concluidas || 0,
        interrompidas: resumoRow?.interrompidas || 0,
        erros: resumoRow?.erros || 0,
        tempoImagens: resumoRow?.tempoImagens || 0,
        tempoVideos: resumoRow?.tempoVideos || 0,
        tempoTotal: resumoRow?.tempoTotal || 0,
      },
      itens,
      paginacao: {
        page,
        limit,
        total: countRow?.total || 0,
        pages: Math.ceil((countRow?.total || 0) / limit),
      },
    });
  } catch (err) {
    console.error('Erro listar relatórios:', err);
    res.status(500).json({ erro: 'Erro ao carregar relatórios' });
  }
});

/* ===============================
   GET /api/relatorio/export/csv — Exportação CSV Proof-of-Play
================================ */
function escapeCsv(val) {
  let s = val === null || val === undefined ? '' : String(val);
  // Prevenção contra CSV Formula Injection
  if (/^[=+\-@]/.test(s)) s = `'${s}`;
  if (s.includes('"') || s.includes(';') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

router.get('/export/csv', autenticar, async (req, res) => {
  try {
    const { whereSql, params } = buildReportFilters(req);
    const rows = await db.allAsync(
      `SELECT r.inicio, r.fim, e.nome as empresa, c.anunciante, c.nome as campanha,
              t.nome as tela, COALESCE(m.nome, m.url, r.midia_id) as midia,
              r.tipo, r.duracao, COALESCE(r.concluida, 1) as concluida, r.erro
       FROM relatorios r
       LEFT JOIN tvs t ON r.tv_id = t.id
       LEFT JOIN campanhas c ON r.campanha_id = c.id
       LEFT JOIN midias m ON r.midia_id = m.id
       LEFT JOIN empresas e ON COALESCE(r.empresa_id, t.empresa_id) = e.id
       WHERE ${whereSql}
       ORDER BY r.inicio DESC
       LIMIT 10000`,
      params
    );

    const header = [
      'Inicio',
      'Fim',
      'Cliente',
      'Anunciante',
      'Campanha',
      'Tela',
      'Midia',
      'Tipo',
      'Duracao(s)',
      'Status',
      'Erro',
    ].join(';');

    const lines = rows.map((r) =>
      [
        r.inicio ? new Date(r.inicio).toISOString() : '',
        r.fim ? new Date(r.fim).toISOString() : '',
        r.empresa || '',
        r.anunciante || '',
        r.campanha || '',
        r.tela || '',
        r.midia || '',
        r.tipo || '',
        r.duracao || 0,
        r.concluida ? 'Concluida' : 'Interrompida',
        r.erro || '',
      ]
        .map(escapeCsv)
        .join(';')
    );

    const csv = '\uFEFF' + [header, ...lines].join('\r\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="samidia-proof-of-play-${Date.now()}.csv"`);
    res.send(csv);
  } catch (err) {
    console.error('Erro exportar CSV:', err);
    res.status(500).json({ erro: 'Erro ao exportar CSV' });
  }
});

/* ===============================
   GET /api/relatorio/:tvId — Resumo por TV (compatível com frontend)
================================ */
router.get('/:tvId', autenticar, async (req, res) => {
  try {
    const tv = await db.getAsync('SELECT id, empresa_id FROM tvs WHERE id = ?', [req.params.tvId]);
    if (!tv) return res.status(404).json({ erro: 'TV não encontrada' });
    if (!podeAcessarEmpresa(req, tv.empresa_id)) return res.status(403).json({ erro: 'Sem permissão' });

    const [porTipo, resumo] = await Promise.all([
      db.allAsync(
        `SELECT tipo, COUNT(*) as exibicoes, SUM(COALESCE(duracao, 0)) as tempo_total
         FROM relatorios WHERE tv_id = ? GROUP BY tipo`,
        [req.params.tvId]
      ),
      db.getAsync(
        `SELECT
           COUNT(*) as totalExibicoes,
           SUM(CASE WHEN COALESCE(concluida, 1) = 1 THEN 1 ELSE 0 END) as concluidas,
           SUM(CASE WHEN COALESCE(concluida, 1) = 0 THEN 1 ELSE 0 END) as interrompidas,
           SUM(CASE WHEN tipo = 'imagem' THEN COALESCE(duracao, 0) ELSE 0 END) as tempoImagens,
           SUM(CASE WHEN tipo = 'video' THEN COALESCE(duracao, 0) ELSE 0 END) as tempoVideos,
           SUM(COALESCE(duracao, 0)) as tempoTotal
         FROM relatorios WHERE tv_id = ?`,
        [req.params.tvId]
      ),
    ]);

    res.json({
      totalExibicoes: resumo?.totalExibicoes || 0,
      concluidas: resumo?.concluidas || 0,
      interrompidas: resumo?.interrompidas || 0,
      tempoImagens: resumo?.tempoImagens || 0,
      tempoVideos: resumo?.tempoVideos || 0,
      tempoTotal: resumo?.tempoTotal || 0,
      porTipo,
    });
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

/* ===============================
   GET /api/relatorio/:tvId/midias — Detalhe por mídia da TV
================================ */
router.get('/:tvId/midias', autenticar, async (req, res) => {
  try {
    const tv = await db.getAsync('SELECT id, empresa_id FROM tvs WHERE id = ?', [req.params.tvId]);
    if (!tv) return res.status(404).json({ erro: 'TV não encontrada' });
    if (!podeAcessarEmpresa(req, tv.empresa_id)) return res.status(403).json({ erro: 'Sem permissão' });

    const rows = await db.allAsync(
      `SELECT
         COALESCE(m.id, r.midia_id) as id,
         COALESCE(m.nome, m.url, r.midia_id) as nome,
         COALESCE(m.tipo, r.tipo) as tipo,
         m.url,
         COUNT(r.id) as exibicoes,
         SUM(CASE WHEN COALESCE(r.concluida, 1) = 1 THEN 1 ELSE 0 END) as concluidas,
         SUM(COALESCE(r.duracao, 0)) as tempo_total,
         SUM(COALESCE(r.duracao, 0)) as tempoTotal
       FROM relatorios r
       LEFT JOIN midias m ON m.id = r.midia_id
       WHERE r.tv_id = ?
       GROUP BY COALESCE(m.id, r.midia_id)
       ORDER BY exibicoes DESC`,
      [req.params.tvId]
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

module.exports = router;
