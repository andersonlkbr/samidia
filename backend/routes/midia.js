const express = require('express');
const crypto = require('crypto');
const path = require('path');
const multer = require('multer');
const { v4: uuidv4 } = require('uuid');
const router = express.Router();

const db = require('../database');
const { getEmpresaId, podeAcessarEmpresa } = require('../middleware/auth');
const { validateFileSignature, sanitizeSafeHtml, registrarAuditoria } = require('../middleware/security');
const { uploadToR2, deleteFromR2 } = require('../utils/uploadR2');
const { enqueueMediaJob } = require('../services/mediaQueue');

const MAX_UPLOAD_BYTES = (Number(process.env.MAX_UPLOAD_MB) || 150) * 1024 * 1024;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES },
});

/* =========================
   GET / — Biblioteca completa de mídias da empresa
========================= */
router.get('/', async (req, res) => {
  try {
    const empresaId = getEmpresaId(req);
    const { tipo, busca } = req.query;

    let sql = `
      SELECT m.*, c.nome as campanha_nome, c.empresa_id as camp_empresa_id
      FROM midias m
      LEFT JOIN campanhas c ON m.campanha_id = c.id
      WHERE 1=1
    `;
    const params = [];

    if (empresaId) {
      sql += ' AND (m.empresa_id = ? OR c.empresa_id = ?)';
      params.push(empresaId, empresaId);
    }
    if (tipo && ['imagem', 'video', 'texto', 'html'].includes(tipo)) {
      sql += ' AND m.tipo = ?';
      params.push(tipo);
    }
    if (busca) {
      sql += ' AND (m.nome LIKE ? OR m.url LIKE ? OR c.nome LIKE ?)';
      const like = `%${busca}%`;
      params.push(like, like, like);
    }

    sql += ' ORDER BY m.criado_em DESC, m.ordem ASC';
    const rows = await db.allAsync(sql, params);
    res.json(
      rows.map((r) => ({
        ...r,
        nome: r.nome || (r.url ? r.url.split('/').pop() : 'Conteúdo'),
        variantes: r.variantes_json ? safeParse(r.variantes_json) : null,
      }))
    );
  } catch (err) {
    console.error('Erro biblioteca midias:', err);
    res.status(500).json({ erro: 'Erro ao listar biblioteca de mídias' });
  }
});

/* =========================
   LISTAR MÍDIAS POR CAMPANHA
========================= */
router.get('/campanha/:campanhaId', async (req, res) => {
  const { campanhaId } = req.params;
  try {
    const campanha = await db.getAsync('SELECT id, empresa_id FROM campanhas WHERE id = ?', [campanhaId]);
    if (!campanha) return res.status(404).json({ erro: 'Campanha não encontrada' });
    if (!podeAcessarEmpresa(req, campanha.empresa_id)) {
      return res.status(403).json({ erro: 'Sem permissão' });
    }

    const rows = await db.allAsync(
      'SELECT * FROM midias WHERE campanha_id = ? ORDER BY ordem ASC',
      [campanhaId]
    );
    res.json(
      rows.map((r) => ({
        ...r,
        nome: r.nome || (r.url ? r.url.split('/').pop() : 'Conteúdo'),
        variantes: r.variantes_json ? safeParse(r.variantes_json) : null,
      }))
    );
  } catch (err) {
    console.error('Erro listar mídias por campanha:', err);
    res.status(500).json({ erro: 'Erro ao listar mídias' });
  }
});

/* =========================
   LISTAR MÍDIAS POR TV (compatibilidade)
========================= */
router.get('/tv/:tvId', async (req, res) => {
  const { tvId } = req.params;
  try {
    const tv = await db.getAsync('SELECT id, empresa_id FROM tvs WHERE id = ?', [tvId]);
    if (!tv) return res.status(404).json({ erro: 'TV não encontrada' });
    if (!podeAcessarEmpresa(req, tv.empresa_id)) {
      return res.status(403).json({ erro: 'Sem permissão' });
    }

    const rows = await db.allAsync(
      `SELECT m.* FROM midias m
       LEFT JOIN campanha_tvs ct ON m.campanha_id = ct.campanha_id
       WHERE (ct.tv_id = ? OR m.tv_id = ?)
       ORDER BY m.ordem ASC`,
      [tvId, tvId]
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ erro: 'Erro ao listar mídias por TV' });
  }
});

/* =========================
   CRIAR SLIDE DE TEXTO / COMUNICADO / HTML NA CAMPANHA
========================= */
router.post('/campanha/:campanhaId/conteudo', async (req, res) => {
  const { campanhaId } = req.params;
  const { tipo, nome, conteudo_texto, duracao, regiao, data_inicio, data_fim, hora_inicio, hora_fim, dias_semana } =
    req.body || {};

  if (!['texto', 'html'].includes(tipo)) {
    return res.status(400).json({ erro: 'Tipo deve ser "texto" ou "html"' });
  }
  if (!conteudo_texto || !String(conteudo_texto).trim()) {
    return res.status(400).json({ erro: 'Conteúdo é obrigatório' });
  }

  try {
    const campanha = await db.getAsync('SELECT id, empresa_id FROM campanhas WHERE id = ?', [campanhaId]);
    if (!campanha) return res.status(404).json({ erro: 'Campanha não encontrada' });
    if (!podeAcessarEmpresa(req, campanha.empresa_id)) return res.status(403).json({ erro: 'Sem permissão' });

    const id = uuidv4();
    const safeContent = tipo === 'html' ? sanitizeSafeHtml(String(conteudo_texto)) : String(conteudo_texto).trim();
    const sha256 = crypto.createHash('sha256').update(safeContent).digest('hex');
    const ordem = Date.now();

    await db.runAsync(
      `INSERT INTO midias (
        id, campanha_id, empresa_id, nome, tipo, url, conteudo_texto, duracao, regiao,
        ativo, ordem, data_inicio, data_fim, hora_inicio, hora_fim, dias_semana,
        tamanho_bytes, sha256, status_processamento, criado_em
      ) VALUES (?, ?, ?, ?, ?, NULL, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, 'pronto', ?)`,
      [
        id,
        campanhaId,
        campanha.empresa_id,
        nome ? String(nome).trim() : tipo === 'html' ? 'Página HTML' : 'Comunicado',
        tipo,
        safeContent,
        Number(duracao) || 12,
        regiao || 'Todas',
        ordem,
        data_inicio || null,
        data_fim || null,
        hora_inicio || null,
        hora_fim || null,
        dias_semana || null,
        Buffer.byteLength(safeContent, 'utf8'),
        sha256,
        Date.now(),
      ]
    );

    registrarAuditoria(db, req, 'criar_slide_conteudo', 'midia', id, { tipo, campanhaId });
    res.status(201).json({ sucesso: true, id, tipo, nome });
  } catch (err) {
    console.error('Erro criar conteúdo:', err);
    res.status(500).json({ erro: 'Erro ao salvar conteúdo' });
  }
});

/* =========================
   UPLOAD DE MÍDIA (para uma campanha)
   Com validação de magic bytes, SHA-256 e fila FFmpeg assíncrona
========================= */
router.post('/campanha/:campanhaId', upload.single('arquivo'), async (req, res) => {
  try {
    const { campanhaId } = req.params;
    const { nome, duracao, regiao, data_inicio, data_fim, hora_inicio, hora_fim, dias_semana } = req.body || {};

    if (!req.file) return res.status(400).json({ erro: 'Arquivo não enviado' });

    const campanha = await db.getAsync('SELECT id, empresa_id FROM campanhas WHERE id = ?', [campanhaId]);
    if (!campanha) return res.status(404).json({ erro: 'Campanha não encontrada' });
    if (!podeAcessarEmpresa(req, campanha.empresa_id)) {
      return res.status(403).json({ erro: 'Sem permissão para enviar mídia nesta campanha' });
    }

    // Validação rigorosa de assinatura binária (magic bytes)
    const sig = validateFileSignature(req.file.buffer, req.file.mimetype, req.file.originalname);
    if (!sig.valid) {
      return res.status(400).json({ erro: sig.reason });
    }

    const id = uuidv4();
    const tipo = sig.tipo;
    const sha256 = crypto.createHash('sha256').update(req.file.buffer).digest('hex');
    const tamanhoBytes = req.file.buffer.length;
    const nomeFinal = (nome && String(nome).trim()) || req.file.originalname || `midia.${sig.ext}`;

    const url = await uploadToR2(req.file.buffer, req.file.originalname, sig.detectedMime);
    const ordem = Date.now();
    const isLocalFile = url.startsWith('/uploads/midia/');
    const localPath = isLocalFile
      ? path.join(__dirname, '../../public/uploads/midia', path.basename(url))
      : null;

    await db.runAsync(
      `INSERT INTO midias (
        id, campanha_id, empresa_id, nome, tipo, url, duracao, regiao, ativo, ordem,
        data_inicio, data_fim, hora_inicio, hora_fim, dias_semana,
        tamanho_bytes, sha256, mime_type, status_processamento, criado_em
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        campanhaId,
        campanha.empresa_id,
        nomeFinal,
        tipo,
        url,
        Number(duracao) || (tipo === 'video' ? 15 : 10),
        regiao || 'Todas',
        ordem,
        data_inicio || null,
        data_fim || null,
        hora_inicio || null,
        hora_fim || null,
        dias_semana || null,
        tamanhoBytes,
        sha256,
        sig.detectedMime,
        isLocalFile ? 'pendente' : 'pronto',
        Date.now(),
      ]
    );

    // Enfileira processamento FFmpeg sem bloquear a resposta HTTP
    if (isLocalFile && localPath) {
      enqueueMediaJob({ midiaId: id, localPath, tipo, originalUrl: url });
    }

    registrarAuditoria(db, req, 'upload_midia', 'midia', id, { nome: nomeFinal, tipo, tamanhoBytes });
    res.status(201).json({
      sucesso: true,
      id,
      nome: nomeFinal,
      url,
      tipo,
      sha256,
      tamanho_bytes: tamanhoBytes,
    });
  } catch (err) {
    console.error('Erro upload mídia:', err);
    res.status(500).json({ erro: 'Erro no upload da mídia' });
  }
});

/* =========================
   REUTILIZAR MÍDIA DA BIBLIOTECA EM OUTRA CAMPANHA
========================= */
router.post('/campanha/:campanhaId/reutilizar', async (req, res) => {
  const { campanhaId } = req.params;
  const { midia_id } = req.body || {};
  if (!midia_id) return res.status(400).json({ erro: 'midia_id é obrigatório' });

  try {
    const [campanha, orig] = await Promise.all([
      db.getAsync('SELECT id, empresa_id FROM campanhas WHERE id = ?', [campanhaId]),
      db.getAsync('SELECT * FROM midias WHERE id = ?', [midia_id]),
    ]);
    if (!campanha || !orig) return res.status(404).json({ erro: 'Campanha ou mídia não encontrada' });
    if (!podeAcessarEmpresa(req, campanha.empresa_id) || !podeAcessarEmpresa(req, orig.empresa_id)) {
      return res.status(403).json({ erro: 'Sem permissão' });
    }

    const id = uuidv4();
    await db.runAsync(
      `INSERT INTO midias (
        id, campanha_id, empresa_id, nome, tipo, url, conteudo_texto, duracao, regiao,
        ativo, ordem, tamanho_bytes, sha256, thumbnail_url, mime_type,
        largura, altura, codec_video, status_processamento, variantes_json, criado_em
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        campanhaId,
        campanha.empresa_id,
        orig.nome,
        orig.tipo,
        orig.url,
        orig.conteudo_texto,
        orig.duracao,
        orig.regiao,
        Date.now(),
        orig.tamanho_bytes,
        orig.sha256,
        orig.thumbnail_url,
        orig.mime_type,
        orig.largura,
        orig.altura,
        orig.codec_video,
        orig.status_processamento,
        orig.variantes_json,
        Date.now(),
      ]
    );
    res.status(201).json({ sucesso: true, id });
  } catch (err) {
    res.status(500).json({ erro: 'Erro ao reutilizar mídia' });
  }
});

/* =========================
   UPLOAD LEGADO (por TV)
========================= */
router.post('/tv/:tvId', upload.single('arquivo'), async (req, res) => {
  try {
    const { tvId } = req.params;
    const { duracao, regiao, data_inicio, data_fim, hora_inicio, hora_fim, dias_semana } = req.body || {};

    if (!req.file) return res.status(400).json({ erro: 'Arquivo não enviado' });
    const tv = await db.getAsync('SELECT id, empresa_id FROM tvs WHERE id = ?', [tvId]);
    if (!tv) return res.status(404).json({ erro: 'TV não encontrada' });
    if (!podeAcessarEmpresa(req, tv.empresa_id)) return res.status(403).json({ erro: 'Sem permissão' });

    const sig = validateFileSignature(req.file.buffer, req.file.mimetype, req.file.originalname);
    if (!sig.valid) return res.status(400).json({ erro: sig.reason });

    const id = uuidv4();
    const sha256 = crypto.createHash('sha256').update(req.file.buffer).digest('hex');
    const url = await uploadToR2(req.file.buffer, req.file.originalname, sig.detectedMime);

    await db.runAsync(
      `INSERT INTO midias (
        id, tv_id, empresa_id, nome, tipo, url, duracao, regiao, ativo, ordem,
        data_inicio, data_fim, hora_inicio, hora_fim, dias_semana,
        tamanho_bytes, sha256, mime_type, status_processamento, criado_em
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pronto', ?)`,
      [
        id,
        tvId,
        tv.empresa_id,
        req.file.originalname,
        sig.tipo,
        url,
        Number(duracao) || 10,
        regiao || 'Todas',
        Date.now(),
        data_inicio || null,
        data_fim || null,
        hora_inicio || null,
        hora_fim || null,
        dias_semana || null,
        req.file.buffer.length,
        sha256,
        sig.detectedMime,
        Date.now(),
      ]
    );
    res.status(201).json({ sucesso: true, id, url, tipo: sig.tipo });
  } catch (err) {
    console.error('Erro upload legado:', err);
    res.status(500).json({ erro: 'Erro no upload da mídia' });
  }
});

/* =========================
   ORDENAR MÍDIAS (Drag & Drop)
========================= */
router.put('/ordenar', async (req, res) => {
  const { ids } = req.body || {};
  if (!ids || !Array.isArray(ids)) {
    return res.status(400).json({ erro: 'Dados inválidos' });
  }

  try {
    await db.withTransaction(async () => {
      for (let i = 0; i < ids.length; i++) {
        await db.runAsync('UPDATE midias SET ordem = ? WHERE id = ?', [i, ids[i]]);
      }
    });
    res.json({ sucesso: true });
  } catch (err) {
    console.error('Erro ordenar mídias:', err);
    res.status(500).json({ erro: 'Erro ao salvar ordem' });
  }
});

/* =========================
   ATUALIZAR MÍDIA
========================= */
router.put('/:id', async (req, res) => {
  const { id } = req.params;
  try {
    const midia = await db.getAsync(
      `SELECT m.*, c.empresa_id as camp_emp FROM midias m LEFT JOIN campanhas c ON m.campanha_id = c.id WHERE m.id = ?`,
      [id]
    );
    if (!midia) return res.status(404).json({ erro: 'Mídia não encontrada' });
    if (!podeAcessarEmpresa(req, midia.empresa_id || midia.camp_emp)) {
      return res.status(403).json({ erro: 'Sem permissão' });
    }

    const allowed = ['nome', 'ativo', 'duracao', 'regiao', 'conteudo_texto', 'data_inicio', 'data_fim', 'hora_inicio', 'hora_fim', 'dias_semana'];
    const campos = [];
    const valores = [];

    for (const k of allowed) {
      if (req.body[k] !== undefined) {
        campos.push(`${k} = ?`);
        let v = req.body[k];
        if (k === 'ativo') v = v ? 1 : 0;
        else if (k === 'conteudo_texto' && midia.tipo === 'html') v = sanitizeSafeHtml(String(v));
        else if (['data_inicio', 'data_fim', 'hora_inicio', 'hora_fim', 'dias_semana'].includes(k)) v = v || null;
        valores.push(v);
      }
    }

    if (campos.length === 0) return res.status(400).json({ erro: 'Nenhum campo para atualizar' });

    valores.push(id);
    await db.runAsync(`UPDATE midias SET ${campos.join(', ')} WHERE id = ?`, valores);
    res.json({ sucesso: true });
  } catch (err) {
    console.error('Erro atualizar mídia:', err);
    res.status(500).json({ erro: 'Erro ao atualizar mídia' });
  }
});

/* =========================
   EXCLUIR MÍDIA
========================= */
router.delete('/:id', async (req, res) => {
  const { id } = req.params;
  try {
    const midia = await db.getAsync(
      `SELECT m.*, c.empresa_id as camp_emp FROM midias m LEFT JOIN campanhas c ON m.campanha_id = c.id WHERE m.id = ?`,
      [id]
    );
    if (!midia) return res.status(404).json({ erro: 'Mídia não encontrada' });
    if (!podeAcessarEmpresa(req, midia.empresa_id || midia.camp_emp)) {
      return res.status(403).json({ erro: 'Sem permissão' });
    }

    await db.runAsync('DELETE FROM midias WHERE id = ?', [id]);

    // Apaga arquivo apenas se nenhuma outra mídia referenciar a mesma URL
    if (midia.url) {
      const refs = await db.getAsync('SELECT COUNT(*) as n FROM midias WHERE url = ?', [midia.url]);
      if (!refs || refs.n === 0) {
        deleteFromR2(midia.url).catch(() => {});
      }
    }

    registrarAuditoria(db, req, 'excluir_midia', 'midia', id, { nome: midia.nome });
    res.json({ sucesso: true });
  } catch (err) {
    console.error('Erro excluir mídia:', err);
    res.status(500).json({ erro: 'Erro ao excluir mídia' });
  }
});

// Middleware de erro do Multer (arquivo acima do limite)
router.use((err, req, res, next) => {
  if (err && err.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({ erro: `Arquivo excede o limite máximo permitido (${Math.round(MAX_UPLOAD_BYTES / 1048576)} MB)` });
  }
  next(err);
});

function safeParse(str) {
  try {
    return JSON.parse(str);
  } catch {
    return null;
  }
}

module.exports = router;
