const express = require('express');
const crypto = require('crypto');
const router = express.Router();
const db = require('../database');
const { autenticarDispositivo } = require('../middleware/auth');
const { gerarQrSvg } = require('./telasDinamicas');

/* =========================
   AVALIADOR DE AGENDAMENTO COM FUSO HORÁRIO DA TELA
   Padrão local: America/Fortaleza
========================= */
function getZonedNow(timezone = 'America/Fortaleza') {
  const now = new Date();
  let tz = timezone || 'America/Fortaleza';
  try {
    new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(now);
  } catch {
    tz = 'America/Fortaleza';
  }

  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    weekday: 'short',
    hour12: false,
  }).formatToParts(now);

  const map = {};
  for (const p of parts) map[p.type] = p.value;

  const weekdayMap = { Sun: '0', Mon: '1', Tue: '2', Wed: '3', Thu: '4', Fri: '5', Sat: '6' };
  const hour = map.hour === '24' ? '00' : map.hour;

  return {
    hoje: `${map.year}-${map.month}-${map.day}`, // YYYY-MM-DD
    diaMes: `${map.day}/${map.month}`, // DD/MM
    mes: map.month,
    horaAtual: `${hour}:${map.minute}`, // HH:MM
    horaNum: parseInt(hour, 10) || 0,
    diaSemana: weekdayMap[map.weekday] ?? String(now.getDay()),
    timezone: tz,
  };
}

function isWithinSchedule(item, zoned) {
  if (item.data_inicio && item.data_inicio > zoned.hoje) return false;
  if (item.data_fim && item.data_fim < zoned.hoje) return false;

  if (item.hora_inicio && item.hora_fim) {
    if (item.hora_inicio <= item.hora_fim) {
      if (zoned.horaAtual < item.hora_inicio || zoned.horaAtual > item.hora_fim) return false;
    } else {
      if (zoned.horaAtual < item.hora_inicio && zoned.horaAtual > item.hora_fim) return false;
    }
  } else if (item.hora_inicio && zoned.horaAtual < item.hora_inicio) {
    return false;
  } else if (item.hora_fim && zoned.horaAtual > item.hora_fim) {
    return false;
  }

  if (item.dias_semana) {
    const allowed = String(item.dias_semana)
      .split(',')
      .map((d) => d.trim())
      .filter(Boolean);
    if (allowed.length > 0 && !allowed.includes(zoned.diaSemana)) return false;
  }

  return true;
}

function selectBestUrl(midia, perfilPreferido) {
  if (!midia.variantes_json) return midia.url;
  try {
    const variantes = JSON.parse(midia.variantes_json);
    const ordemFallback = {
      economico: ['economico', 'legado', 'padrao', 'original'],
      legado: ['legado', 'economico', 'padrao', 'original'],
      padrao: ['padrao', 'legado', 'original'],
      alta: ['original', 'padrao', 'legado'],
    };
    const lista = ordemFallback[perfilPreferido] || ordemFallback.padrao;
    for (const p of lista) {
      if (variantes[p]) return variantes[p];
    }
  } catch (_) {}
  return midia.url;
}

function safeJson(str, fb = {}) {
  try {
    return typeof str === 'string' ? JSON.parse(str) : str || fb;
  } catch {
    return fb;
  }
}

async function resolveDynamicPayload(telaRow, tvEmpresaId, zoned) {
  if (!telaRow || !telaRow.ativo) return null;
  if (!isWithinSchedule(telaRow, zoned)) return null;

  const visual = safeJson(telaRow.visual_json, {});
  const conteudo = safeJson(telaRow.conteudo_json, {});
  const qrSvg = visual.qr_url ? await gerarQrSvg(visual.qr_url) : '';

  let frasesLista = [];
  if (telaRow.tipo === 'motivacional' && conteudo.categoria_frases_id) {
    const rows = await db.allAsync(
      `SELECT id, texto, autor, periodo_horario, data_especifica
       FROM frases
       WHERE categoria_id = ? AND ativo = 1
         AND (compartilhada = 1 OR empresa_id = ? OR empresa_id IS NULL)
       ORDER BY ordem ASC, criado_em ASC`,
      [conteudo.categoria_frases_id, tvEmpresaId || '']
    );
    frasesLista = rows || [];
  }

  return {
    id: telaRow.id,
    nome: telaRow.nome,
    tipo_modelo: telaRow.tipo,
    orientacao: telaRow.orientacao || 'horizontal',
    versao: telaRow.versao || 1,
    visual,
    conteudo,
    qr_svg: qrSvg,
    frases_lista: frasesLista,
  };
}

/* =========================
   GET /api/playlist/:tv
   Manifesto versionado com ETag/304, prioridades, emergência,
   contingência, fuso horário, perfil de vídeo e dynamic_screen
========================= */
router.get('/:tv', autenticarDispositivo, async (req, res) => {
  const { tv } = req.params;

  try {
    const tvRow = await db.getAsync(
      `SELECT id, empresa_id, nome, cidade, estado, regiao, orientacao, resolucao, escala_tela, margem_overscan, modo_exibicao, rotacao,
              timezone, heartbeat_interval, sync_interval, perfil_video,
              noticias_frequencia, clima_frequencia, noticias_duracao, clima_duracao,
              noticias_escopo, noticias_feeds,
              exibir_noticias, exibir_clima, exibir_relogio, ticker_texto,
              tela_contingencia_texto, tema_cor, tema_texto, logo, volume
       FROM tvs WHERE id = ?`,
      [tv]
    );

    const zoned = getZonedNow(tvRow?.timezone || 'America/Fortaleza');
    const perfil = req.query.perfil || tvRow?.perfil_video || 'padrao';

    // 1. Campanhas ativas vinculadas à TV
    const campanhas = await db.allAsync(
      `SELECT c.*
       FROM campanhas c
       INNER JOIN campanha_tvs ct ON c.id = ct.campanha_id
       WHERE ct.tv_id = ? AND c.ativo = 1
       ORDER BY c.emergencial DESC, c.prioridade DESC, c.criado_em DESC`,
      [tv]
    );

    const campanhasAgendadas = campanhas.filter((c) => isWithinSchedule(c, zoned));
    const emergenciais = campanhasAgendadas.filter((c) => c.emergencial === 1);
    const normais = campanhasAgendadas.filter((c) => c.emergencial !== 1 && c.contingencia !== 1);
    const contingencias = campanhasAgendadas.filter((c) => c.contingencia === 1);

    async function fetchMidiasForCampanhas(listaCampanhas) {
      if (!listaCampanhas.length) return [];
      const result = [];
      for (const camp of listaCampanhas) {
        const rows = await db.allAsync(
          `SELECT * FROM midias WHERE campanha_id = ? AND ativo = 1 ORDER BY ordem ASC`,
          [camp.id]
        );
        const filtradas = rows.filter((m) => isWithinSchedule(m, zoned));
        for (const m of filtradas) {
          result.push({ ...m, _campanha: camp });
        }
      }
      return result;
    }

    let modoAtivo = 'normal';
    let midiasSelecionadas = [];

    // Prioridade 1: Campanhas emergenciais
    if (emergenciais.length > 0) {
      midiasSelecionadas = await fetchMidiasForCampanhas(emergenciais);
      if (midiasSelecionadas.length > 0) modoAtivo = 'emergencial';
    }

    // Prioridade 2: Campanhas normais + mídias legadas diretas + telas dinâmicas vinculadas diretamente à TV
    if (midiasSelecionadas.length === 0) {
      const midiasNormais = await fetchMidiasForCampanhas(normais);
      const midiasLegado = await db.allAsync(
        `SELECT * FROM midias
         WHERE tv_id = ? AND ativo = 1 AND (campanha_id IS NULL OR campanha_id = '')
         ORDER BY ordem ASC`,
        [tv]
      );
      const legadoFiltrado = midiasLegado.filter((m) => isWithinSchedule(m, zoned));
      midiasSelecionadas = [...midiasNormais, ...legadoFiltrado];

      // Telas dinâmicas vinculadas diretamente à TV (fora de campanhas)
      const telasDiretas = await db.allAsync(
        `SELECT td.*
         FROM telas_dinamicas td
         INNER JOIN tela_dinamica_tvs tdt ON td.id = tdt.tela_id
         WHERE tdt.tv_id = ? AND td.ativo = 1
         ORDER BY td.atualizado_em DESC`,
        [tv]
      );
      for (const td of telasDiretas) {
        midiasSelecionadas.push({
          id: `dyn_direct_${td.id}`,
          campanha_id: null,
          nome: td.nome,
          tipo: 'dynamic_screen',
          tela_dinamica_id: td.id,
          duracao: td.duracao || 15,
          _telaRow: td,
        });
      }
    }

    // Prioridade 3: Campanha de contingência
    if (midiasSelecionadas.length === 0 && contingencias.length > 0) {
      midiasSelecionadas = await fetchMidiasForCampanhas(contingencias);
      if (midiasSelecionadas.length > 0) modoAtivo = 'contingencia';
    }

    // Deduplicar e montar manifesto final
    const seen = new Set();
    const seenDynamicIds = new Set();
    const playlist = [];
    const shuffle = normais.some((c) => c.modo_reproducao === 'aleatorio') && modoAtivo === 'normal';

    for (const m of midiasSelecionadas) {
      if (seen.has(m.id)) continue;
      seen.add(m.id);

      const tipo = m.tipo || 'imagem';

      if (tipo === 'dynamic_screen') {
        const dynRefId = m._telaRow?.id || m.tela_dinamica_id;
        if (dynRefId && seenDynamicIds.has(dynRefId)) continue;

        const telaRow =
          m._telaRow ||
          (m.tela_dinamica_id
            ? await db.getAsync('SELECT * FROM telas_dinamicas WHERE id = ?', [m.tela_dinamica_id])
            : null);
        const dyn = await resolveDynamicPayload(telaRow, tvRow?.empresa_id, zoned);
        if (!dyn) continue; // Tela dinâmica desativada ou fora do agendamento
        seenDynamicIds.add(dyn.id);

        playlist.push({
          id: m.id,
          campanha_id: m.campanha_id || null,
          campanha_nome: m._campanha?.nome || null,
          nome: dyn.nome || m.nome || 'Tela Dinâmica',
          tipo: 'dynamic_screen',
          duracao: m.duracao || telaRow.duracao || 15,
          dynamic_screen: dyn,
          // URLs de assets visuais para cache offline automático no player moderno
          cache_assets: [
            dyn.visual?.logo_url,
            dyn.visual?.bg_imagem,
            dyn.conteudo?.imagem_url,
            ...((dyn.conteudo?.lista || []).map((p) => p.foto_url)),
          ].filter(Boolean),
        });
        continue;
      }

      if ((tipo === 'imagem' || tipo === 'video') && !m.url) continue;

      playlist.push({
        id: m.id,
        campanha_id: m.campanha_id || null,
        campanha_nome: m._campanha?.nome || null,
        nome: m.nome || (m.url ? m.url.split('/').pop() : 'Slide'),
        tipo,
        url: tipo === 'video' ? selectBestUrl(m, perfil) : m.url || null,
        url_original: m.url || null,
        conteudo_texto: m.conteudo_texto || null,
        duracao: m.duracao || (tipo === 'video' ? 20 : 10),
        sha256: m.sha256 || null,
        tamanho_bytes: m.tamanho_bytes || 0,
        thumbnail_url: m.thumbnail_url || null,
      });
    }

    if (playlist.length === 0) {
      modoAtivo = 'fallback';
      playlist.push({
        id: 'fallback',
        campanha_id: null,
        nome: 'SAmídia Contingência',
        tipo: 'imagem',
        url: '/img/fallback.jpg',
        duracao: 15,
        sha256: null,
        tamanho_bytes: 0,
      });
    }

    const feedsHash = tvRow?.noticias_feeds
      ? crypto.createHash('sha1').update(String(tvRow.noticias_feeds)).digest('hex').slice(0, 8)
      : '';

    const config = {
      nome_tela: tvRow?.nome || 'SAmídia',
      cidade: tvRow?.cidade || 'Porteiras',
      estado: tvRow?.estado || 'CE',
      regiao: tvRow?.regiao || '',
      noticias_escopo: tvRow?.noticias_escopo || 'auto',
      noticias_feeds_hash: feedsHash,
      orientacao: tvRow?.orientacao || 'horizontal',
      resolucao: tvRow?.resolucao || '1280x720',
      escala_tela: Number(tvRow?.escala_tela) || 100,
      margem_overscan: Number(tvRow?.margem_overscan) || 0,
      modo_exibicao: tvRow?.modo_exibicao || 'cover',
      rotacao: Number(tvRow?.rotacao) || 0,
      timezone: zoned.timezone,
      heartbeat_interval: Number(tvRow?.heartbeat_interval) || 30,
      sync_interval: Number(tvRow?.sync_interval) || 120,
      perfil_video: perfil,
      noticias_frequencia: tvRow?.noticias_frequencia ?? 2,
      clima_frequencia: tvRow?.clima_frequencia ?? 4,
      noticias_duracao: tvRow?.noticias_duracao ?? 10,
      clima_duracao: tvRow?.clima_duracao ?? 9,
      exibir_noticias: tvRow ? tvRow.exibir_noticias !== 0 : true,
      exibir_clima: tvRow ? tvRow.exibir_clima !== 0 : true,
      exibir_relogio: tvRow ? tvRow.exibir_relogio !== 0 : true,
      ticker_texto: tvRow?.ticker_texto || '',
      tela_contingencia_texto: tvRow?.tela_contingencia_texto || '',
      tema_cor: tvRow?.tema_cor || '#2563eb',
      tema_texto: tvRow?.tema_texto || '',
      logo: tvRow?.logo || '',
      volume: Number(tvRow?.volume) || 0,
      aleatorio: shuffle,
      modo_ativo: modoAtivo,
    };

    const hashBase = JSON.stringify({ playlist, config });
    const version = crypto.createHash('sha256').update(hashBase).digest('hex').slice(0, 16);
    const etag = `"${version}"`;

    res.setHeader('ETag', etag);
    res.setHeader('Cache-Control', 'no-cache');

    if (req.headers['if-none-match'] === etag) {
      return res.status(304).end();
    }

    db.run('UPDATE tvs SET playlist_versao = ? WHERE id = ?', [version, tv], () => {});

    res.json({
      version,
      generated_at: Date.now(),
      modo: modoAtivo,
      playlist,
      config,
    });
  } catch (err) {
    console.error('Erro playlist:', err);
    res.status(500).json({ erro: 'Erro ao montar playlist', playlist: [], config: {} });
  }
});

module.exports = router;
module.exports.getZonedNow = getZonedNow;
module.exports.isWithinSchedule = isWithinSchedule;
