const express = require('express');
const crypto = require('crypto');
const router = express.Router();
const fetch = require('node-fetch');
const Parser = require('rss-parser');
const db = require('../database');
const extractOgImage = require('../utils/extractOgImage');
const { stripHtml } = require('../middleware/security');
const {
  G1_NACIONAL_RSS,
  UOL_BRASIL_RSS,
  TERRA_BRASIL_RSS,
  getEstadoInfo,
  normalizeText,
} = require('../data/regioesBrasil');

const parser = new Parser({
  timeout: 6000,
  customFields: {
    item: ['media:content', 'media:thumbnail', 'description'],
  },
});

const cacheNoticias = {};
const CACHE_TTL = 15 * 60 * 1000; // 15 minutos
const ESCOPOS_VALIDOS = new Set(['auto', 'estado', 'cidade', 'nacional', 'personalizado']);

function isSafeExternalFeedUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  try {
    const u = new URL(rawUrl.trim());
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
    const host = u.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function parseCustomFeedList(raw) {
  if (!raw) return [];
  const arr = Array.isArray(raw) ? raw : String(raw).split(/[\n,;]+/);
  return arr
    .map((s) => String(s || '').trim())
    .filter((u) => isSafeExternalFeedUrl(u));
}

function extractFeedImage(item) {
  if (item.enclosure && item.enclosure.url && /^https?:\/\//i.test(item.enclosure.url)) {
    return item.enclosure.url;
  }
  const media = item['media:content'];
  if (media) {
    if (media.$ && media.$.url && /^https?:\/\//i.test(media.$.url)) return media.$.url;
    if (Array.isArray(media) && media[0]?.$?.url && /^https?:\/\//i.test(media[0].$.url)) {
      return media[0].$.url;
    }
  }
  const thumb = item['media:thumbnail'];
  if (thumb) {
    if (thumb.$ && thumb.$.url && /^https?:\/\//i.test(thumb.$.url)) return thumb.$.url;
    if (Array.isArray(thumb) && thumb[0]?.$?.url && /^https?:\/\//i.test(thumb[0].$.url)) {
      return thumb[0].$.url;
    }
  }
  if (typeof item.content === 'string') {
    const m = item.content.match(/<img[^>]+src=["']([^"']+)["']/i);
    if (m && m[1] && /^https?:\/\//i.test(m[1])) return m[1];
  }
  return null;
}

async function fetchAndParseFeed(feedUrl, timeoutMs = 6000) {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const res = await fetch(feedUrl, {
      headers: {
        'User-Agent': 'SAmidia-DigitalSignage/3.2 (+https://samidia.studiosn.com.br)',
        Accept: 'application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8',
      },
      ...(controller ? { signal: controller.signal } : {}),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const raw = await res.text();
    const cleaned = raw.replace(/^[^<]*/, '');
    return await parser.parseString(cleaned);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function getGlobalConfig() {
  try {
    const row = await db.getAsync("SELECT valor_json FROM configuracoes_sistema WHERE chave = 'geral'");
    if (row) return JSON.parse(row.valor_json);
  } catch (_) {}
  return {};
}

function buildRegionalFeedPlan({ cidade, estado, regiao, escopo, customFeeds, globalFeeds }) {
  const estadoInfo = getEstadoInfo(estado);
  const finalEscopo = ESCOPOS_VALIDOS.has(escopo) ? escopo : 'auto';
  const tvCustom = parseCustomFeedList(customFeeds);
  const gFeeds = parseCustomFeedList(globalFeeds);
  const plan = []; // { url, label, maxItems, skipOg }

  const pushUnique = (entry) => {
    if (!entry.url || !isSafeExternalFeedUrl(entry.url)) return;
    if (plan.some((p) => p.url === entry.url)) return;
    plan.push(entry);
  };

  if (finalEscopo === 'personalizado') {
    for (const url of tvCustom) {
      pushUnique({ url, label: regiao || (cidade ? `${cidade}${estadoInfo ? '/' + estadoInfo.uf : ''}` : 'Feed Local'), maxItems: 6, skipOg: false });
    }
    if (estadoInfo) {
      pushUnique({ url: estadoInfo.g1_rss, label: `G1 ${estadoInfo.nome}`, maxItems: 6, skipOg: false });
    }
    pushUnique({ url: G1_NACIONAL_RSS, label: 'G1 Brasil', maxItems: 6, skipOg: false });
    return { plan, estadoInfo, finalEscopo };
  }

  if (finalEscopo === 'nacional') {
    pushUnique({ url: G1_NACIONAL_RSS, label: 'G1 Brasil', maxItems: 4, skipOg: false, isNational: true });
    pushUnique({ url: UOL_BRASIL_RSS, label: 'UOL', maxItems: 3, skipOg: false, isNational: true, preferWithImage: true });
    pushUnique({ url: TERRA_BRASIL_RSS, label: 'Terra', maxItems: 3, skipOg: false, isNational: true });
    for (const url of gFeeds) {
      pushUnique({ url, label: 'Notícias', maxItems: 3, skipOg: false, isNational: true });
    }
    return { plan, estadoInfo, finalEscopo };
  }

  // Escopos 'auto', 'estado' e 'cidade'
  // 1) Se a TV tiver feeds locais próprios cadastrados, entram primeiro
  for (const url of tvCustom) {
    pushUnique({ url, label: regiao || (cidade ? `${cidade}${estadoInfo ? '/' + estadoInfo.uf : ''}` : 'Notícias Locais'), maxItems: 4, skipOg: false });
  }

  // 2) Modo 'cidade': inclui busca Google News da cidade/região + G1 do Estado
  if (finalEscopo === 'cidade' && (cidade || regiao)) {
    const termo = [regiao || cidade, estadoInfo ? estadoInfo.nome : 'Brasil'].filter(Boolean).join(' ');
    const gNewsUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(termo)}&hl=pt-BR&gl=BR&ceid=BR:pt-419`;
    pushUnique({
      url: gNewsUrl,
      label: `Notícias • ${regiao || cidade}${estadoInfo ? '/' + estadoInfo.uf : ''}`,
      maxItems: 3,
      skipOg: true, // Google News RSS redireciona via token opaco
    });
  }

  // 3) Feed oficial G1 do Estado (UF) da TV
  if (estadoInfo) {
    pushUnique({
      url: estadoInfo.g1_rss,
      label: `G1 ${estadoInfo.nome}`,
      maxItems: finalEscopo === 'estado' ? 6 : 4,
      skipOg: false,
    });
  } else {
    for (const url of gFeeds) {
      pushUnique({ url, label: 'Notícias', maxItems: 4, skipOg: false });
    }
  }

  // 4) Mix nacional: UOL + Terra + G1 Brasil (para variedade de portais e cobertura Brasil + Região)
  if (finalEscopo !== 'estado') {
    pushUnique({ url: UOL_BRASIL_RSS, label: 'UOL', maxItems: 3, skipOg: false, isNational: true, preferWithImage: true });
    pushUnique({ url: TERRA_BRASIL_RSS, label: 'Terra', maxItems: 2, skipOg: false, isNational: true });
  }
  pushUnique({ url: G1_NACIONAL_RSS, label: 'G1 Brasil', maxItems: 2, skipOg: false, isNational: true });

  return { plan, estadoInfo, finalEscopo };
}

async function buscarNoticiasRegionais({
  cidade,
  estado,
  regiao,
  escopo = 'auto',
  customFeeds = '',
  globalFeeds = [],
  forceRefresh = false,
}) {
  const { plan, estadoInfo, finalEscopo } = buildRegionalFeedPlan({
    cidade,
    estado,
    regiao,
    escopo,
    customFeeds,
    globalFeeds,
  });

  const feedsSig = crypto
    .createHash('sha1')
    .update(plan.map((p) => p.url).join('|'))
    .digest('hex')
    .slice(0, 10);

  const cacheKey = `${finalEscopo}|${estadoInfo?.uf || ''}|${normalizeText(cidade || '')}|${normalizeText(regiao || '')}|${feedsSig}`;
  const agora = Date.now();

  if (!forceRefresh && cacheNoticias[cacheKey] && agora - cacheNoticias[cacheKey].timestamp < CACHE_TTL) {
    return cacheNoticias[cacheKey].items;
  }

  const cityNeedle = normalizeText(cidade || '');
  const regiaoNeedle = normalizeText(regiao || '');
  const regiaoBadge =
    regiao && estadoInfo
      ? `${regiao} • ${estadoInfo.uf}`
      : cidade && estadoInfo
        ? `${cidade}/${estadoInfo.uf}`
        : estadoInfo
          ? estadoInfo.nome
          : 'Brasil';

  const noticias = [];
  const seenTitles = new Set();

  for (const entry of plan) {
    if (noticias.length >= 11) break;
    try {
      const feed = await fetchAndParseFeed(entry.url);
      let rawItems = Array.isArray(feed.items) ? feed.items.slice(0, 30) : [];

      // Em feeds como UOL (que misturam chamadas só de texto com matérias com foto), prioriza os que já trazem foto
      if (entry.preferWithImage && rawItems.length > 1) {
        const withImg = rawItems.filter((it) => Boolean(extractFeedImage(it)));
        const withoutImg = rawItems.filter((it) => !extractFeedImage(it));
        rawItems = [...withImg, ...withoutImg];
      }

      // Em feeds regionais, promove para o topo matérias que citam a cidade/região da TV
      if (!entry.isNational && (cityNeedle || regiaoNeedle) && rawItems.length > 1) {
        const localMatches = [];
        const others = [];
        for (const it of rawItems) {
          const hay = normalizeText(`${it.title || ''} ${it.description || ''} ${it.contentSnippet || ''}`);
          const matched =
            (cityNeedle && cityNeedle.length >= 3 && hay.includes(cityNeedle)) ||
            (regiaoNeedle && regiaoNeedle.length >= 3 && hay.includes(regiaoNeedle));
          if (matched) {
            it.__localMatch = true;
            localMatches.push(it);
          } else {
            others.push(it);
          }
        }
        rawItems = [...localMatches, ...others];
      }

      let addedFromFeed = 0;
      for (const item of rawItems) {
        if (noticias.length >= 11 || addedFromFeed >= entry.maxItems) break;
        const hasExplicitTitle = Boolean(item.title && stripHtml(item.title).trim());
        const titulo = stripHtml(
          hasExplicitTitle ? item.title : (item.contentSnippet || item.description || '')
        ).replace(/\s+/g, ' ').trim();
        if (!titulo || titulo.length < 10) continue;
        const normTitle = normalizeText(titulo);
        if (seenTitles.has(normTitle)) continue;
        seenTitles.add(normTitle);

        let imagem = extractFeedImage(item);
        if (!imagem && !entry.skipOg && item.link && isSafeExternalFeedUrl(item.link)) {
          try {
            imagem = await Promise.race([
              extractOgImage(item.link),
              new Promise((resolve) => setTimeout(() => resolve(null), 1800)),
            ]);
          } catch (_) {
            imagem = null;
          }
        }

        const feedTitle = stripHtml(feed.title || entry.label || 'Notícias');
        const fonteFinal =
          entry.label && (entry.label === 'UOL' || entry.label === 'Terra' || entry.label === 'G1 Brasil' || feedTitle.toLowerCase().includes('google'))
            ? entry.label
            : feedTitle.replace(/^g1\s*>\s*/i, 'G1 ');

        const rawResumo = hasExplicitTitle
          ? (item.contentSnippet || item.description || '')
          : (item['content:encodedSnippet'] || '');
        let resumoLimpo = stripHtml(rawResumo).replace(/\s+/g, ' ').trim();
        if (resumoLimpo && titulo && resumoLimpo.toLowerCase().startsWith(titulo.toLowerCase().slice(0, 35))) {
          resumoLimpo = resumoLimpo.slice(titulo.length).replace(/^[\s\-–—:•|]+/, '').trim();
        }
        if (resumoLimpo.length > 150) {
          const cut = resumoLimpo.slice(0, 150);
          const lastSpace = cut.lastIndexOf(' ');
          resumoLimpo = `${(lastSpace > 90 ? cut.slice(0, lastSpace) : cut).replace(/[,;:\s]+$/, '')}...`;
        }

        const badgeLocal = entry.isNational
          ? 'Brasil'
          : (item.__localMatch && cidade ? `${cidade}${estadoInfo ? '/' + estadoInfo.uf : ''}` : regiaoBadge);

        noticias.push({
          titulo,
          resumo: resumoLimpo,
          fonte: fonteFinal,
          regiao_label: badgeLocal,
          escopo: finalEscopo,
          local_match: Boolean(item.__localMatch),
          imagem: imagem || null,
          publicado_em: item.pubDate || null,
        });
        addedFromFeed++;
      }
    } catch (feedErr) {
      if (process.env.NODE_ENV !== 'test') {
        console.warn('Aviso RSS falhou:', entry.url, feedErr.message);
      }
    }
  }

  if (noticias.length > 0) {
    cacheNoticias[cacheKey] = { items: noticias, timestamp: agora };
    return noticias;
  }

  if (cacheNoticias[cacheKey]?.items?.length > 0) {
    return cacheNoticias[cacheKey].items;
  }

  return [];
}

// Prévia de notícias regionais por parâmetros (para botão "Testar Região" no Admin)
router.get('/preview/local', async (req, res) => {
  try {
    const cfg = await getGlobalConfig();
    const cidade = String(req.query.cidade || cfg.clima_cidade_padrao || '').trim();
    const estado = String(req.query.estado || cfg.clima_estado_padrao || 'CE').trim();
    const regiao = String(req.query.regiao || '').trim();
    const escopo = String(req.query.escopo || 'auto').trim();
    const customFeeds = String(req.query.feeds || '').trim();
    const refresh = req.query.refresh === '1' || req.query.refresh === 'true';

    const items = await buscarNoticiasRegionais({
      cidade,
      estado,
      regiao,
      escopo,
      customFeeds,
      globalFeeds: cfg.rss_feeds || [],
      forceRefresh: refresh,
    });
    res.json(items);
  } catch (err) {
    console.error('Erro RSS preview:', err.message);
    res.json([]);
  }
});

// GET /api/noticias/:tvId — Notícias específicas pela região de cada TV
router.get('/:tvId', async (req, res) => {
  const { tvId } = req.params;
  const refresh = req.query.refresh === '1' || req.query.refresh === 'true';

  try {
    const tv = await db.getAsync(
      'SELECT cidade, estado, regiao, noticias_escopo, noticias_feeds FROM tvs WHERE id = ?',
      [tvId]
    );
    const cfg = await getGlobalConfig();

    const cidade = (tv?.cidade || cfg.clima_cidade_padrao || '').trim();
    const estado = (tv?.estado || cfg.clima_estado_padrao || 'CE').trim();
    const regiao = tv?.regiao ? String(tv.regiao).trim() : '';
    const escopo = tv?.noticias_escopo || 'auto';
    const customFeeds = tv?.noticias_feeds || '';

    const noticias = await buscarNoticiasRegionais({
      cidade,
      estado,
      regiao,
      escopo,
      customFeeds,
      globalFeeds: cfg.rss_feeds || [],
      forceRefresh: refresh,
    });

    res.setHeader('Cache-Control', refresh ? 'no-cache' : 'public, max-age=300');
    return res.json(noticias);
  } catch (err) {
    console.error('Erro RSS:', err.message);
    res.json([]);
  }
});

module.exports = router;
module.exports.buildRegionalFeedPlan = buildRegionalFeedPlan;
module.exports.buscarNoticiasRegionais = buscarNoticiasRegionais;
module.exports.isSafeExternalFeedUrl = isSafeExternalFeedUrl;
