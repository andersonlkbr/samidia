const express = require('express');
const { v4: uuidv4 } = require('uuid');
const router = express.Router();

const db = require('../database');
const { getEmpresaId, podeAcessarEmpresa } = require('../middleware/auth');
const { stripHtml, registrarAuditoria } = require('../middleware/security');

/* =========================
   CATEGORIAS DE FRASES
========================= */
router.get('/categorias', async (req, res) => {
  try {
    const empresaId = getEmpresaId(req);
    let sql = `
      SELECT fc.*,
             (SELECT COUNT(*) FROM frases f WHERE f.categoria_id = fc.id AND f.ativo = 1) as frases_ativas,
             (SELECT COUNT(*) FROM frases f WHERE f.categoria_id = fc.id) as total_frases
      FROM frases_categorias fc
    `;
    const params = [];
    if (empresaId) {
      sql += ' WHERE fc.empresa_id = ? OR fc.compartilhada = 1';
      params.push(empresaId);
    }
    sql += ' ORDER BY fc.compartilhada DESC, fc.nome ASC';
    const rows = await db.allAsync(sql, params);
    res.json(rows.map((r) => ({ ...r, compartilhada: Boolean(r.compartilhada) })));
  } catch (err) {
    console.error('Erro listar categorias frases:', err);
    res.status(500).json({ erro: 'Erro ao listar categorias' });
  }
});

router.post('/categorias', async (req, res) => {
  const { nome, descricao, empresa_id, compartilhada } = req.body || {};
  if (!nome || !String(nome).trim()) {
    return res.status(400).json({ erro: 'Nome da categoria é obrigatório' });
  }
  const isSuper = req.usuario.role === 'super_admin';
  const targetEmpresa = isSuper ? (compartilhada ? null : empresa_id || req.usuario.empresa_id) : req.usuario.empresa_id;
  const isShared = isSuper && compartilhada ? 1 : 0;

  try {
    const id = uuidv4();
    await db.runAsync(
      `INSERT INTO frases_categorias (id, empresa_id, nome, descricao, compartilhada, criado_em)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [id, targetEmpresa, stripHtml(String(nome)).slice(0, 80), stripHtml(String(descricao || '')).slice(0, 240), isShared, Date.now()]
    );
    registrarAuditoria(db, req, 'criar_categoria_frases', 'frases_categoria', id, { nome });
    res.status(201).json({ id, nome: stripHtml(String(nome)).slice(0, 80), compartilhada: Boolean(isShared) });
  } catch (err) {
    res.status(500).json({ erro: 'Erro ao criar categoria' });
  }
});

router.delete('/categorias/:id', async (req, res) => {
  try {
    const cat = await db.getAsync('SELECT * FROM frases_categorias WHERE id = ?', [req.params.id]);
    if (!cat) return res.status(404).json({ erro: 'Categoria não encontrada' });
    if (cat.empresa_id === null && req.usuario.role !== 'super_admin') {
      return res.status(403).json({ erro: 'Apenas super_admin pode excluir categorias compartilhadas' });
    }
    if (cat.empresa_id && !podeAcessarEmpresa(req, cat.empresa_id)) {
      return res.status(403).json({ erro: 'Sem permissão' });
    }
    await db.runAsync('DELETE FROM frases_categorias WHERE id = ?', [req.params.id]);
    res.json({ sucesso: true });
  } catch (err) {
    res.status(500).json({ erro: 'Erro ao excluir categoria' });
  }
});

/* =========================
   BANCO DE FRASES (CRUD + IMPORTAÇÃO EM MASSA)
========================= */
router.get('/', async (req, res) => {
  try {
    const empresaId = getEmpresaId(req);
    const { categoria_id, busca, ativo } = req.query;

    let sql = `
      SELECT f.*, fc.nome as categoria_nome
      FROM frases f
      LEFT JOIN frases_categorias fc ON f.categoria_id = fc.id
      WHERE 1=1
    `;
    const params = [];

    if (empresaId) {
      sql += ' AND (f.empresa_id = ? OR f.compartilhada = 1)';
      params.push(empresaId);
    }
    if (categoria_id) {
      sql += ' AND f.categoria_id = ?';
      params.push(categoria_id);
    }
    if (ativo === '1' || ativo === '0') {
      sql += ' AND f.ativo = ?';
      params.push(Number(ativo));
    }
    if (busca) {
      sql += ' AND (f.texto LIKE ? OR f.autor LIKE ?)';
      params.push(`%${busca}%`, `%${busca}%`);
    }

    sql += ' ORDER BY f.ordem ASC, f.criado_em DESC LIMIT 500';
    const rows = await db.allAsync(sql, params);
    res.json(rows.map((r) => ({ ...r, ativo: Boolean(r.ativo), compartilhada: Boolean(r.compartilhada) })));
  } catch (err) {
    console.error('Erro listar frases:', err);
    res.status(500).json({ erro: 'Erro ao listar frases' });
  }
});

router.post('/', async (req, res) => {
  const { categoria_id, texto, autor, periodo_horario, data_especifica, compartilhada, frases, texto_lote } = req.body || {};

  if (!categoria_id) {
    return res.status(400).json({ erro: 'Categoria é obrigatória' });
  }

  try {
    const cat = await db.getAsync('SELECT * FROM frases_categorias WHERE id = ?', [categoria_id]);
    if (!cat) return res.status(404).json({ erro: 'Categoria não encontrada' });
    if (cat.empresa_id && !podeAcessarEmpresa(req, cat.empresa_id)) {
      return res.status(403).json({ erro: 'Sem permissão nesta categoria' });
    }

    const isSuper = req.usuario.role === 'super_admin';
    const isShared = isSuper && (compartilhada || cat.compartilhada === 1) ? 1 : 0;
    const targetEmpresa = isShared ? null : req.usuario.empresa_id;

    // Montar lista (individual, array ou lote por quebra de linha)
    let itens = [];
    if (Array.isArray(frases) && frases.length > 0) {
      itens = frases.map((f) => (typeof f === 'string' ? { texto: f } : f));
    } else if (typeof texto_lote === 'string' && texto_lote.trim()) {
      itens = texto_lote
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l.length >= 3)
        .map((l) => ({ texto: l }));
    } else if (typeof texto === 'string' && texto.trim()) {
      itens = [{ texto, autor, periodo_horario, data_especifica }];
    }

    if (itens.length === 0) {
      return res.status(400).json({ erro: 'Informe ao menos uma frase válida' });
    }

    const maxRow = await db.getAsync('SELECT COALESCE(MAX(ordem), 0) as m FROM frases WHERE categoria_id = ?', [categoria_id]);
    let ordem = (maxRow?.m || 0) + 1;
    const now = Date.now();
    const createdIds = [];

    await db.withTransaction(async () => {
      for (const item of itens.slice(0, 500)) {
        const cleanTexto = stripHtml(String(item.texto || '')).slice(0, 320);
        if (!cleanTexto) continue;
        const id = uuidv4();
        const periodo = ['madrugada', 'manha', 'tarde', 'noite'].includes(item.periodo_horario) ? item.periodo_horario : null;
        const dataEsp = item.data_especifica ? stripHtml(String(item.data_especifica)).slice(0, 10) : null;

        await db.runAsync(
          `INSERT INTO frases (id, categoria_id, empresa_id, texto, autor, periodo_horario, data_especifica, compartilhada, ativo, ordem, criado_em)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
          [id, categoria_id, targetEmpresa, cleanTexto, stripHtml(String(item.autor || '')).slice(0, 80), periodo, dataEsp, isShared, ordem++, now]
        );
        createdIds.push(id);
      }
    });

    registrarAuditoria(db, req, 'cadastrar_frases', 'frase', createdIds[0] || null, { quantidade: createdIds.length, categoria_id });
    res.status(201).json({ sucesso: true, inseridas: createdIds.length, ids: createdIds });
  } catch (err) {
    console.error('Erro cadastrar frases:', err);
    res.status(500).json({ erro: 'Erro ao cadastrar frases' });
  }
});

router.put('/:id', async (req, res) => {
  try {
    const f = await db.getAsync('SELECT * FROM frases WHERE id = ?', [req.params.id]);
    if (!f) return res.status(404).json({ erro: 'Frase não encontrada' });
    if (f.empresa_id === null && req.usuario.role !== 'super_admin') {
      return res.status(403).json({ erro: 'Apenas super_admin pode editar frases compartilhadas' });
    }
    if (f.empresa_id && !podeAcessarEmpresa(req, f.empresa_id)) {
      return res.status(403).json({ erro: 'Sem permissão' });
    }

    const b = req.body || {};
    await db.runAsync(
      `UPDATE frases SET texto = ?, autor = ?, periodo_horario = ?, data_especifica = ?, ativo = ? WHERE id = ?`,
      [
        b.texto !== undefined ? stripHtml(String(b.texto)).slice(0, 320) : f.texto,
        b.autor !== undefined ? stripHtml(String(b.autor)).slice(0, 80) : f.autor,
        b.periodo_horario !== undefined ? (['madrugada', 'manha', 'tarde', 'noite'].includes(b.periodo_horario) ? b.periodo_horario : null) : f.periodo_horario,
        b.data_especifica !== undefined ? (b.data_especifica ? stripHtml(String(b.data_especifica)).slice(0, 10) : null) : f.data_especifica,
        b.ativo !== undefined ? (b.ativo ? 1 : 0) : f.ativo,
        req.params.id,
      ]
    );
    res.json({ sucesso: true });
  } catch (err) {
    res.status(500).json({ erro: 'Erro ao atualizar frase' });
  }
});

router.delete('/:id', async (req, res) => {
  try {
    const f = await db.getAsync('SELECT * FROM frases WHERE id = ?', [req.params.id]);
    if (!f) return res.status(404).json({ erro: 'Frase não encontrada' });
    if (f.empresa_id === null && req.usuario.role !== 'super_admin') {
      return res.status(403).json({ erro: 'Apenas super_admin pode excluir frases compartilhadas' });
    }
    if (f.empresa_id && !podeAcessarEmpresa(req, f.empresa_id)) {
      return res.status(403).json({ erro: 'Sem permissão' });
    }
    await db.runAsync('DELETE FROM frases WHERE id = ?', [req.params.id]);
    res.json({ sucesso: true });
  } catch (err) {
    res.status(500).json({ erro: 'Erro ao excluir frase' });
  }
});

module.exports = router;
