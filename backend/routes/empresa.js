const express = require('express');
const router = express.Router();
const { v4: uuidv4 } = require('uuid');
const db = require('../database');
const { apenasRole, podeAcessarEmpresa } = require('../middleware/auth');
const { registrarAuditoria } = require('../middleware/security');

/* GET / — Listar empresas (super_admin vê todas; admin vê apenas a sua) */
router.get('/', async (req, res) => {
  try {
    let sql = `
      SELECT e.*,
             (SELECT COUNT(*) FROM tvs t WHERE t.empresa_id = e.id) as total_tvs,
             (SELECT COUNT(*) FROM campanhas c WHERE c.empresa_id = e.id) as total_campanhas,
             (SELECT COUNT(m.id) FROM midias m JOIN campanhas c ON m.campanha_id = c.id WHERE c.empresa_id = e.id AND m.ativo = 1) as total_midias_ativas
      FROM empresas e
    `;
    const params = [];
    if (req.usuario.role !== 'super_admin') {
      sql += ' WHERE e.id = ?';
      params.push(req.usuario.empresa_id);
    }
    sql += ' ORDER BY e.criado_em DESC';

    const rows = await db.allAsync(sql, params);
    res.json(
      rows.map((e) => ({
        ...e,
        resumo: {
          tvs: e.total_tvs || 0,
          campanhas: e.total_campanhas || 0,
          midias: e.total_midias_ativas || 0,
          total_tvs: e.total_tvs || 0,
          total_campanhas: e.total_campanhas || 0,
          total_midias_ativas: e.total_midias_ativas || 0,
        },
      }))
    );
  } catch (err) {
    console.error('Erro listar empresas:', err);
    res.status(500).json({ erro: 'Erro ao buscar empresas' });
  }
});

/* GET /:id — Buscar empresa */
router.get('/:id', async (req, res) => {
  try {
    if (!podeAcessarEmpresa(req, req.params.id)) {
      return res.status(403).json({ erro: 'Sem permissão para acessar esta empresa' });
    }
    const row = await db.getAsync('SELECT * FROM empresas WHERE id = ?', [req.params.id]);
    if (!row) return res.status(404).json({ erro: 'Empresa não encontrada' });
    res.json(row);
  } catch (err) {
    res.status(500).json({ erro: 'Erro ao buscar empresa' });
  }
});

/* POST / — Criar empresa (apenas super_admin) */
router.post('/', apenasRole('super_admin'), async (req, res) => {
  const { nome, logo } = req.body || {};
  if (!nome || !String(nome).trim()) {
    return res.status(400).json({ erro: 'Nome é obrigatório' });
  }

  try {
    const id = uuidv4();
    const criado_em = Date.now();
    await db.runAsync('INSERT INTO empresas (id, nome, logo, criado_em) VALUES (?, ?, ?, ?)', [
      id,
      String(nome).trim(),
      logo || null,
      criado_em,
    ]);
    registrarAuditoria(db, req, 'criar_empresa', 'empresa', id, { nome });
    res.status(201).json({ id, nome: String(nome).trim(), logo: logo || null, criado_em });
  } catch (err) {
    console.error('Erro criar empresa:', err);
    res.status(500).json({ erro: 'Erro ao criar empresa' });
  }
});

/* PUT /:id — Atualizar empresa */
router.put('/:id', apenasRole('super_admin', 'admin'), async (req, res) => {
  const { id } = req.params;
  const { nome, logo } = req.body || {};
  if (!podeAcessarEmpresa(req, id)) {
    return res.status(403).json({ erro: 'Sem permissão' });
  }
  if (!nome || !String(nome).trim()) {
    return res.status(400).json({ erro: 'Nome é obrigatório' });
  }

  try {
    const r = await db.runAsync('UPDATE empresas SET nome = ?, logo = ? WHERE id = ?', [
      String(nome).trim(),
      logo || null,
      id,
    ]);
    if (r.changes === 0) return res.status(404).json({ erro: 'Empresa não encontrada' });
    registrarAuditoria(db, req, 'atualizar_empresa', 'empresa', id, { nome });
    res.json({ sucesso: true, success: true, message: 'Empresa atualizada com sucesso' });
  } catch (err) {
    res.status(500).json({ erro: 'Erro ao atualizar empresa' });
  }
});

/* DELETE /:id — Excluir empresa (apenas super_admin) */
router.delete('/:id', apenasRole('super_admin'), async (req, res) => {
  const { id } = req.params;
  try {
    const r = await db.runAsync('DELETE FROM empresas WHERE id = ?', [id]);
    if (r.changes === 0) return res.status(404).json({ erro: 'Empresa não encontrada' });
    registrarAuditoria(db, req, 'excluir_empresa', 'empresa', id);
    res.json({ sucesso: true, success: true, message: 'Empresa deletada com sucesso' });
  } catch (err) {
    console.error('Erro deletar empresa:', err);
    res.status(500).json({ erro: 'Não é possível excluir empresa com registros vinculados' });
  }
});

/* GET /:id/resumo — Contadores */
router.get('/:id/resumo', async (req, res) => {
  const { id } = req.params;
  if (!podeAcessarEmpresa(req, id)) {
    return res.status(403).json({ erro: 'Sem permissão' });
  }

  try {
    const [tvs, campanhas, midias, exibicoes] = await Promise.all([
      db.getAsync('SELECT COUNT(*) as count FROM tvs WHERE empresa_id = ?', [id]),
      db.getAsync('SELECT COUNT(*) as count FROM campanhas WHERE empresa_id = ?', [id]),
      db.getAsync(
        'SELECT COUNT(m.id) as count FROM midias m JOIN campanhas c ON m.campanha_id = c.id WHERE c.empresa_id = ? AND m.ativo = 1',
        [id]
      ),
      db.getAsync(
        'SELECT COUNT(r.id) as count FROM relatorios r JOIN tvs t ON r.tv_id = t.id WHERE t.empresa_id = ?',
        [id]
      ),
    ]);

    res.json({
      total_tvs: tvs?.count || 0,
      total_campanhas: campanhas?.count || 0,
      total_midias_ativas: midias?.count || 0,
      total_exibicoes: exibicoes?.count || 0,
      tvs: tvs?.count || 0,
      campanhas: campanhas?.count || 0,
      midias: midias?.count || 0,
    });
  } catch (err) {
    res.status(500).json({ erro: 'Erro ao buscar resumo' });
  }
});

module.exports = router;
