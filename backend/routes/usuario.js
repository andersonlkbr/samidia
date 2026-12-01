const express = require('express');
const bcrypt = require('bcrypt');
const { v4: uuidv4 } = require('uuid');
const router = express.Router();

const db = require('../database');
const { registrarAuditoria } = require('../middleware/security');

const SALT_ROUNDS = 10;

/* =========================
   GET / — Listar usuários
========================= */
router.get('/', async (req, res) => {
  const { empresa_id } = req.query;
  const usuario = req.usuario;

  let sql = `SELECT u.id, u.nome, u.email, u.role, u.empresa_id, u.ativo, u.criado_em,
                    e.nome as empresa_nome
             FROM usuarios u
             LEFT JOIN empresas e ON u.empresa_id = e.id`;
  const params = [];

  if (usuario.role === 'super_admin') {
    if (empresa_id) {
      sql += ' WHERE u.empresa_id = ?';
      params.push(empresa_id);
    }
  } else {
    sql += ' WHERE u.empresa_id = ?';
    params.push(usuario.empresa_id);
  }

  sql += ' ORDER BY u.criado_em DESC';

  try {
    const rows = await db.allAsync(sql, params);
    res.json(
      rows.map((u) => ({
        ...u,
        ativo: Boolean(u.ativo),
        empresa: u.empresa_id ? { id: u.empresa_id, nome: u.empresa_nome } : null,
      }))
    );
  } catch (err) {
    console.error('Erro listar usuários:', err);
    res.status(500).json({ erro: 'Erro ao listar usuários' });
  }
});

/* =========================
   POST / — Criar usuário
========================= */
router.post('/', async (req, res) => {
  const { nome, email, senha, role, empresa_id } = req.body || {};
  const criador = req.usuario;

  if (!nome || !email || !senha) {
    return res.status(400).json({ erro: 'Nome, email e senha são obrigatórios' });
  }

  if (String(senha).length < 6) {
    return res.status(400).json({ erro: 'A senha deve ter pelo menos 6 caracteres' });
  }

  const roleDesejada = role || 'operador';
  const todasRoles = ['super_admin', 'admin', 'operador'];
  if (!todasRoles.includes(roleDesejada)) {
    return res.status(400).json({ erro: 'Função (role) inválida' });
  }

  if (criador.role !== 'super_admin' && !['admin', 'operador'].includes(roleDesejada)) {
    return res.status(403).json({ erro: 'Sem permissão para criar este tipo de usuário' });
  }

  const empresaDoUsuario =
    criador.role === 'super_admin' ? empresa_id || criador.empresa_id : criador.empresa_id;

  try {
    const emailNorm = String(email).toLowerCase().trim();
    const existente = await db.getAsync('SELECT id FROM usuarios WHERE email = ?', [emailNorm]);
    if (existente) {
      return res.status(409).json({ erro: 'Este email já está cadastrado' });
    }

    const id = uuidv4();
    const senhaHash = await bcrypt.hash(String(senha), SALT_ROUNDS);

    await db.runAsync(
      `INSERT INTO usuarios (id, empresa_id, nome, email, senha_hash, role, ativo, criado_em)
       VALUES (?, ?, ?, ?, ?, ?, 1, ?)`,
      [id, empresaDoUsuario, String(nome).trim(), emailNorm, senhaHash, roleDesejada, Date.now()]
    );

    registrarAuditoria(db, req, 'criar_usuario', 'usuario', id, { email: emailNorm, role: roleDesejada });
    res.status(201).json({
      id,
      nome: String(nome).trim(),
      email: emailNorm,
      role: roleDesejada,
      empresa_id: empresaDoUsuario,
      ativo: true,
    });
  } catch (err) {
    console.error('Erro ao criar usuário:', err);
    res.status(500).json({ erro: 'Erro interno' });
  }
});

/* =========================
   PUT /:id — Editar usuário (inclusive redefinição de senha)
========================= */
router.put('/:id', async (req, res) => {
  const { id } = req.params;
  const { nome, email, senha, role, ativo, empresa_id } = req.body || {};
  const editor = req.usuario;

  const campos = [];
  const valores = [];

  try {
    if (nome !== undefined) {
      campos.push('nome = ?');
      valores.push(String(nome).trim());
    }
    if (email !== undefined) {
      campos.push('email = ?');
      valores.push(String(email).toLowerCase().trim());
    }
    if (senha !== undefined && String(senha).length > 0) {
      if (String(senha).length < 6) {
        return res.status(400).json({ erro: 'A senha deve ter pelo menos 6 caracteres' });
      }
      const hash = await bcrypt.hash(String(senha), SALT_ROUNDS);
      campos.push('senha_hash = ?');
      valores.push(hash);
    }
    if (role !== undefined && editor.role === 'super_admin') {
      campos.push('role = ?');
      valores.push(role);
    }
    if (empresa_id !== undefined && editor.role === 'super_admin') {
      campos.push('empresa_id = ?');
      valores.push(empresa_id);
    }
    if (ativo !== undefined) {
      campos.push('ativo = ?');
      valores.push(ativo ? 1 : 0);
    }

    if (campos.length === 0) {
      return res.status(400).json({ erro: 'Nenhum campo para atualizar' });
    }

    valores.push(id);
    let sql = `UPDATE usuarios SET ${campos.join(', ')} WHERE id = ?`;
    if (editor.role !== 'super_admin') {
      sql += ' AND empresa_id = ?';
      valores.push(editor.empresa_id);
    }

    const r = await db.runAsync(sql, valores);
    if (r.changes === 0) {
      return res.status(404).json({ erro: 'Usuário não encontrado ou sem permissão' });
    }

    registrarAuditoria(db, req, 'editar_usuario', 'usuario', id);
    res.json({ sucesso: true });
  } catch (err) {
    console.error('Erro ao editar usuário:', err);
    res.status(500).json({ erro: 'Erro ao editar usuário' });
  }
});

/* =========================
   DELETE /:id — Desativar usuário
========================= */
router.delete('/:id', async (req, res) => {
  const { id } = req.params;
  const editor = req.usuario;

  if (id === editor.id) {
    return res.status(400).json({ erro: 'Você não pode desativar sua própria conta' });
  }

  let sql = 'UPDATE usuarios SET ativo = 0 WHERE id = ?';
  const params = [id];
  if (editor.role !== 'super_admin') {
    sql += ' AND empresa_id = ?';
    params.push(editor.empresa_id);
  }

  try {
    const r = await db.runAsync(sql, params);
    if (r.changes === 0) {
      return res.status(404).json({ erro: 'Usuário não encontrado ou sem permissão' });
    }
    registrarAuditoria(db, req, 'desativar_usuario', 'usuario', id);
    res.json({ sucesso: true, mensagem: 'Usuário desativado' });
  } catch (err) {
    res.status(500).json({ erro: 'Erro ao desativar usuário' });
  }
});

module.exports = router;
