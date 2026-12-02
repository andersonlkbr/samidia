const express = require('express');
const crypto = require('crypto');
const { v4: uuidv4 } = require('uuid');
const router = express.Router();

const db = require('../database');
const {
  autenticar,
  autenticarDispositivo,
  gerarDeviceToken,
  getEmpresaId,
  podeAcessarEmpresa,
} = require('../middleware/auth');
const { createRateLimiter, registrarAuditoria } = require('../middleware/security');
const { getDefaultTimezoneForUf, listarEstados } = require('../data/regioesBrasil');
const { isSafeExternalFeedUrl } = require('./noticias');

const ESCOPOS_NOTICIAS = new Set(['auto', 'estado', 'cidade', 'nacional', 'personalizado']);

function sanitizeFeedsText(raw) {
  if (!raw) return '';
  const list = Array.isArray(raw) ? raw : String(raw).split(/[\n,;]+/);
  return list
    .map((s) => String(s || '').trim())
    .filter((u) => isSafeExternalFeedUrl(u))
    .join('\n');
}

const CURRENT_PLAYER_VERSION = '3.0.0';

const COMANDOS_PERMITIDOS = new Set([
  'atualizar_playlist',
  'reiniciar_reproducao',
  'recarregar_player',
  'limpar_cache',
  'sincronizar',
  'alterar_orientacao',
  'alterar_volume',
  'diagnostico',
  'capturar_previa',
]);

const pinLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 25,
  message: 'Muitas tentativas de pareamento por PIN. Aguarde alguns minutos.',
});

async function gerarPinUnico() {
  for (let i = 0; i < 15; i++) {
    const pin = String(crypto.randomInt(100000, 999999));
    const row = await db.getAsync('SELECT id FROM tvs WHERE pin = ?', [pin]);
    if (!row) return pin;
  }
  return String(crypto.randomInt(100000, 999999));
}

function classificarStatus(tv, now) {
  const intervaloMs = Math.max((tv.heartbeat_interval || 30) * 2.5 * 1000, 75000);
  const online = Boolean(tv.ultimo_ping && now - tv.ultimo_ping < intervaloMs);

  if (!tv.ultimo_ping) {
    return { online: false, status_computado: 'aguardando' };
  }
  if (!online) {
    return { online: false, status_computado: 'offline' };
  }
  if (tv.ultimo_erro || tv.status_player === 'erro') {
    return { online: true, status_computado: 'erro' };
  }
  if (tv.status_player === 'sincronizando' || (tv.progresso_sync !== null && tv.progresso_sync < 100)) {
    return { online: true, status_computado: 'sincronizando' };
  }
  if (tv.versao_player && tv.versao_player !== CURRENT_PLAYER_VERSION && !tv.versao_player.startsWith('3.')) {
    return { online: true, status_computado: 'desatualizado' };
  }
  if (tv.status_player === 'reproduzindo') {
    return { online: true, status_computado: 'reproduzindo' };
  }
  return { online: true, status_computado: 'online' };
}

/* =========================
   ROTAS PÚBLICAS / DISPOSITIVO
========================= */

// Parear TV por PIN legado (emite/retorna device_token individual)
router.post('/parear', pinLimiter, async (req, res) => {
  const pin = String(req.body?.pin || '').trim();
  if (!pin) {
    return res.status(400).json({ erro: 'PIN é obrigatório', error: 'PIN é obrigatório' });
  }

  try {
    const tv = await db.getAsync(
      'SELECT id, nome, cidade, estado, orientacao, resolucao, device_token, token_revogado FROM tvs WHERE pin = ?',
      [pin]
    );
    if (!tv) {
      return res.status(404).json({ erro: 'PIN inválido ou não encontrado', error: 'PIN inválido ou não encontrado' });
    }

    let token = tv.device_token;
    if (!token || tv.token_revogado) {
      token = gerarDeviceToken();
      await db.runAsync(
        'UPDATE tvs SET device_token = ?, token_revogado = 0 WHERE id = ?',
        [token, tv.id]
      );
    }

    res.json({
      id: tv.id,
      tvId: tv.id,
      nome: tv.nome,
      cidade: tv.cidade,
      estado: tv.estado,
      orientacao: tv.orientacao,
      resolucao: tv.resolucao,
      device_token: token,
    });
  } catch (err) {
    console.error('Erro ao parear TV:', err);
    res.status(500).json({ erro: 'Erro interno ao parear' });
  }
});

// Dispositivo reporta resultado de comando remoto
router.post('/:tvId/comando/:cmdId/ack', autenticarDispositivo, async (req, res) => {
  const { tvId, cmdId } = req.params;
  const { status, resultado } = req.body || {};
  const allowedStatus = ['executado', 'nao_suportado', 'erro'];
  const finalStatus = allowedStatus.includes(status) ? status : 'executado';

  try {
    const result = await db.runAsync(
      `UPDATE comandos_tv
       SET status = ?, resultado_json = ?, concluido_em = ?
       WHERE id = ? AND tv_id = ?`,
      [finalStatus, resultado ? JSON.stringify(resultado) : null, Date.now(), cmdId, tvId]
    );

    if (result.changes === 0) {
      return res.status(404).json({ erro: 'Comando não encontrado' });
    }
    res.json({ ok: true });
  } catch (err) {
    console.error('Erro ack comando:', err);
    res.status(500).json({ erro: 'Erro ao confirmar comando' });
  }
});

/* =========================
   ESTADOS / REGIÕES BRASILEIRAS
========================= */
router.get('/regioes/estados', autenticar, (req, res) => {
  res.json(listarEstados());
});

/* =========================
   GRUPOS DE TELAS (Autenticado)
   Definido ANTES de /:id para não conflitar
========================= */
router.get('/grupos/listar', autenticar, async (req, res) => {
  try {
    const empresaId = getEmpresaId(req);
    let sql = `
      SELECT g.*,
             (SELECT COUNT(*) FROM grupo_tvs gt WHERE gt.grupo_id = g.id) as total_tvs
      FROM grupos_tv g
    `;
    const params = [];
    if (empresaId) {
      sql += ' WHERE g.empresa_id = ?';
      params.push(empresaId);
    }
    sql += ' ORDER BY g.criado_em DESC';
    const grupos = await db.allAsync(sql, params);

    for (const g of grupos) {
      const tvs = await db.allAsync('SELECT tv_id FROM grupo_tvs WHERE grupo_id = ?', [g.id]);
      g.tv_ids = tvs.map((t) => t.tv_id);
    }
    res.json(grupos);
  } catch (err) {
    console.error('Erro listar grupos:', err);
    res.status(500).json({ erro: 'Erro ao listar grupos' });
  }
});

router.post('/grupos', autenticar, async (req, res) => {
  const { nome, descricao, empresa_id, tv_ids } = req.body || {};
  if (!nome || !String(nome).trim()) {
    return res.status(400).json({ erro: 'Nome do grupo é obrigatório' });
  }
  const targetEmpresa =
    req.usuario.role === 'super_admin' ? empresa_id || req.usuario.empresa_id : req.usuario.empresa_id;

  try {
    const id = uuidv4();
    await db.runAsync(
      'INSERT INTO grupos_tv (id, empresa_id, nome, descricao, criado_em) VALUES (?, ?, ?, ?, ?)',
      [id, targetEmpresa, String(nome).trim(), descricao || '', Date.now()]
    );

    if (Array.isArray(tv_ids) && tv_ids.length > 0) {
      for (const tid of tv_ids) {
        await db.runAsync('INSERT OR IGNORE INTO grupo_tvs (grupo_id, tv_id) VALUES (?, ?)', [id, tid]);
      }
    }

    registrarAuditoria(db, req, 'criar_grupo_tv', 'grupo_tv', id, { nome });
    res.status(201).json({ id, nome: String(nome).trim(), descricao: descricao || '', empresa_id: targetEmpresa });
  } catch (err) {
    console.error('Erro criar grupo:', err);
    res.status(500).json({ erro: 'Erro ao criar grupo' });
  }
});

router.put('/grupos/:grupoId', autenticar, async (req, res) => {
  const { grupoId } = req.params;
  const { nome, descricao, tv_ids } = req.body || {};

  try {
    const grupo = await db.getAsync('SELECT * FROM grupos_tv WHERE id = ?', [grupoId]);
    if (!grupo) return res.status(404).json({ erro: 'Grupo não encontrado' });
    if (!podeAcessarEmpresa(req, grupo.empresa_id)) {
      return res.status(403).json({ erro: 'Sem permissão para editar este grupo' });
    }

    await db.runAsync('UPDATE grupos_tv SET nome = ?, descricao = ? WHERE id = ?', [
      nome !== undefined ? String(nome).trim() : grupo.nome,
      descricao !== undefined ? descricao : grupo.descricao,
      grupoId,
    ]);

    if (Array.isArray(tv_ids)) {
      await db.runAsync('DELETE FROM grupo_tvs WHERE grupo_id = ?', [grupoId]);
      for (const tid of tv_ids) {
        await db.runAsync('INSERT OR IGNORE INTO grupo_tvs (grupo_id, tv_id) VALUES (?, ?)', [grupoId, tid]);
      }
    }

    res.json({ sucesso: true });
  } catch (err) {
    console.error('Erro editar grupo:', err);
    res.status(500).json({ erro: 'Erro ao atualizar grupo' });
  }
});

router.delete('/grupos/:grupoId', autenticar, async (req, res) => {
  const { grupoId } = req.params;
  try {
    const grupo = await db.getAsync('SELECT * FROM grupos_tv WHERE id = ?', [grupoId]);
    if (!grupo) return res.status(404).json({ erro: 'Grupo não encontrado' });
    if (!podeAcessarEmpresa(req, grupo.empresa_id)) {
      return res.status(403).json({ erro: 'Sem permissão' });
    }
    await db.runAsync('DELETE FROM grupos_tv WHERE id = ?', [grupoId]);
    res.json({ sucesso: true });
  } catch (err) {
    res.status(500).json({ erro: 'Erro ao excluir grupo' });
  }
});

/* =========================
   CRUD DE TVS (Autenticado + Multi-tenant)
========================= */

// GET / - Listar TVs
router.get('/', autenticar, async (req, res) => {
  try {
    const empresaId = getEmpresaId(req);
    let sql = `
      SELECT t.*, e.nome as empresa_nome,
             (SELECT COUNT(*) FROM campanha_tvs ct WHERE ct.tv_id = t.id) as campanhas_count
      FROM tvs t
      LEFT JOIN empresas e ON t.empresa_id = e.id
    `;
    const params = [];
    if (empresaId) {
      sql += ' WHERE t.empresa_id = ?';
      params.push(empresaId);
    }
    sql += ' ORDER BY t.nome ASC';

    const rows = await db.allAsync(sql, params);
    const now = Date.now();
    const tvs = rows.map((tv) => {
      const { online, status_computado } = classificarStatus(tv, now);
      return {
        ...tv,
        online,
        status_computado,
        empresa: tv.empresa_id ? { id: tv.empresa_id, nome: tv.empresa_nome } : null,
        diagnostico: tv.diagnostico_json ? safeJsonParse(tv.diagnostico_json) : null,
      };
    });

    res.json(tvs);
  } catch (err) {
    console.error('Erro ao buscar TVs:', err);
    res.status(500).json({ erro: 'Erro ao buscar TVs' });
  }
});

// GET /:id - Detalhes da TV
router.get('/:id', autenticar, async (req, res) => {
  try {
    const tv = await db.getAsync(
      `SELECT t.*, e.nome as empresa_nome FROM tvs t LEFT JOIN empresas e ON t.empresa_id = e.id WHERE t.id = ?`,
      [req.params.id]
    );
    if (!tv) return res.status(404).json({ erro: 'TV não encontrada' });
    if (!podeAcessarEmpresa(req, tv.empresa_id)) {
      return res.status(403).json({ erro: 'Sem permissão para acessar esta TV' });
    }

    const { online, status_computado } = classificarStatus(tv, Date.now());
    const campanhas = await db.allAsync(
      `SELECT c.id, c.nome, c.ativo, c.prioridade, c.emergencial, c.contingencia
       FROM campanhas c
       JOIN campanha_tvs ct ON ct.campanha_id = c.id
       WHERE ct.tv_id = ?`,
      [tv.id]
    );

    res.json({
      ...tv,
      online,
      status_computado,
      empresa: tv.empresa_id ? { id: tv.empresa_id, nome: tv.empresa_nome } : null,
      diagnostico: tv.diagnostico_json ? safeJsonParse(tv.diagnostico_json) : null,
      campanhas,
    });
  } catch (err) {
    console.error('Erro ao buscar TV:', err);
    res.status(500).json({ erro: 'Erro ao buscar TV' });
  }
});

// POST / - Criar TV
router.post('/', autenticar, async (req, res) => {
  const {
    nome,
    cidade,
    estado,
    regiao,
    noticias_escopo,
    noticias_feeds,
    empresa_id,
    orientacao,
    resolucao,
    timezone,
  } = req.body || {};
  const targetEmpresa =
    req.usuario.role === 'super_admin' ? empresa_id || req.usuario.empresa_id : req.usuario.empresa_id;

  if (!nome || !String(nome).trim() || !targetEmpresa) {
    return res.status(400).json({ erro: 'Nome e empresa são obrigatórios', error: 'Nome e empresa são obrigatórios' });
  }

  try {
    const id = uuidv4();
    const pin = await gerarPinUnico();
    const deviceToken = gerarDeviceToken();
    const ufFinal = estado ? String(estado).trim().toUpperCase().slice(0, 2) : null;
    const tzFinal = timezone || getDefaultTimezoneForUf(ufFinal);
    const escopoFinal = ESCOPOS_NOTICIAS.has(noticias_escopo) ? noticias_escopo : 'auto';
    const feedsFinal = sanitizeFeedsText(noticias_feeds);

    await db.runAsync(
      `INSERT INTO tvs (
        id, empresa_id, nome, cidade, estado, regiao, noticias_escopo, noticias_feeds,
        pin, device_token, token_revogado,
        orientacao, resolucao, timezone, status_player,
        noticias_frequencia, clima_frequencia, noticias_duracao, clima_duracao
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, 'aguardando', 2, 4, 10, 9)`,
      [
        id,
        targetEmpresa,
        String(nome).trim(),
        cidade ? String(cidade).trim() : null,
        ufFinal,
        regiao ? String(regiao).trim() : null,
        escopoFinal,
        feedsFinal || null,
        pin,
        deviceToken,
        orientacao || 'horizontal',
        resolucao || '1920x1080',
        tzFinal,
      ]
    );

    registrarAuditoria(db, req, 'criar_tv', 'tv', id, { nome, cidade: cidade || null, estado: ufFinal });
    res.status(201).json({
      id,
      pin,
      device_token: deviceToken,
      message: 'TV criada com sucesso',
      mensagem: 'TV criada com sucesso',
    });
  } catch (err) {
    console.error('Erro ao criar TV:', err);
    res.status(500).json({ erro: 'Erro ao criar TV' });
  }
});

// PUT /:id - Atualizar TV
router.put('/:id', autenticar, async (req, res) => {
  const { id } = req.params;
  try {
    const tv = await db.getAsync('SELECT * FROM tvs WHERE id = ?', [id]);
    if (!tv) return res.status(404).json({ erro: 'TV não encontrada' });
    if (!podeAcessarEmpresa(req, tv.empresa_id)) {
      return res.status(403).json({ erro: 'Sem permissão para editar esta TV' });
    }

    const allowedFields = [
      'nome',
      'cidade',
      'estado',
      'regiao',
      'noticias_escopo',
      'noticias_feeds',
      'orientacao',
      'resolucao',
      'escala_tela',
      'margem_overscan',
      'modo_exibicao',
      'rotacao',
      'timezone',
      'perfil_video',
    ];
    if (req.usuario.role === 'super_admin') allowedFields.push('empresa_id');

    const updates = [];
    const params = [];
    for (const field of allowedFields) {
      if (req.body[field] !== undefined) {
        let val = req.body[field];
        if (field === 'estado') {
          val = val ? String(val).trim().toUpperCase().slice(0, 2) : null;
        } else if (field === 'cidade' || field === 'regiao') {
          val = val ? String(val).trim() : null;
        } else if (field === 'noticias_escopo') {
          val = ESCOPOS_NOTICIAS.has(val) ? val : 'auto';
        } else if (field === 'noticias_feeds') {
          val = sanitizeFeedsText(val) || null;
        }
        updates.push(`${field} = ?`);
        params.push(val);
      }
    }

    if (updates.length === 0) {
      return res.status(400).json({ erro: 'Nenhum campo para atualizar' });
    }

    params.push(id);
    await db.runAsync(`UPDATE tvs SET ${updates.join(', ')} WHERE id = ?`, params);
    registrarAuditoria(db, req, 'atualizar_tv', 'tv', id);
    res.json({ sucesso: true, message: 'TV atualizada com sucesso' });
  } catch (err) {
    console.error('Erro ao atualizar TV:', err);
    res.status(500).json({ erro: 'Erro ao atualizar TV' });
  }
});

// DELETE /:id - Excluir TV
router.delete('/:id', autenticar, async (req, res) => {
  const { id } = req.params;
  try {
    const tv = await db.getAsync('SELECT * FROM tvs WHERE id = ?', [id]);
    if (!tv) return res.status(404).json({ erro: 'TV não encontrada' });
    if (!podeAcessarEmpresa(req, tv.empresa_id)) {
      return res.status(403).json({ erro: 'Sem permissão para excluir esta TV' });
    }

    await db.withTransaction(async () => {
      await db.runAsync('DELETE FROM campanha_tvs WHERE tv_id = ?', [id]);
      await db.runAsync('DELETE FROM grupo_tvs WHERE tv_id = ?', [id]);
      await db.runAsync('DELETE FROM comandos_tv WHERE tv_id = ?', [id]);
      await db.runAsync('DELETE FROM midias WHERE tv_id = ?', [id]);
      await db.runAsync('DELETE FROM tvs WHERE id = ?', [id]);
    });

    registrarAuditoria(db, req, 'excluir_tv', 'tv', id, { nome: tv.nome });
    res.json({ sucesso: true, message: 'TV e dependências deletadas com sucesso' });
  } catch (err) {
    console.error('Erro ao deletar TV:', err);
    res.status(500).json({ erro: 'Erro ao deletar TV' });
  }
});

// PUT /:id/config - Configurações avançadas do Player
router.put('/:id/config', autenticar, async (req, res) => {
  const { id } = req.params;
  try {
    const tv = await db.getAsync('SELECT * FROM tvs WHERE id = ?', [id]);
    if (!tv) return res.status(404).json({ erro: 'TV não encontrada' });
    if (!podeAcessarEmpresa(req, tv.empresa_id)) {
      return res.status(403).json({ erro: 'Sem permissão' });
    }

    const allowed = [
      'cidade',
      'estado',
      'regiao',
      'noticias_escopo',
      'noticias_feeds',
      'noticias_frequencia',
      'clima_frequencia',
      'noticias_duracao',
      'clima_duracao',
      'orientacao',
      'resolucao',
      'escala_tela',
      'margem_overscan',
      'modo_exibicao',
      'rotacao',
      'timezone',
      'heartbeat_interval',
      'sync_interval',
      'perfil_video',
      'exibir_noticias',
      'exibir_clima',
      'exibir_relogio',
      'ticker_texto',
      'tela_contingencia_texto',
      'tema_cor',
      'tema_texto',
      'logo',
      'volume',
    ];

    const updates = [];
    const params = [];
    for (const key of allowed) {
      if (req.body[key] !== undefined) {
        updates.push(`${key} = ?`);
        let val = req.body[key];
        if (['exibir_noticias', 'exibir_clima', 'exibir_relogio'].includes(key)) {
          val = val ? 1 : 0;
        } else if (key === 'estado') {
          val = val ? String(val).trim().toUpperCase().slice(0, 2) : null;
        } else if (key === 'cidade' || key === 'regiao') {
          val = val ? String(val).trim() : null;
        } else if (key === 'noticias_escopo') {
          val = ESCOPOS_NOTICIAS.has(val) ? val : 'auto';
        } else if (key === 'noticias_feeds') {
          val = sanitizeFeedsText(val) || null;
        } else if (key === 'escala_tela') {
          val = Math.max(50, Math.min(125, Number(val) || 100));
        } else if (key === 'margem_overscan') {
          val = Math.max(0, Math.min(12, Number(val) || 0));
        }
        params.push(val);
      }
    }

    if (updates.length === 0) {
      return res.status(400).json({ erro: 'Nenhum campo para atualizar' });
    }

    params.push(id);
    await db.runAsync(`UPDATE tvs SET ${updates.join(', ')} WHERE id = ?`, params);
    registrarAuditoria(db, req, 'atualizar_config_tv', 'tv', id);
    res.json({ sucesso: true, message: 'Configurações atualizadas com sucesso' });
  } catch (err) {
    console.error('Erro ao atualizar configuração da TV:', err);
    res.status(500).json({ erro: 'Erro ao atualizar configuração' });
  }
});

// GET /:id/config
router.get('/:id/config', autenticar, async (req, res) => {
  try {
    const tv = await db.getAsync('SELECT * FROM tvs WHERE id = ?', [req.params.id]);
    if (!tv) return res.status(404).json({ erro: 'TV não encontrada' });
    if (!podeAcessarEmpresa(req, tv.empresa_id)) {
      return res.status(403).json({ erro: 'Sem permissão' });
    }
    res.json({
      cidade: tv.cidade || '',
      estado: tv.estado || '',
      regiao: tv.regiao || '',
      noticias_escopo: tv.noticias_escopo || 'auto',
      noticias_feeds: tv.noticias_feeds || '',
      noticias_frequencia: tv.noticias_frequencia,
      clima_frequencia: tv.clima_frequencia,
      noticias_duracao: tv.noticias_duracao,
      clima_duracao: tv.clima_duracao,
      orientacao: tv.orientacao,
      resolucao: tv.resolucao || '1280x720',
      resolucao_detectada: tv.resolucao_detectada || null,
      escala_tela: Number(tv.escala_tela) || 100,
      margem_overscan: Number(tv.margem_overscan) || 0,
      modo_exibicao: tv.modo_exibicao,
      rotacao: tv.rotacao,
      timezone: tv.timezone,
      heartbeat_interval: tv.heartbeat_interval,
      sync_interval: tv.sync_interval,
      perfil_video: tv.perfil_video,
      exibir_noticias: Boolean(tv.exibir_noticias),
      exibir_clima: Boolean(tv.exibir_clima),
      exibir_relogio: Boolean(tv.exibir_relogio),
      ticker_texto: tv.ticker_texto || '',
      tela_contingencia_texto: tv.tela_contingencia_texto || '',
      tema_cor: tv.tema_cor || '#2563eb',
      tema_texto: tv.tema_texto || '',
      logo: tv.logo || '',
      volume: tv.volume || 0,
    });
  } catch (err) {
    res.status(500).json({ erro: 'Erro ao buscar configuração' });
  }
});

// PUT /:id/tema e GET /:id/tema (compatibilidade)
router.put('/:id/tema', autenticar, async (req, res) => {
  try {
    const tv = await db.getAsync('SELECT empresa_id FROM tvs WHERE id = ?', [req.params.id]);
    if (!tv) return res.status(404).json({ erro: 'TV não encontrada' });
    if (!podeAcessarEmpresa(req, tv.empresa_id)) return res.status(403).json({ erro: 'Sem permissão' });
    const { tema_cor, tema_texto, logo } = req.body || {};
    await db.runAsync('UPDATE tvs SET tema_cor = ?, tema_texto = ?, logo = ? WHERE id = ?', [
      tema_cor || null,
      tema_texto || null,
      logo || null,
      req.params.id,
    ]);
    res.json({ sucesso: true, message: 'Tema atualizado com sucesso' });
  } catch (err) {
    res.status(500).json({ erro: 'Erro ao atualizar tema' });
  }
});

router.get('/:id/tema', autenticar, async (req, res) => {
  try {
    const tv = await db.getAsync('SELECT empresa_id, tema_cor, tema_texto, logo FROM tvs WHERE id = ?', [req.params.id]);
    if (!tv) return res.status(404).json({ erro: 'TV não encontrada' });
    if (!podeAcessarEmpresa(req, tv.empresa_id)) return res.status(403).json({ erro: 'Sem permissão' });
    res.json({ tema_cor: tv.tema_cor, tema_texto: tv.tema_texto, logo: tv.logo });
  } catch (err) {
    res.status(500).json({ erro: 'Erro ao buscar tema' });
  }
});

/* =========================
   SEGURANÇA DO DISPOSITIVO: REVOGAR / REGENERAR TOKEN
========================= */
router.post('/:id/revogar-token', autenticar, async (req, res) => {
  try {
    const tv = await db.getAsync('SELECT * FROM tvs WHERE id = ?', [req.params.id]);
    if (!tv) return res.status(404).json({ erro: 'TV não encontrada' });
    if (!podeAcessarEmpresa(req, tv.empresa_id)) return res.status(403).json({ erro: 'Sem permissão' });

    await db.runAsync("UPDATE tvs SET token_revogado = 1, status_player = 'aguardando' WHERE id = ?", [tv.id]);
    registrarAuditoria(db, req, 'revogar_token_tv', 'tv', tv.id);
    res.json({ sucesso: true, mensagem: 'Token do dispositivo revogado. A tela será desconectada.' });
  } catch (err) {
    res.status(500).json({ erro: 'Erro ao revogar token' });
  }
});

router.post('/:id/regenerar-token', autenticar, async (req, res) => {
  try {
    const tv = await db.getAsync('SELECT * FROM tvs WHERE id = ?', [req.params.id]);
    if (!tv) return res.status(404).json({ erro: 'TV não encontrada' });
    if (!podeAcessarEmpresa(req, tv.empresa_id)) return res.status(403).json({ erro: 'Sem permissão' });

    const novoToken = gerarDeviceToken();
    const novoPin = await gerarPinUnico();
    await db.runAsync(
      'UPDATE tvs SET device_token = ?, token_revogado = 0, pin = ? WHERE id = ?',
      [novoToken, novoPin, tv.id]
    );
    registrarAuditoria(db, req, 'regenerar_token_tv', 'tv', tv.id);
    res.json({ sucesso: true, device_token: novoToken, pin: novoPin });
  } catch (err) {
    res.status(500).json({ erro: 'Erro ao regenerar token' });
  }
});

/* =========================
   COMANDOS REMOTOS PARA TELAS
========================= */
router.post('/:id/comando', autenticar, async (req, res) => {
  const { tipo, payload } = req.body || {};
  if (!tipo || !COMANDOS_PERMITIDOS.has(tipo)) {
    return res.status(400).json({
      erro: 'Tipo de comando inválido',
      permitidos: Array.from(COMANDOS_PERMITIDOS),
    });
  }

  try {
    const tv = await db.getAsync('SELECT * FROM tvs WHERE id = ?', [req.params.id]);
    if (!tv) return res.status(404).json({ erro: 'TV não encontrada' });
    if (!podeAcessarEmpresa(req, tv.empresa_id)) return res.status(403).json({ erro: 'Sem permissão' });

    // Se comando alterar orientação ou volume, também persiste na config da TV
    if (tipo === 'alterar_orientacao' && payload) {
      if (payload.orientacao) await db.runAsync('UPDATE tvs SET orientacao = ? WHERE id = ?', [payload.orientacao, tv.id]);
      if (payload.rotacao !== undefined) await db.runAsync('UPDATE tvs SET rotacao = ? WHERE id = ?', [Number(payload.rotacao) || 0, tv.id]);
    }
    if (tipo === 'alterar_volume' && payload && payload.volume !== undefined) {
      const vol = Math.max(0, Math.min(100, Number(payload.volume) || 0));
      await db.runAsync('UPDATE tvs SET volume = ? WHERE id = ?', [vol, tv.id]);
    }

    const cmdId = uuidv4();
    await db.runAsync(
      `INSERT INTO comandos_tv (id, tv_id, tipo, payload_json, status, criado_por, criado_em)
       VALUES (?, ?, ?, ?, 'pendente', ?, ?)`,
      [cmdId, tv.id, tipo, payload ? JSON.stringify(payload) : null, req.usuario.id, Date.now()]
    );

    registrarAuditoria(db, req, 'enviar_comando_tv', 'tv', tv.id, { tipo, cmdId });
    res.status(201).json({ sucesso: true, id: cmdId, tipo, status: 'pendente' });
  } catch (err) {
    console.error('Erro enviar comando:', err);
    res.status(500).json({ erro: 'Erro ao enfileirar comando' });
  }
});

router.get('/:id/comandos', autenticar, async (req, res) => {
  try {
    const tv = await db.getAsync('SELECT empresa_id FROM tvs WHERE id = ?', [req.params.id]);
    if (!tv) return res.status(404).json({ erro: 'TV não encontrada' });
    if (!podeAcessarEmpresa(req, tv.empresa_id)) return res.status(403).json({ erro: 'Sem permissão' });

    const rows = await db.allAsync(
      'SELECT * FROM comandos_tv WHERE tv_id = ? ORDER BY criado_em DESC LIMIT 30',
      [req.params.id]
    );
    res.json(
      rows.map((r) => ({
        ...r,
        payload: r.payload_json ? safeJsonParse(r.payload_json) : null,
        resultado: r.resultado_json ? safeJsonParse(r.resultado_json) : null,
      }))
    );
  } catch (err) {
    res.status(500).json({ erro: 'Erro ao listar comandos' });
  }
});

function safeJsonParse(str) {
  try {
    return JSON.parse(str);
  } catch {
    return null;
  }
}

module.exports = router;
