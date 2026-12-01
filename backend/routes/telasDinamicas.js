const express = require('express');
const multer = require('multer');
const QRCode = require('qrcode');
const { v4: uuidv4 } = require('uuid');
const router = express.Router();

const db = require('../database');
const { getEmpresaId, podeAcessarEmpresa } = require('../middleware/auth');
const { validateFileSignature, stripHtml, registrarAuditoria } = require('../middleware/security');
const { uploadToR2 } = require('../utils/uploadR2');

const TIPOS_VALIDOS = new Set([
  'motivacional',
  'comunicado',
  'aniversariantes',
  'promocao',
  'informacoes',
  'pagina_externa',
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 }, // 15 MB para logos/fundos/fotos
});

function safeParse(str, fallback = {}) {
  try {
    return typeof str === 'string' ? JSON.parse(str) : (str || fallback);
  } catch {
    return fallback;
  }
}

function isSafeExternalUrl(raw) {
  if (!raw || typeof raw !== 'string') return false;
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
    const host = u.hostname.toLowerCase();
    // Bloquear SSRF/rede interna óbvia
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host.startsWith('169.254.') ||
      host.startsWith('10.') ||
      host.startsWith('192.168.')
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function sanitizeVisual(v = {}) {
  const cleanHex = (c, fb) => (typeof c === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(c.trim()) ? c.trim() : fb);
  const cleanUrl = (u) => {
    if (!u || typeof u !== 'string') return '';
    const t = u.trim();
    if (t.startsWith('/uploads/') || t.startsWith('/img/')) return t;
    return isSafeExternalUrl(t) ? t : '';
  };

  return {
    logo_url: cleanUrl(v.logo_url),
    logo_posicao: ['topo_centro', 'topo_esquerda', 'topo_direita', 'rodape_direita'].includes(v.logo_posicao)
      ? v.logo_posicao
      : 'topo_centro',
    logo_tamanho: Math.max(40, Math.min(260, Number(v.logo_tamanho) || 100)),
    bg_cor: cleanHex(v.bg_cor, '#050507'),
    bg_cor2: cleanHex(v.bg_cor2, '#1e1b4b'),
    bg_gradiente: v.bg_gradiente !== false,
    bg_imagem: cleanUrl(v.bg_imagem),
    bg_opacidade: Math.max(0, Math.min(1, Number(v.bg_opacidade ?? 0.25))),
    cor_primaria: cleanHex(v.cor_primaria, '#ec4899'),
    cor_texto: cleanHex(v.cor_texto, '#ffffff'),
    cor_secundaria: cleanHex(v.cor_secundaria, '#fbcfe8'),
    fonte: stripHtml(String(v.fonte || 'Roboto, Arial, sans-serif')).slice(0, 80),
    tamanho_titulo: Math.max(20, Math.min(96, Number(v.tamanho_titulo) || 44)),
    tamanho_texto: Math.max(16, Math.min(84, Number(v.tamanho_texto) || 40)),
    alinhamento: ['left', 'center', 'right'].includes(v.alinhamento) ? v.alinhamento : 'center',
    margem_seguranca: Math.max(16, Math.min(120, Number(v.margem_seguranca) || 48)),
    elementos_decorativos: ['nenhum', 'fitness_glow', 'linhas', 'confete', 'moldura'].includes(v.elementos_decorativos)
      ? v.elementos_decorativos
      : 'fitness_glow',
    animacao: ['nenhuma', 'fade', 'suave'].includes(v.animacao) ? v.animacao : 'fade',
    qr_url: cleanUrl(v.qr_url),
    qr_label: stripHtml(String(v.qr_label || '')).slice(0, 80),
  };
}

function sanitizeConteudo(tipo, c = {}) {
  const s = (val, max = 500) => stripHtml(String(val || '')).slice(0, max);

  if (tipo === 'motivacional') {
    const modos = ['diaria', 'sequencial', 'aleatoria', 'intervalo', 'horario', 'por_passagem'];
    return {
      saudacao_automatica: c.saudacao_automatica !== false,
      saudacao_madrugada: s(c.saudacao_madrugada || 'Boa madrugada!', 80),
      saudacao_manha: s(c.saudacao_manha || 'Bom dia!', 80),
      saudacao_tarde: s(c.saudacao_tarde || 'Boa tarde!', 80),
      saudacao_noite: s(c.saudacao_noite || 'Boa noite!', 80),
      titulo_fixo: s(c.titulo_fixo || 'Bom treino!', 100),
      subtitulo: s(c.subtitulo || '', 140),
      categoria_frases_id: c.categoria_frases_id ? String(c.categoria_frases_id).slice(0, 80) : null,
      modo_frases: modos.includes(c.modo_frases) ? c.modo_frases : 'por_passagem',
      intervalo_minutos: Math.max(1, Math.min(1440, Number(c.intervalo_minutos) || 60)),
      frase_fallback: s(c.frase_fallback || 'Hoje é um ótimo dia para evoluir!', 260),
    };
  }

  if (tipo === 'comunicado') {
    return {
      badge: s(c.badge || 'Comunicado', 50),
      titulo: s(c.titulo || 'Aviso Importante', 120),
      subtitulo: s(c.subtitulo || '', 160),
      mensagem: s(c.mensagem || '', 1200),
      destaque: s(c.destaque || '', 160),
    };
  }

  if (tipo === 'aniversariantes') {
    const lista = Array.isArray(c.lista)
      ? c.lista.slice(0, 50).map((p) => ({
          nome: s(p.nome, 80),
          data: s(p.data, 10), // DD/MM
          foto_url:
            typeof p.foto_url === 'string' && (p.foto_url.startsWith('/uploads/') || p.foto_url.startsWith('/img/') || isSafeExternalUrl(p.foto_url))
              ? p.foto_url.trim()
              : '',
          cargo: s(p.cargo || '', 60),
        }))
      : [];
    return {
      titulo: s(c.titulo || 'Parabéns aos Aniversariantes!', 100),
      subtitulo: s(c.subtitulo || 'Desejamos muita saúde e felicidades!', 160),
      modo: c.modo === 'dia' ? 'dia' : 'mes',
      lista,
    };
  }

  if (tipo === 'promocao') {
    const img =
      typeof c.imagem_url === 'string' && (c.imagem_url.startsWith('/uploads/') || c.imagem_url.startsWith('/img/') || isSafeExternalUrl(c.imagem_url))
        ? c.imagem_url.trim()
        : '';
    return {
      selo: s(c.selo || 'OFERTA', 40),
      produto: s(c.produto || 'Produto em Promoção', 120),
      descricao: s(c.descricao || '', 400),
      imagem_url: img,
      preco_original: s(c.preco_original || '', 40),
      preco_promocional: s(c.preco_promocional || '', 40),
      validade: s(c.validade || '', 80),
    };
  }

  if (tipo === 'informacoes') {
    const subtipos = ['relogio_calendario', 'clima', 'contagem_regressiva', 'comemorativa'];
    return {
      subtipo: subtipos.includes(c.subtipo) ? c.subtipo : 'relogio_calendario',
      titulo: s(c.titulo || 'Informações', 100),
      subtitulo: s(c.subtitulo || '', 160),
      data_alvo: s(c.data_alvo || '', 30), // YYYY-MM-DD ou ISO
      mensagem: s(c.mensagem || '', 400),
    };
  }

  // pagina_externa
  return {
    url_externa: isSafeExternalUrl(c.url_externa) ? c.url_externa.trim() : '',
    fallback_titulo: s(c.fallback_titulo || 'Conteúdo Indisponível', 100),
    fallback_mensagem: s(c.fallback_mensagem || 'Esta página externa não pôde ser carregada neste dispositivo.', 240),
  };
}

async function gerarQrSvg(url) {
  if (!url) return '';
  try {
    return await QRCode.toString(url, {
      type: 'svg',
      margin: 1,
      width: 180,
      color: { dark: '#0f172a', light: '#ffffff' },
    });
  } catch {
    return '';
  }
}

/* =========================
   GET /api/telas-dinamicas/qr/svg — Gera QR SVG offline para prévia no editor
========================= */
router.get('/qr/svg', async (req, res) => {
  const url = String(req.query.url || '').trim();
  if (!url || !isSafeExternalUrl(url)) {
    return res.status(400).json({ erro: 'Informe uma URL http/https válida' });
  }
  const svg = await gerarQrSvg(url);
  res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
  res.send(svg);
});

/* =========================
   POST /api/telas-dinamicas/upload-asset — Upload seguro de logo/fundo/foto
========================= */
router.post('/upload-asset', upload.single('arquivo'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ erro: 'Arquivo não enviado' });
    const sig = validateFileSignature(req.file.buffer, req.file.mimetype, req.file.originalname);
    if (!sig.valid || sig.tipo !== 'imagem') {
      return res.status(400).json({ erro: 'Envie uma imagem válida (JPG, PNG ou WebP).' });
    }
    const url = await uploadToR2(req.file.buffer, req.file.originalname, sig.detectedMime);
    registrarAuditoria(db, req, 'upload_asset_tela_dinamica', 'tela_dinamica', null, { url });
    res.status(201).json({ sucesso: true, url });
  } catch (err) {
    console.error('Erro upload asset tela dinâmica:', err);
    res.status(500).json({ erro: 'Erro ao enviar imagem' });
  }
});

/* =========================
   GET /api/telas-dinamicas — Listar telas e modelos compartilhados
========================= */
router.get('/', async (req, res) => {
  try {
    const empresaId = getEmpresaId(req);
    const { tipo, categoria, ativo, busca, modelos } = req.query;

    let sql = `
      SELECT td.*,
             e.nome as empresa_nome,
             (SELECT COUNT(*) FROM tela_dinamica_tvs tdt WHERE tdt.tela_id = td.id) as tvs_diretas_count,
             (SELECT COUNT(*) FROM midias m WHERE m.tela_dinamica_id = td.id) as playlists_count
      FROM telas_dinamicas td
      LEFT JOIN empresas e ON td.empresa_id = e.id
      WHERE 1=1
    `;
    const params = [];

    if (empresaId) {
      // Cliente vê suas telas + modelos compartilhados (sem ver telas privadas de outros clientes)
      sql += ' AND (td.empresa_id = ? OR (td.eh_modelo = 1 AND td.compartilhado = 1))';
      params.push(empresaId);
    }
    if (tipo && TIPOS_VALIDOS.has(tipo)) {
      sql += ' AND td.tipo = ?';
      params.push(tipo);
    }
    if (categoria) {
      sql += ' AND td.categoria LIKE ?';
      params.push(`%${categoria}%`);
    }
    if (ativo === '1' || ativo === '0') {
      sql += ' AND td.ativo = ?';
      params.push(Number(ativo));
    }
    if (modelos === '1') {
      sql += ' AND td.eh_modelo = 1';
    } else if (modelos === '0') {
      sql += ' AND td.eh_modelo = 0';
    }
    if (busca) {
      sql += ' AND (td.nome LIKE ? OR td.descricao LIKE ? OR td.categoria LIKE ?)';
      const like = `%${busca}%`;
      params.push(like, like, like);
    }

    sql += ' ORDER BY td.eh_modelo DESC, td.atualizado_em DESC';
    const rows = await db.allAsync(sql, params);

    const out = await Promise.all(
      rows.map(async (r) => {
        const tvs = await db.allAsync(
          'SELECT t.id, t.nome FROM tvs t JOIN tela_dinamica_tvs tdt ON t.id = tdt.tv_id WHERE tdt.tela_id = ?',
          [r.id]
        );
        const visual = safeParse(r.visual_json, {});
        const conteudo = safeParse(r.conteudo_json, {});
        return {
          ...r,
          ativo: Boolean(r.ativo),
          eh_modelo: Boolean(r.eh_modelo),
          compartilhado: Boolean(r.compartilhado),
          visual,
          conteudo,
          tvs,
        };
      })
    );

    res.json(out);
  } catch (err) {
    console.error('Erro listar telas dinâmicas:', err);
    res.status(500).json({ erro: 'Erro ao listar telas dinâmicas' });
  }
});

/* =========================
   GET /api/telas-dinamicas/:id
========================= */
router.get('/:id', async (req, res) => {
  try {
    const row = await db.getAsync(
      `SELECT td.*, e.nome as empresa_nome
       FROM telas_dinamicas td
       LEFT JOIN empresas e ON td.empresa_id = e.id
       WHERE td.id = ?`,
      [req.params.id]
    );
    if (!row) return res.status(404).json({ erro: 'Tela dinâmica não encontrada' });

    const isSharedTemplate = row.eh_modelo === 1 && row.compartilhado === 1;
    if (!isSharedTemplate && !podeAcessarEmpresa(req, row.empresa_id)) {
      return res.status(403).json({ erro: 'Sem permissão para acessar esta tela' });
    }

    const tvs = await db.allAsync(
      'SELECT t.id, t.nome FROM tvs t JOIN tela_dinamica_tvs tdt ON t.id = tdt.tv_id WHERE tdt.tela_id = ?',
      [row.id]
    );
    const visual = safeParse(row.visual_json, {});
    const conteudo = safeParse(row.conteudo_json, {});
    const qr_svg = visual.qr_url ? await gerarQrSvg(visual.qr_url) : '';

    res.json({
      ...row,
      ativo: Boolean(row.ativo),
      eh_modelo: Boolean(row.eh_modelo),
      compartilhado: Boolean(row.compartilhado),
      visual,
      conteudo,
      qr_svg,
      tvs,
    });
  } catch (err) {
    res.status(500).json({ erro: 'Erro ao carregar tela dinâmica' });
  }
});

/* =========================
   POST /api/telas-dinamicas — Criar tela dinâmica
========================= */
router.post('/', async (req, res) => {
  const {
    nome,
    descricao,
    tipo,
    categoria,
    empresa_id,
    eh_modelo,
    compartilhado,
    orientacao,
    duracao,
    ativo,
    data_inicio,
    data_fim,
    hora_inicio,
    hora_fim,
    dias_semana,
    visual,
    conteudo,
    tv_ids,
  } = req.body || {};

  if (!nome || !String(nome).trim()) {
    return res.status(400).json({ erro: 'Nome da tela é obrigatório' });
  }
  if (!tipo || !TIPOS_VALIDOS.has(tipo)) {
    return res.status(400).json({ erro: 'Tipo de tela inválido', permitidos: Array.from(TIPOS_VALIDOS) });
  }

  const isSuper = req.usuario.role === 'super_admin';
  const targetEmpresa = isSuper ? (empresa_id === '' ? null : empresa_id || req.usuario.empresa_id) : req.usuario.empresa_id;
  const isModel = eh_modelo ? 1 : 0;
  const isShared = isSuper && isModel && compartilhado ? 1 : 0;

  if (tipo === 'pagina_externa' && conteudo?.url_externa && !isSafeExternalUrl(conteudo.url_externa)) {
    return res.status(400).json({ erro: 'URL externa inválida ou bloqueada por segurança (use https:// público).' });
  }

  try {
    const id = uuidv4();
    const now = Date.now();
    const cleanVisual = sanitizeVisual(visual);
    const cleanConteudo = sanitizeConteudo(tipo, conteudo);

    await db.runAsync(
      `INSERT INTO telas_dinamicas (
        id, empresa_id, nome, descricao, tipo, categoria, eh_modelo, compartilhado,
        orientacao, duracao, ativo, data_inicio, data_fim, hora_inicio, hora_fim, dias_semana,
        visual_json, conteudo_json, versao, criado_em, atualizado_em
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      [
        id,
        targetEmpresa,
        stripHtml(String(nome)).slice(0, 120),
        stripHtml(String(descricao || '')).slice(0, 300),
        tipo,
        stripHtml(String(categoria || 'Geral')).slice(0, 60),
        isModel,
        isShared,
        orientacao === 'vertical' ? 'vertical' : 'horizontal',
        Math.max(5, Math.min(300, Number(duracao) || 15)),
        ativo === false ? 0 : 1,
        data_inicio || null,
        data_fim || null,
        hora_inicio || null,
        hora_fim || null,
        dias_semana || null,
        JSON.stringify(cleanVisual),
        JSON.stringify(cleanConteudo),
        now,
        now,
      ]
    );

    if (Array.isArray(tv_ids) && tv_ids.length > 0) {
      for (const tid of tv_ids) {
        const tv = await db.getAsync('SELECT id, empresa_id FROM tvs WHERE id = ?', [tid]);
        if (tv && podeAcessarEmpresa(req, tv.empresa_id)) {
          await db.runAsync('INSERT OR IGNORE INTO tela_dinamica_tvs (tela_id, tv_id) VALUES (?, ?)', [id, tid]);
        }
      }
    }

    registrarAuditoria(db, req, 'criar_tela_dinamica', 'tela_dinamica', id, { nome, tipo });
    res.status(201).json({
      id,
      nome: stripHtml(String(nome)).slice(0, 120),
      tipo,
      empresa_id: targetEmpresa,
      visual: cleanVisual,
      conteudo: cleanConteudo,
      versao: 1,
    });
  } catch (err) {
    console.error('Erro criar tela dinâmica:', err);
    res.status(500).json({ erro: 'Erro ao criar tela dinâmica' });
  }
});

/* =========================
   PUT /api/telas-dinamicas/:id — Atualizar (incrementa versão para sync remoto automático!)
========================= */
router.put('/:id', async (req, res) => {
  const { id } = req.params;
  try {
    const existing = await db.getAsync('SELECT * FROM telas_dinamicas WHERE id = ?', [id]);
    if (!existing) return res.status(404).json({ erro: 'Tela dinâmica não encontrada' });

    if (existing.empresa_id === null && req.usuario.role !== 'super_admin') {
      return res.status(403).json({ erro: 'Apenas o administrador geral pode editar modelos globais. Duplique o modelo para o seu cliente.' });
    }
    if (existing.empresa_id && !podeAcessarEmpresa(req, existing.empresa_id)) {
      return res.status(403).json({ erro: 'Sem permissão para editar esta tela' });
    }

    const b = req.body || {};
    const tipo = b.tipo && TIPOS_VALIDOS.has(b.tipo) ? b.tipo : existing.tipo;
    if (tipo === 'pagina_externa' && b.conteudo?.url_externa && !isSafeExternalUrl(b.conteudo.url_externa)) {
      return res.status(400).json({ erro: 'URL externa inválida ou bloqueada por segurança.' });
    }

    const visual = b.visual !== undefined ? sanitizeVisual(b.visual) : safeParse(existing.visual_json, {});
    const conteudo = b.conteudo !== undefined ? sanitizeConteudo(tipo, b.conteudo) : safeParse(existing.conteudo_json, {});
    const novaVersao = (existing.versao || 1) + 1;

    await db.runAsync(
      `UPDATE telas_dinamicas
       SET nome = ?, descricao = ?, tipo = ?, categoria = ?, orientacao = ?, duracao = ?, ativo = ?,
           eh_modelo = ?, compartilhado = ?,
           data_inicio = ?, data_fim = ?, hora_inicio = ?, hora_fim = ?, dias_semana = ?,
           visual_json = ?, conteudo_json = ?, versao = ?, atualizado_em = ?
       WHERE id = ?`,
      [
        b.nome !== undefined ? stripHtml(String(b.nome)).slice(0, 120) : existing.nome,
        b.descricao !== undefined ? stripHtml(String(b.descricao)).slice(0, 300) : existing.descricao,
        tipo,
        b.categoria !== undefined ? stripHtml(String(b.categoria)).slice(0, 60) : existing.categoria,
        b.orientacao !== undefined ? (b.orientacao === 'vertical' ? 'vertical' : 'horizontal') : existing.orientacao,
        b.duracao !== undefined ? Math.max(5, Math.min(300, Number(b.duracao) || 15)) : existing.duracao,
        b.ativo !== undefined ? (b.ativo ? 1 : 0) : existing.ativo,
        b.eh_modelo !== undefined ? (b.eh_modelo ? 1 : 0) : existing.eh_modelo,
        req.usuario.role === 'super_admin' && b.compartilhado !== undefined ? (b.compartilhado ? 1 : 0) : existing.compartilhado,
        b.data_inicio !== undefined ? b.data_inicio || null : existing.data_inicio,
        b.data_fim !== undefined ? b.data_fim || null : existing.data_fim,
        b.hora_inicio !== undefined ? b.hora_inicio || null : existing.hora_inicio,
        b.hora_fim !== undefined ? b.hora_fim || null : existing.hora_fim,
        b.dias_semana !== undefined ? b.dias_semana || null : existing.dias_semana,
        JSON.stringify(visual),
        JSON.stringify(conteudo),
        novaVersao,
        Date.now(),
        id,
      ]
    );

    if (Array.isArray(b.tv_ids)) {
      await db.runAsync('DELETE FROM tela_dinamica_tvs WHERE tela_id = ?', [id]);
      for (const tid of b.tv_ids) {
        const tv = await db.getAsync('SELECT id, empresa_id FROM tvs WHERE id = ?', [tid]);
        if (tv && podeAcessarEmpresa(req, tv.empresa_id)) {
          await db.runAsync('INSERT OR IGNORE INTO tela_dinamica_tvs (tela_id, tv_id) VALUES (?, ?)', [id, tid]);
        }
      }
    }

    // Atualizar duração/nome nas mídias vinculadas a esta tela
    if (b.nome !== undefined || b.duracao !== undefined) {
      await db.runAsync(
        'UPDATE midias SET nome = COALESCE(?, nome), duracao = COALESCE(?, duracao) WHERE tela_dinamica_id = ?',
        [b.nome ? stripHtml(String(b.nome)).slice(0, 120) : null, b.duracao ? Number(b.duracao) : null, id]
      );
    }

    registrarAuditoria(db, req, 'atualizar_tela_dinamica', 'tela_dinamica', id, { versao: novaVersao });
    res.json({ sucesso: true, versao: novaVersao });
  } catch (err) {
    console.error('Erro atualizar tela dinâmica:', err);
    res.status(500).json({ erro: 'Erro ao atualizar tela dinâmica' });
  }
});

/* =========================
   POST /api/telas-dinamicas/:id/duplicar — Duplicar tela ou clonar modelo para um cliente
========================= */
router.post('/:id/duplicar', async (req, res) => {
  const { id } = req.params;
  try {
    const orig = await db.getAsync('SELECT * FROM telas_dinamicas WHERE id = ?', [id]);
    if (!orig) return res.status(404).json({ erro: 'Tela ou modelo não encontrado' });

    const isSharedTemplate = orig.eh_modelo === 1 && orig.compartilhado === 1;
    if (!isSharedTemplate && !podeAcessarEmpresa(req, orig.empresa_id)) {
      return res.status(403).json({ erro: 'Sem permissão para duplicar esta tela' });
    }

    const targetEmpresa =
      req.usuario.role === 'super_admin'
        ? req.body?.empresa_id || orig.empresa_id || req.usuario.empresa_id
        : req.usuario.empresa_id;

    const novoId = uuidv4();
    const novoNome = stripHtml(String(req.body?.nome || `${orig.nome} (Cópia)`)).slice(0, 120);
    const now = Date.now();

    await db.runAsync(
      `INSERT INTO telas_dinamicas (
        id, empresa_id, nome, descricao, tipo, categoria, eh_modelo, compartilhado,
        orientacao, duracao, ativo, data_inicio, data_fim, hora_inicio, hora_fim, dias_semana,
        visual_json, conteudo_json, versao, criado_em, atualizado_em
      ) VALUES (?, ?, ?, ?, ?, ?, 0, 0, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      [
        novoId,
        targetEmpresa,
        novoNome,
        orig.descricao,
        orig.tipo,
        orig.categoria,
        orig.orientacao,
        orig.duracao,
        orig.data_inicio,
        orig.data_fim,
        orig.hora_inicio,
        orig.hora_fim,
        orig.dias_semana,
        orig.visual_json,
        orig.conteudo_json,
        now,
        now,
      ]
    );

    registrarAuditoria(db, req, 'duplicar_tela_dinamica', 'tela_dinamica', novoId, { origem: id, empresa_id: targetEmpresa });
    const created = await db.getAsync('SELECT * FROM telas_dinamicas WHERE id = ?', [novoId]);
    res.status(201).json({
      ...created,
      visual: safeParse(created.visual_json, {}),
      conteudo: safeParse(created.conteudo_json, {}),
    });
  } catch (err) {
    console.error('Erro duplicar tela dinâmica:', err);
    res.status(500).json({ erro: 'Erro ao duplicar tela dinâmica' });
  }
});

/* =========================
   DELETE /api/telas-dinamicas/:id — Remove tela e trata referências nas playlists
========================= */
router.delete('/:id', async (req, res) => {
  const { id } = req.params;
  try {
    const existing = await db.getAsync('SELECT * FROM telas_dinamicas WHERE id = ?', [id]);
    if (!existing) return res.status(404).json({ erro: 'Tela dinâmica não encontrada' });

    if (existing.empresa_id === null && req.usuario.role !== 'super_admin') {
      return res.status(403).json({ erro: 'Apenas o administrador geral pode excluir modelos globais.' });
    }
    if (existing.empresa_id && !podeAcessarEmpresa(req, existing.empresa_id)) {
      return res.status(403).json({ erro: 'Sem permissão para excluir esta tela' });
    }

    let referenciasRemovidas = 0;
    await db.withTransaction(async () => {
      const delMidias = await db.runAsync('DELETE FROM midias WHERE tela_dinamica_id = ?', [id]);
      referenciasRemovidas = delMidias.changes;
      await db.runAsync('DELETE FROM tela_dinamica_tvs WHERE tela_id = ?', [id]);
      await db.runAsync('DELETE FROM telas_dinamicas WHERE id = ?', [id]);
    });

    registrarAuditoria(db, req, 'excluir_tela_dinamica', 'tela_dinamica', id, { referenciasRemovidas });
    res.json({ sucesso: true, referencias_removidas: referenciasRemovidas });
  } catch (err) {
    console.error('Erro excluir tela dinâmica:', err);
    res.status(500).json({ erro: 'Erro ao excluir tela dinâmica' });
  }
});

/* =========================
   POST /api/telas-dinamicas/:id/campanha/:campanhaId — Adicionar na playlist como dynamic_screen
========================= */
router.post('/:id/campanha/:campanhaId', async (req, res) => {
  const { id, campanhaId } = req.params;
  try {
    const [tela, camp] = await Promise.all([
      db.getAsync('SELECT * FROM telas_dinamicas WHERE id = ?', [id]),
      db.getAsync('SELECT * FROM campanhas WHERE id = ?', [campanhaId]),
    ]);
    if (!tela || !camp) return res.status(404).json({ erro: 'Tela dinâmica ou campanha não encontrada' });

    const isShared = tela.eh_modelo === 1 && tela.compartilhado === 1;
    if (!isShared && !podeAcessarEmpresa(req, tela.empresa_id)) return res.status(403).json({ erro: 'Sem permissão na tela' });
    if (!podeAcessarEmpresa(req, camp.empresa_id)) return res.status(403).json({ erro: 'Sem permissão na campanha' });

    const midiaId = uuidv4();
    const duracao = Number(req.body?.duracao) || tela.duracao || 15;
    await db.runAsync(
      `INSERT INTO midias (
        id, campanha_id, empresa_id, nome, tipo, url, tela_dinamica_id, duracao, regiao,
        ativo, ordem, data_inicio, data_fim, hora_inicio, hora_fim, dias_semana,
        status_processamento, criado_em
      ) VALUES (?, ?, ?, ?, 'dynamic_screen', NULL, ?, ?, 'Todas', 1, ?, ?, ?, ?, ?, ?, 'pronto', ?)`,
      [
        midiaId,
        campanhaId,
        camp.empresa_id,
        tela.nome,
        tela.id,
        duracao,
        Date.now(),
        req.body?.data_inicio || tela.data_inicio || null,
        req.body?.data_fim || tela.data_fim || null,
        req.body?.hora_inicio || tela.hora_inicio || null,
        req.body?.hora_fim || tela.hora_fim || null,
        req.body?.dias_semana || tela.dias_semana || null,
        Date.now(),
      ]
    );

    registrarAuditoria(db, req, 'adicionar_tela_dinamica_campanha', 'campanha', campanhaId, { tela_id: id, midia_id: midiaId });
    res.status(201).json({ sucesso: true, id: midiaId, tipo: 'dynamic_screen', tela_dinamica_id: tela.id });
  } catch (err) {
    console.error('Erro adicionar tela dinâmica na campanha:', err);
    res.status(500).json({ erro: 'Erro ao adicionar tela dinâmica na playlist' });
  }
});

module.exports = router;
module.exports.gerarQrSvg = gerarQrSvg;
module.exports.isSafeExternalUrl = isSafeExternalUrl;
