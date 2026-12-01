const express = require('express');
const bcrypt = require('bcrypt');
const router = express.Router();

const db = require('../database');
const { autenticar, gerarToken } = require('../middleware/auth');
const { createRateLimiter, registrarAuditoria } = require('../middleware/security');

const SALT_ROUNDS = 10;

const loginLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 25,
  message: 'Muitas tentativas de login. Aguarde alguns minutos.',
});

/* =========================
   POST /login — Autenticação
========================= */
router.post('/login', loginLimiter, async (req, res) => {
  const { email, senha } = req.body || {};

  if (!email || !senha) {
    return res.status(400).json({ erro: 'Email e senha são obrigatórios', error: 'Email e senha são obrigatórios' });
  }

  try {
    const usuario = await db.getAsync(
      `SELECT u.*, e.nome as empresa_nome
       FROM usuarios u
       LEFT JOIN empresas e ON u.empresa_id = e.id
       WHERE u.email = ?`,
      [String(email).toLowerCase().trim()]
    );

    if (!usuario) {
      return res.status(401).json({ erro: 'Email ou senha incorretos', error: 'Email ou senha incorretos' });
    }

    if (!usuario.ativo) {
      return res.status(401).json({ erro: 'Conta desativada. Contate o administrador.', error: 'Conta desativada.' });
    }

    const senhaValida = await bcrypt.compare(String(senha), usuario.senha_hash);
    if (!senhaValida) {
      return res.status(401).json({ erro: 'Email ou senha incorretos', error: 'Email ou senha incorretos' });
    }

    const token = gerarToken(usuario);
    req.usuario = usuario;
    registrarAuditoria(db, req, 'login', 'usuario', usuario.id, { email: usuario.email });

    res.json({
      token,
      usuario: {
        id: usuario.id,
        nome: usuario.nome,
        email: usuario.email,
        role: usuario.role,
        empresa_id: usuario.empresa_id,
        empresa_nome: usuario.empresa_nome,
        empresa: usuario.empresa_id ? { id: usuario.empresa_id, nome: usuario.empresa_nome } : null,
      },
    });
  } catch (err) {
    console.error('Erro no login:', err);
    res.status(500).json({ erro: 'Erro interno no login' });
  }
});

/* =========================
   GET /eu — Dados do usuário logado
========================= */
router.get('/eu', autenticar, async (req, res) => {
  try {
    const row = await db.getAsync(
      `SELECT u.id, u.nome, u.email, u.role, u.empresa_id, u.criado_em,
              e.nome as empresa_nome
       FROM usuarios u
       LEFT JOIN empresas e ON u.empresa_id = e.id
       WHERE u.id = ?`,
      [req.usuario.id]
    );

    if (!row) return res.status(404).json({ erro: 'Usuário não encontrado' });
    res.json({
      ...row,
      empresa: row.empresa_id ? { id: row.empresa_id, nome: row.empresa_nome } : null,
    });
  } catch (err) {
    console.error('Erro GET /auth/eu:', err);
    res.status(500).json({ erro: 'Erro ao buscar dados' });
  }
});

/* =========================
   PUT /senha — Alterar senha própria
========================= */
router.put('/senha', autenticar, async (req, res) => {
  const senhaAtual = req.body.senha_atual || req.body.senhaAtual;
  const novaSenha = req.body.nova_senha || req.body.novaSenha;

  if (!senhaAtual || !novaSenha) {
    return res.status(400).json({ erro: 'Senha atual e nova senha são obrigatórias' });
  }

  if (String(novaSenha).length < 6) {
    return res.status(400).json({ erro: 'A nova senha deve ter pelo menos 6 caracteres' });
  }

  try {
    const usuario = await db.getAsync('SELECT senha_hash FROM usuarios WHERE id = ?', [req.usuario.id]);
    if (!usuario) return res.status(404).json({ erro: 'Usuário não encontrado' });

    const senhaValida = await bcrypt.compare(String(senhaAtual), usuario.senha_hash);
    if (!senhaValida) {
      return res.status(401).json({ erro: 'Senha atual incorreta' });
    }

    const novoHash = await bcrypt.hash(String(novaSenha), SALT_ROUNDS);
    await db.runAsync('UPDATE usuarios SET senha_hash = ? WHERE id = ?', [novoHash, req.usuario.id]);

    registrarAuditoria(db, req, 'alterar_senha', 'usuario', req.usuario.id);
    res.json({ sucesso: true, mensagem: 'Senha alterada com sucesso' });
  } catch (err) {
    console.error('Erro ao alterar senha:', err);
    res.status(500).json({ erro: 'Erro interno' });
  }
});

module.exports = router;
