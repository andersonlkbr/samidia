const express = require('express');
const router = express.Router();
const Parser = require('rss-parser');
const db = require('../database');
const extractOgImage = require('../utils/extractOgImage');
const { stripHtml } = require('../middleware/security');

const parser = new Parser({ timeout: 6000 });

const DEFAULT_FEEDS = [
  'https://g1.globo.com/rss/g1/ce/ceara/',
  'https://g1.globo.com/rss/g1/',
];

let cacheNoticias = {
  items: [],
  timestamp: 0,
};
const CACHE_TTL = 15 * 60 * 1000; // 15 minutos

function extractFeedImage(item) {
  if (item.enclosure && item.enclosure.url) return item.enclosure.url;
  const media = item['media:content'];
  if (media && media.$ && media.$.url) return media.$.url;
  if (typeof item.content === 'string') {
    const m = item.content.match(/<img[^>]+src=["']([^"']+)["']/i);
    if (m && m[1] && m[1].startsWith('http')) return m[1];
  }
  return null;
}

async function getAuthorizedFeeds() {
  try {
    const row = await db.getAsync("SELECT valor_json FROM configuracoes_sistema WHERE chave = 'geral'");
    if (row) {
      const cfg = JSON.parse(row.valor_json);
      if (Array.isArray(cfg.rss_feeds) && cfg.rss_feeds.length > 0) {
        return cfg.rss_feeds.filter((u) => typeof u === 'string' && /^https?:\/\//i.test(u));
      }
    }
  } catch (_) {}
  return DEFAULT_FEEDS;
}

router.get('/:tvId', async (req, res) => {
  const agora = Date.now();
  if (cacheNoticias.items.length > 0 && agora - cacheNoticias.timestamp < CACHE_TTL) {
    res.setHeader('Cache-Control', 'public, max-age=300');
    return res.json(cacheNoticias.items);
  }

  try {
    const feeds = await getAuthorizedFeeds();
    const noticias = [];

    for (const feedUrl of feeds) {
      if (noticias.length >= 6) break;
      try {
        const feed = await parser.parseURL(feedUrl);
        for (const item of (feed.items || []).slice(0, 6)) {
          if (noticias.length >= 6) break;
          const titulo = stripHtml(item.title || '');
          if (!titulo) continue;

          let imagem = extractFeedImage(item);
          if (!imagem && item.link) {
            try {
              imagem = await Promise.race([
                extractOgImage(item.link),
                new Promise((resolve) => setTimeout(() => resolve(null), 2500)),
              ]);
            } catch (_) {
              imagem = null;
            }
          }

          noticias.push({
            titulo,
            resumo: stripHtml(item.contentSnippet || '').slice(0, 220),
            fonte: stripHtml(feed.title || 'Notícias'),
            imagem: imagem || '/img/fallback.jpg',
            publicado_em: item.pubDate || null,
          });
        }
      } catch (feedErr) {
        console.warn('Aviso RSS falhou:', feedUrl, feedErr.message);
      }
    }

    if (noticias.length > 0) {
      cacheNoticias = { items: noticias, timestamp: agora };
      res.setHeader('Cache-Control', 'public, max-age=300');
      return res.json(noticias);
    }

    // Fallback para último cache válido
    if (cacheNoticias.items.length > 0) {
      return res.json(cacheNoticias.items);
    }

    return res.json([]);
  } catch (err) {
    console.error('Erro RSS:', err.message);
    if (cacheNoticias.items.length > 0) {
      return res.json(cacheNoticias.items);
    }
    res.json([]);
  }
});

module.exports = router;
