const express = require('express');
const router = express.Router();
const { v4: uuidv4 } = require('uuid');
const db = require('../database');
const { getEmpresaId, podeAcessarEmpresa } = require('../middleware/auth');
const { registrarAuditoria } = require('../middleware/security');
const { deleteFromR2 } = require('../utils/uploadR2');

/* =========================
   GET / — Listar campanhas (com contadores e isolamento por empresa)
========================= */
router.get('/', async (req, res) => {
  try {
    const empresaId = getEmpresaId(req);
    let sql = `
      SELECT c.*,
             e.nome as empresa_nome,
             (SELECT COUNT(*) FROM midias m WHERE m.campanha_id = c.id) as midias_count,
             (SELECT COUNT(*) FROM campanha_tvs ct WHERE ct.campanha_id = c.id) as tvs_count
      FROM campanhas c
      LEFT JOIN empresas e ON c.empresa_id = e.id
    `;
    const params = [];
    if (empresaId) {
      sql += ' WHERE c.empresa_id = ?';
      params.push(empresaId);
    }
    sql += ' ORDER BY c.emergencial DESC, c.prioridade DESC, c.criado_em DESC';

    const rows = await db.allAsync(sql, params);
    res.json(rows);
  } catch (err) {
    console.error('Erro listar campanhas:', err);
    res.status(500).json({ erro: 'Erro ao listar campanhas' });
  }
});

/* =========================
   GET /:id — Detalhes da campanha
========================= */
router.get('/:id', async (req, res) => {
  try {
    const campanha = await db.getAsync(
      `SELECT c.*, e.nome as empresa_nome
       FROM campanhas c
       LEFT JOIN empresas e ON c.empresa_id = e.id
       WHERE c.id = ?`,
      [req.params.id]
    );
    if (!campanha) return res.status(404).json({ erro: 'Campanha não encontrada' });
    if (!podeAcessarEmpresa(req, campanha.empresa_id)) {
      return res.status(403).json({ erro: 'Sem permissão para acessar esta campanha' });
    }

    const tvs = await db.allAsync(
      'SELECT t.* FROM tvs t JOIN campanha_tvs ct ON t.id = ct.tv_id WHERE ct.campanha_id = ?',
      [campanha.id]
    );
    const countRow = await db.getAsync('SELECT COUNT(*) as count FROM midias WHERE campanha_id = ?', [campanha.id]);

    res.json({
      ...campanha,
      tvs,
      midias_count: countRow ? countRow.count : 0,
    });
  } catch (err) {
    console.error('Erro buscar campanha:', err);
    res.status(500).json({ erro: 'Erro ao buscar campanha' });
  }
});

/* =========================
   POST / — Criar campanha
========================= */
router.post('/', async (req, res) => {
  const {
    nome,
    descricao,
    empresa_id,
    prioridade,
    emergencial,
    contingencia,
    modo_reproducao,
    data_inicio,
    data_fim,
    hora_inicio,
    hora_fim,
    dias_semana,
    anunciante,
  } = req.body || {};

  const targetEmpresa =
    req.usuario.role === 'super_admin'
      ? empresa_id || req.usuario.empresa_id
      : req.usuario.empresa_id;

  if (!nome || !String(nome).trim() || !targetEmpresa) {
    return res.status(400).json({ erro: 'Nome e empresa são obrigatórios', error: 'Nome e empresa são obrigatórios' });
  }

  try {
    const id = uuidv4();
    const criado_em = Date.now();
    const modo = modo_reproducao === 'aleatorio' ? 'aleatorio' : 'sequencial';

    await db.runAsync(
      `INSERT INTO campanhas (
        id, empresa_id, nome, descricao, ativo, criado_em,
        prioridade, emergencial, contingencia, modo_reproducao,
        data_inicio, data_fim, hora_inicio, hora_fim, dias_semana, anunciante
      ) VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        targetEmpresa,
        String(nome).trim(),
        descricao || '',
        criado_em,
        Number.isFinite(Number(prioridade)) ? Number(prioridade) : 10,
        emergencial ? 1 : 0,
        contingencia ? 1 : 0,
        modo,
        data_inicio || null,
        data_fim || null,
        hora_inicio || null,
        hora_fim || null,
        dias_semana || null,
        anunciante || null,
      ]
    );

    registrarAuditoria(db, req, 'criar_campanha', 'campanha', id, { nome });
    const created = await db.getAsync('SELECT * FROM campanhas WHERE id = ?', [id]);
    res.status(201).json(created);
  } catch (err) {
    console.error('Erro criar campanha:', err);
    res.status(500).json({ erro: 'Erro ao criar campanha' });
  }
});

/* =========================
   PUT /:id — Atualizar campanha
========================= */
router.put('/:id', async (req, res) => {
  const { id } = req.params;
  try {
    const campanha = await db.getAsync('SELECT * FROM campanhas WHERE id = ?', [id]);
    if (!campanha) return res.status(404).json({ erro: 'Campanha não encontrada' });
    if (!podeAcessarEmpresa(req, campanha.empresa_id)) {
      return res.status(403).json({ erro: 'Sem permissão para editar esta campanha' });
    }

    const allowed = [
      'nome',
      'descricao',
      'ativo',
      'prioridade',
      'emergencial',
      'contingencia',
      'modo_reproducao',
      'data_inicio',
      'data_fim',
      'hora_inicio',
      'hora_fim',
      'dias_semana',
      'anunciante',
    ];

    const updates = [];
    const params = [];
    for (const k of allowed) {
      if (req.body[k] !== undefined) {
        updates.push(`${k} = ?`);
        let v = req.body[k];
        if (['ativo', 'emergencial', 'contingencia'].includes(k)) v = v ? 1 : 0;
        else if (k === 'prioridade') v = Number(v) || 10;
        else if (['data_inicio', 'data_fim', 'hora_inicio', 'hora_fim', 'dias_semana', 'anunciante'].includes(k)) {
          v = v || null;
        }
        params.push(v);
      }
    }

    if (updates.length === 0) {
      return res.status(400).json({ erro: 'Nenhum campo para atualizar' });
    }

    params.push(id);
    await db.runAsync(`UPDATE campanhas SET ${updates.join(', ')} WHERE id = ?`, params);
    registrarAuditoria(db, req, 'atualizar_campanha', 'campanha', id);
    res.json({ sucesso: true, message: 'Campanha atualizada com sucesso' });
  } catch (err) {
    console.error('Erro atualizar campanha:', err);
    res.status(500).json({ erro: 'Erro ao atualizar campanha' });
  }
});

/* =========================
   POST /:id/duplicar — Duplicar campanha/playlist
========================= */
router.post('/:id/duplicar', async (req, res) => {
  const { id } = req.params;
  try {
    const orig = await db.getAsync('SELECT * FROM campanhas WHERE id = ?', [id]);
    if (!orig) return res.status(404).json({ erro: 'Campanha não encontrada' });
    if (!podeAcessarEmpresa(req, orig.empresa_id)) {
      return res.status(403).json({ erro: 'Sem permissão para duplicar esta campanha' });
    }

    const novoId = uuidv4();
    const novoNome = req.body?.nome || `${orig.nome} (Cópia)`;
    const now = Date.now();

    await db.withTransaction(async () => {
      await db.runAsync(
        `INSERT INTO campanhas (
          id, empresa_id, nome, descricao, ativo, criado_em,
          prioridade, emergencial, contingencia, modo_reproducao,
          data_inicio, data_fim, hora_inicio, hora_fim, dias_semana, anunciante
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          novoId,
          orig.empresa_id,
          novoNome,
          orig.descricao,
          orig.ativo,
          now,
          orig.prioridade,
          0, // Cópia não começa como emergencial por segurança
          orig.contingencia,
          orig.modo_reproducao,
          orig.data_inicio,
          orig.data_fim,
          orig.hora_inicio,
          orig.hora_fim,
          orig.dias_semana,
          orig.anunciante,
        ]
      );

      const midiasOrig = await db.allAsync('SELECT * FROM midias WHERE campanha_id = ? ORDER BY ordem ASC', [id]);
      for (const m of midiasOrig) {
        await db.runAsync(
          `INSERT INTO midias (
            id, campanha_id, empresa_id, nome, tipo, url, conteudo_texto, duracao, regiao,
            ativo, ordem, data_inicio, data_fim, hora_inicio, hora_fim, dias_semana,
            tamanho_bytes, sha256, thumbnail_url, mime_type, largura, altura,
            codec_video, status_processamento, variantes_json, criado_em
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            uuidv4(),
            novoId,
            m.empresa_id || orig.empresa_id,
            m.nome,
            m.tipo,
            m.url,
            m.conteudo_texto,
            m.duracao,
            m.regiao,
            m.ativo,
            m.ordem,
            m.data_inicio,
            m.data_fim,
            m.hora_inicio,
            m.hora_fim,
            m.dias_semana,
            m.tamanho_bytes,
            m.sha256,
            m.thumbnail_url,
            m.mime_type,
            m.largura,
            m.altura,
            m.codec_video,
            m.status_processamento,
            m.variantes_json,
            now,
          ]
        );
      }
    });

    registrarAuditoria(db, req, 'duplicar_campanha', 'campanha', novoId, { origem: id });
    const duplicada = await db.getAsync('SELECT * FROM campanhas WHERE id = ?', [novoId]);
    res.status(201).json(duplicada);
  } catch (err) {
    console.error('Erro duplicar campanha:', err);
    res.status(500).json({ erro: 'Erro ao duplicar campanha' });
  }
});

/* =========================
   DELETE /:id — Excluir campanha
========================= */
router.delete('/:id', async (req, res) => {
  const { id } = req.params;
  try {
    const campanha = await db.getAsync('SELECT * FROM campanhas WHERE id = ?', [id]);
    if (!campanha) return res.status(404).json({ erro: 'Campanha não encontrada' });
    if (!podeAcessarEmpresa(req, campanha.empresa_id)) {
      return res.status(403).json({ erro: 'Sem permissão para excluir esta campanha' });
    }

    const midias = await db.allAsync('SELECT url FROM midias WHERE campanha_id = ?', [id]);

    await db.withTransaction(async () => {
      await db.runAsync('DELETE FROM midias WHERE campanha_id = ?', [id]);
      await db.runAsync('DELETE FROM campanha_tvs WHERE campanha_id = ?', [id]);
      await db.runAsync('DELETE FROM campanhas WHERE id = ?', [id]);
    });

    // Só apaga arquivo físico se nenhuma outra mídia (ex: cópia duplicada) referenciar a mesma URL
    for (const m of midias) {
      if (!m.url) continue;
      const refs = await db.getAsync('SELECT COUNT(*) as n FROM midias WHERE url = ?', [m.url]);
      if (!refs || refs.n === 0) {
        deleteFromR2(m.url).catch(() => {});
      }
    }

    registrarAuditoria(db, req, 'excluir_campanha', 'campanha', id, { nome: campanha.nome });
    res.json({ sucesso: true, message: 'Campanha removida com sucesso' });
  } catch (err) {
    console.error('Erro excluir campanha:', err);
    res.status(500).json({ erro: 'Erro ao excluir campanha' });
  }
});

/* =========================
   POST /:id/tvs — Vincular TVs (ou grupo de TVs)
========================= */
router.post('/:id/tvs', async (req, res) => {
  const { id } = req.params;
  const { tv_ids, grupo_id } = req.body || {};

  try {
    const campanha = await db.getAsync('SELECT * FROM campanhas WHERE id = ?', [id]);
    if (!campanha) return res.status(404).json({ erro: 'Campanha não encontrada' });
    if (!podeAcessarEmpresa(req, campanha.empresa_id)) {
      return res.status(403).json({ erro: 'Sem permissão' });
    }

    let idsToLink = Array.isArray(tv_ids) ? [...tv_ids] : [];

    if (grupo_id) {
      const groupTvs = await db.allAsync('SELECT tv_id FROM grupo_tvs WHERE grupo_id = ?', [grupo_id]);
      idsToLink.push(...groupTvs.map((g) => g.tv_id));
    }

    idsToLink = Array.from(new Set(idsToLink));
    if (idsToLink.length === 0) {
      return res.status(400).json({ erro: 'Informe ao menos uma TV ou grupo para vincular' });
    }

    let vinculadas = 0;
    for (const tvId of idsToLink) {
      const tv = await db.getAsync('SELECT id, empresa_id FROM tvs WHERE id = ?', [tvId]);
      if (!tv || !podeAcessarEmpresa(req, tv.empresa_id)) continue;
      const r = await db.runAsync(
        'INSERT OR IGNORE INTO campanha_tvs (campanha_id, tv_id) VALUES (?, ?)',
        [id, tvId]
      );
      vinculadas += r.changes;
    }

    registrarAuditoria(db, req, 'vincular_tvs_campanha', 'campanha', id, { count: vinculadas });
    res.json({ sucesso: true, message: 'TVs vinculadas com sucesso', vinculadas });
  } catch (err) {
    console.error('Erro vincular TVs:', err);
    res.status(500).json({ erro: 'Erro ao vincular TVs' });
  }
});

/* =========================
   DELETE /:id/tvs/:tvId — Desvincular TV
========================= */
router.delete('/:id/tvs/:tvId', async (req, res) => {
  const { id, tvId } = req.params;
  try {
    const campanha = await db.getAsync('SELECT empresa_id FROM campanhas WHERE id = ?', [id]);
    if (!campanha) return res.status(404).json({ erro: 'Campanha não encontrada' });
    if (!podeAcessarEmpresa(req, campanha.empresa_id)) return res.status(403).json({ erro: 'Sem permissão' });

    const r = await db.runAsync('DELETE FROM campanha_tvs WHERE campanha_id = ? AND tv_id = ?', [id, tvId]);
    if (r.changes === 0) return res.status(404).json({ erro: 'Vínculo não encontrado' });
    res.json({ sucesso: true, message: 'TV desvinculada com sucesso' });
  } catch (err) {
    res.status(500).json({ erro: 'Erro ao desvincular TV' });
  }
});

/* =========================
   GET /:id/tvs — Listar TVs vinculadas
========================= */
router.get('/:id/tvs', async (req, res) => {
  try {
    const campanha = await db.getAsync('SELECT empresa_id FROM campanhas WHERE id = ?', [req.params.id]);
    if (!campanha) return res.status(404).json({ erro: 'Campanha não encontrada' });
    if (!podeAcessarEmpresa(req, campanha.empresa_id)) return res.status(403).json({ erro: 'Sem permissão' });

    const rows = await db.allAsync(
      'SELECT t.* FROM tvs t JOIN campanha_tvs ct ON t.id = ct.tv_id WHERE ct.campanha_id = ?',
      [req.params.id]
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ erro: 'Erro ao listar TVs vinculadas' });
  }
});

module.exports = router;
