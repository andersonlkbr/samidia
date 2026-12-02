/* SAmidia Player Modern v3.0.0 — Offline-First, Atômico, CacheStorage/IndexedDB
   - Ativação atômica de playlists (mantém playlist anterior enquanto baixa a nova)
   - Cache persistente de mídias com limpeza inteligente de órfãos
   - Verificação de espaço, retentativa com backoff exponencial + jitter
   - Liberação rigorosa de Object URLs, timers e elementos <video>
   - Proof-of-Play com fila offline e deduplicação por evento_id */
(() => {
  'use strict';

  const PLAYER_VERSION = '3.0.0-modern';
  const STORAGE_PREFIX = 'samidia_v3_';
  const MEDIA_CACHE_NAME = 'samidia-media-cache-v3';
  const START_TIME = Date.now();

  const viewportEl = document.getElementById('viewport');
  const conteudoEl = document.getElementById('conteudo');
  const rodapeEsqEl = document.getElementById('rodape-esq');
  const rodapeDirEl = document.getElementById('rodape-dir');
  const tickerBarEl = document.getElementById('ticker-bar');
  const tickerTextEl = document.getElementById('ticker-text');
  const brandLogoEl = document.getElementById('brand-logo');
  const hotspotEl = document.getElementById('secret-hotspot');

  const state = {
    tvId: null,
    deviceToken: null,
    activePlaylist: [],
    activeVersion: null,
    etag: null,
    noticias: [],
    clima: null,
    config: {
      orientacao: 'horizontal',
      modo_exibicao: 'cover',
      rotacao: 0,
      heartbeat_interval: 30,
      sync_interval: 120,
      perfil_video: 'padrao',
      noticias_frequencia: 2,
      clima_frequencia: 4,
      noticias_duracao: 10,
      clima_duracao: 9,
      exibir_noticias: true,
      exibir_clima: true,
      exibir_relogio: true,
      ticker_texto: '',
      tela_contingencia_texto: '',
      logo: '',
      volume: 0,
      aleatorio: false,
    },
    indice: 0,
    anunciosRodados: 0,
    falhasConsecutivas: 0,
    backoffMs: 5000,
    statusPlayer: 'aguardando',
    progressoSync: 100,
    midiaAtual: '',
    ultimoErro: null,
    syncing: false,
    activeVideo: null,
    activeMediaEl: null,
    activeObjectUrl: null,
    activeDynamicCleanup: null,
    activeLayer: null,
    outgoingLayer: null,
    outgoingTimer: null,
    renderSeq: 0,
    watchdogTimer: null,
    syncTimer: null,
    heartbeatTimer: null,
    climaTimer: null,
    clockTimer: null,
    pairingTimer: null,
    pairingCode: null,
  };

  /* =========================
     STORAGE & HELPERS
  ========================= */
  const lsGet = (k) => {
    try { return localStorage.getItem(STORAGE_PREFIX + k); } catch { return null; }
  };
  const lsSet = (k, v) => {
    try { localStorage.setItem(STORAGE_PREFIX + k, v); } catch {}
  };
  const lsDel = (k) => {
    try { localStorage.removeItem(STORAGE_PREFIX + k); } catch {}
  };
  const safeParse = (s, fb = null) => {
    if (s === null || s === undefined || s === '') return fb;
    try {
      const parsed = JSON.parse(s);
      return parsed === null ? fb : parsed;
    } catch {
      return fb;
    }
  };
  const escapeHtml = (s) =>
    String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const jitter = (ms) => ms + Math.floor(Math.random() * Math.min(3000, ms * 0.2));
  const makeEventId = () => `ev_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;

  async function apiFetch(url, opts = {}) {
    const headers = Object.assign({}, opts.headers || {});
    if (state.deviceToken) headers['X-Device-Token'] = state.deviceToken;
    if (opts.body && typeof opts.body === 'object') {
      headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify(opts.body);
    }
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timeoutId = controller ? setTimeout(() => controller.abort(), opts.timeout || 15000) : null;
    try {
      const res = await fetch(url, { ...opts, headers, signal: controller ? controller.signal : undefined });
      return res;
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
    }
  }

  /* =========================
     CACHE PERSISTENTE DE MÍDIAS (Cache Storage + fallback direto)
  ========================= */
  const hasCacheStorage = () => typeof window.caches !== 'undefined' && typeof caches.open === 'function';

  async function getStorageEstimate() {
    try {
      if (navigator.storage && navigator.storage.estimate) {
        const est = await navigator.storage.estimate();
        const total = est.quota || 0;
        const used = est.usage || 0;
        return { total, livre: Math.max(0, total - used), usado: used };
      }
    } catch {}
    return { total: null, livre: null, usado: null };
  }

  async function cacheMediaUrl(url, expectedSha256) {
    if (!url || !hasCacheStorage()) return true;
    let cache = null;
    try {
      cache = await caches.open(MEDIA_CACHE_NAME);
    } catch {
      return true; // CacheStorage indisponível (ex.: aba anônima) — reproduz direto do servidor
    }
    const existing = await cache.match(url).catch(() => null);
    const metaMap = safeParse(lsGet('media_hashes'), {}) || {};
    if (existing && (!expectedSha256 || metaMap[url] === expectedSha256)) {
      return true; // Já disponível e íntegro!
    }

    // Download com retentativas (até 3 tentativas com backoff)
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const res = await fetch(url, { cache: 'no-store' });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const blob = await res.blob();
        if (blob.size === 0) throw new Error('Arquivo vazio');

        // Verificação de integridade SHA-256 quando WebCrypto disponível
        if (expectedSha256 && window.crypto && crypto.subtle) {
          const buf = await blob.arrayBuffer();
          const hashBuf = await crypto.subtle.digest('SHA-256', buf);
          const hex = Array.from(new Uint8Array(hashBuf))
            .map((b) => b.toString(16).padStart(2, '0'))
            .join('');
          if (hex !== expectedSha256) {
            throw new Error('Falha na verificação de integridade SHA-256');
          }
        }

        try {
          const cachedResp = new Response(blob, {
            headers: { 'Content-Type': blob.type || res.headers.get('Content-Type') || 'application/octet-stream' },
          });
          await cache.put(url, cachedResp);
          if (expectedSha256) {
            metaMap[url] = expectedSha256;
            lsSet('media_hashes', JSON.stringify(metaMap));
          }
        } catch {
          // Falha de cota local de cache não impede reprodução direta de mídia válida (HTTP 200)
        }
        return true;
      } catch (err) {
        if (attempt < 2) await sleep(1500 * (attempt + 1));
      }
    }
    return false;
  }

  async function resolvePlayableUrl(url) {
    if (!url || !hasCacheStorage()) return { src: url, isObjectUrl: false };
    try {
      const cache = await caches.open(MEDIA_CACHE_NAME);
      const match = await cache.match(url);
      if (match) {
        const blob = await match.blob();
        const objUrl = URL.createObjectURL(blob);
        return { src: objUrl, isObjectUrl: true };
      }
    } catch {}
    return { src: url, isObjectUrl: false };
  }

  async function cleanupOrphanMedia(activeUrls) {
    if (!hasCacheStorage()) return;
    try {
      const keepSet = new Set(activeUrls.filter(Boolean));
      const cache = await caches.open(MEDIA_CACHE_NAME);
      const keys = await cache.keys();
      const metaMap = safeParse(lsGet('media_hashes'), {});
      for (const req of keys) {
        const pathname = new URL(req.url).pathname;
        if (!keepSet.has(req.url) && !keepSet.has(pathname)) {
          await cache.delete(req);
          delete metaMap[req.url];
          delete metaMap[pathname];
        }
      }
      lsSet('media_hashes', JSON.stringify(metaMap));
    } catch {}
  }

  /* =========================
     MEMÓRIA & LAYOUT
  ========================= */
  function clearWatchdog() {
    if (state.watchdogTimer) {
      clearTimeout(state.watchdogTimer);
      state.watchdogTimer = null;
    }
  }

  function armWatchdog(ms, fn) {
    clearWatchdog();
    state.watchdogTimer = setTimeout(() => {
      state.watchdogTimer = null;
      fn();
    }, ms);
  }

  function disposeLayer(layer) {
    if (!layer) return;
    if (typeof layer.dynamicCleanup === 'function') {
      try { layer.dynamicCleanup(); } catch {}
      layer.dynamicCleanup = null;
    }
    if (layer.video) {
      try {
        layer.video.onended = null;
        layer.video.onerror = null;
        layer.video.pause();
        layer.video.removeAttribute('src');
        layer.video.load();
      } catch {}
      layer.video = null;
    }
    if (layer.objectUrl) {
      try { URL.revokeObjectURL(layer.objectUrl); } catch {}
      layer.objectUrl = null;
    }
    if (layer.el && layer.el.parentNode) {
      try { layer.el.parentNode.removeChild(layer.el); } catch {}
    }
  }

  function flushOutgoingLayer() {
    if (state.outgoingTimer) {
      clearTimeout(state.outgoingTimer);
      state.outgoingTimer = null;
    }
    if (state.outgoingLayer) {
      disposeLayer(state.outgoingLayer);
      state.outgoingLayer = null;
    }
  }

  function releaseActiveMedia() {
    state.renderSeq++;
    flushOutgoingLayer();
    if (state.activeLayer) {
      disposeLayer(state.activeLayer);
      state.activeLayer = null;
    }
    if (typeof state.activeDynamicCleanup === 'function') {
      try { state.activeDynamicCleanup(); } catch {}
      state.activeDynamicCleanup = null;
    }
    if (state.activeVideo) {
      try {
        state.activeVideo.onended = null;
        state.activeVideo.onerror = null;
        state.activeVideo.pause();
        state.activeVideo.removeAttribute('src');
        state.activeVideo.load();
      } catch {}
      state.activeVideo = null;
    }
    state.activeMediaEl = null;
    if (state.activeObjectUrl) {
      try { URL.revokeObjectURL(state.activeObjectUrl); } catch {}
      state.activeObjectUrl = null;
    }
    conteudoEl.innerHTML = '';
  }

  function transitionToLayer(newEl, meta = {}) {
    flushOutgoingLayer();

    const prev = state.activeLayer;
    if (prev) {
      // Libera decoder de vídeo anterior imediatamente para nunca competir por hardware
      if (prev.video) {
        try {
          prev.video.onended = null;
          prev.video.onerror = null;
          prev.video.pause();
          prev.video.removeAttribute('src');
          prev.video.load();
        } catch {}
        prev.video = null;
      }
      if (prev.el) {
        prev.el.classList.add('slide-layer-outgoing');
      }
      state.outgoingLayer = prev;
    }

    newEl.classList.add('slide-layer');
    conteudoEl.style.opacity = '1';
    conteudoEl.appendChild(newEl);

    const nextLayer = {
      el: newEl,
      objectUrl: meta.objectUrl || null,
      dynamicCleanup: meta.dynamicCleanup || null,
      video: meta.video || null,
    };
    state.activeLayer = nextLayer;
    state.activeVideo = nextLayer.video;
    state.activeObjectUrl = nextLayer.objectUrl;
    state.activeDynamicCleanup = nextLayer.dynamicCleanup;
    state.activeMediaEl = meta.mediaEl || null;

    // Crossfade suave em GPU (double rAF garante transição CSS desde opacity 0 -> 1)
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        if (state.activeLayer === nextLayer) {
          newEl.classList.add('slide-layer-active');
        }
      });
    });

    if (state.outgoingLayer) {
      state.outgoingTimer = setTimeout(() => {
        flushOutgoingLayer();
      }, 920);
    }
  }

  function resolveVirtualCanvas(cfg) {
    const orient = cfg.orientacao === 'vertical' ? 'vertical' : 'horizontal';
    const raw = String(cfg.resolucao || '1280x720').trim().toLowerCase();
    let cw = orient === 'vertical' ? 720 : 1280;
    let ch = orient === 'vertical' ? 1280 : 720;

    if (raw !== 'auto' && raw !== 'padrao') {
      const m = raw.match(/^(\d{3,4})x(\d{3,4})$/);
      if (m) {
        const pw = parseInt(m[1], 10);
        const ph = parseInt(m[2], 10);
        if (pw >= 640 && ph >= 480) {
          cw = pw;
          ch = ph;
        }
      }
    }

    if (orient === 'vertical' && cw > ch) {
      const tmp = cw;
      cw = ch;
      ch = tmp;
    } else if (orient === 'horizontal' && ch > cw) {
      const tmp = cw;
      cw = ch;
      ch = tmp;
    }

    // Garante largura mínima de canvas virtual (1280x720 horizontal / 720x1280 vertical)
    // para que Clima, Aniversariantes e Comunicado nunca cortem em TV Boxes 960x540 (TV 32")
    if (orient === 'horizontal' && (cw < 1280 || ch < 720)) {
      cw = 1280;
      ch = 720;
    } else if (orient === 'vertical' && (cw < 720 || ch < 1280)) {
      cw = 720;
      ch = 1280;
    }

    return { width: cw, height: ch };
  }

  function applyLayoutConfig() {
    const cfg = state.config || {};
    const rot = Number(cfg.rotacao) || 0;
    const winW = window.innerWidth || 1280;
    const winH = window.innerHeight || 720;
    const canvas = resolveVirtualCanvas(cfg);
    const escalaPct = Math.max(50, Math.min(125, Number(cfg.escala_tela) || 100));
    const overscanPct = Math.max(0, Math.min(12, Number(cfg.margem_overscan) || 0));

    const safeW = winW * (1 - (overscanPct * 2) / 100);
    const safeH = winH * (1 - (overscanPct * 2) / 100);
    const swapped = rot === 90 || rot === 270;
    const availW = swapped ? safeH : safeW;
    const availH = swapped ? safeW : safeH;
    const scale = Math.min(availW / canvas.width, availH / canvas.height) * (escalaPct / 100);

    viewportEl.style.width = `${canvas.width}px`;
    viewportEl.style.height = `${canvas.height}px`;
    viewportEl.style.left = `${(winW - canvas.width) / 2}px`;
    viewportEl.style.top = `${(winH - canvas.height) / 2}px`;
    viewportEl.style.transformOrigin = 'center center';
    viewportEl.style.transform = `${rot ? `rotate(${rot}deg) ` : ''}scale(${scale.toFixed(4)})`;

    const classes = ['mode-modern'];
    if (cfg.exibir_relogio === false && cfg.exibir_clima === false) classes.push('no-footer');
    if (cfg.ticker_texto && String(cfg.ticker_texto).trim()) {
      classes.push('has-ticker');
      tickerTextEl.textContent = cfg.ticker_texto;
      tickerBarEl.style.display = 'block';
    } else {
      tickerBarEl.style.display = 'none';
    }
    document.body.className = classes.join(' ');

    if (cfg.logo) {
      brandLogoEl.src = cfg.logo;
      brandLogoEl.style.display = 'block';
    } else {
      brandLogoEl.style.display = 'none';
    }
  }

  /* =========================
     PROOF OF PLAY OFFLINE QUEUE
  ========================= */
  function queuePoP(evento) {
    if (!state.tvId) return;
    const list = safeParse(lsGet('pop_queue'), []) || [];
    list.push(evento);
    lsSet('pop_queue', JSON.stringify(list.slice(-300)));
    flushPoP();
  }

  async function flushPoP() {
    if (!state.tvId) return;
    const list = safeParse(lsGet('pop_queue'), []) || [];
    if (!list.length) return;
    const batch = list.slice(0, 50);
    try {
      const res = await apiFetch('/api/relatorio', {
        method: 'POST',
        body: { tv_id: state.tvId, eventos: batch },
        timeout: 10000,
      });
      if (res.ok) {
        const cur = safeParse(lsGet('pop_queue'), []) || [];
        cur.splice(0, batch.length);
        lsSet('pop_queue', JSON.stringify(cur));
      }
    } catch {}
  }

  /* =========================
     SINCRONIZAÇÃO INCREMENTAL + ATIVAÇÃO ATÔMICA
  ========================= */
  async function syncPlaylist(forceStart = false) {
    if (!state.tvId || state.syncing) return;
    state.syncing = true;

    try {
      const headers = {};
      if (state.etag) headers['If-None-Match'] = state.etag;
      const perfil = state.config.perfil_video || 'padrao';
      const res = await apiFetch(`/api/playlist/${encodeURIComponent(state.tvId)}?perfil=${encodeURIComponent(perfil)}`, { headers });

      if (res.status === 401) {
        const errBody = await res.json().catch(() => ({}));
        if (errBody.revogado) {
          handleRevokedToken();
          return;
        }
      }

      if (res.status === 304) {
        state.backoffMs = 5000;
        scheduleNextSync();
        return;
      }

      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const newEtag = res.headers.get('ETag');
      const data = await res.json();

      if (data && Array.isArray(data.playlist) && data.playlist.length > 0) {
        const realItems = data.playlist.filter((i) => i.id !== 'fallback');
        const nextPlaylist = realItems.length > 0 ? realItems : data.playlist;
        const isFirstLoad = state.activePlaylist.length === 0;
        const wasOnlyFallback =
          state.activePlaylist.length === 1 && state.activePlaylist[0].id === 'fallback';
        const prevStatus = state.statusPlayer;

        // Se estava vazio ou só no fallback e chegaram mídias reais, ativa e reproduz IMEDIATAMENTE
        // enquanto faz o cache offline das mídias em paralelo em segundo plano
        if ((isFirstLoad || wasOnlyFallback) && realItems.length > 0) {
          state.activePlaylist = nextPlaylist;
          state.activeVersion = data.version || String(Date.now());
          state.etag = newEtag;
          if (data.config) state.config = { ...state.config, ...data.config };
          state.progressoSync = 100;
          state.ultimoErro = null;
          state.backoffMs = 5000;
          lsSet('playlist_cache', JSON.stringify({
            version: state.activeVersion,
            playlist: state.activePlaylist,
            config: state.config,
          }));
          applyLayoutConfig();
          state.indice = 0;
          tocar();

          // Cache offline em segundo plano sem travar a primeira exibição
          const bgUrls = [];
          nextPlaylist.forEach((p) => {
            if ((p.tipo === 'imagem' || p.tipo === 'video') && p.url) bgUrls.push({ url: p.url, sha256: p.sha256 });
            if (Array.isArray(p.cache_assets)) p.cache_assets.forEach((u) => { if (u) bgUrls.push({ url: u, sha256: null }); });
          });
          (async () => {
            for (const b of bgUrls) await cacheMediaUrl(b.url, b.sha256);
            cleanupOrphanMedia(bgUrls.map((b) => b.url));
          })();

          syncNoticias();
          syncClima();
          scheduleNextSync();
          return;
        }

        // Baixar conteúdos da NOVA playlist + assets das telas dinâmicas em background SEM interromper a playlist atual!
        state.statusPlayer = 'sincronizando';
        state.progressoSync = 0;

        const mediaItems = nextPlaylist.filter((i) => (i.tipo === 'imagem' || i.tipo === 'video') && i.url && i.id !== 'fallback');
        const dynAssetUrls = [];
        nextPlaylist.forEach((i) => {
          if (i.tipo === 'dynamic_screen' && Array.isArray(i.cache_assets)) {
            i.cache_assets.forEach((u) => { if (u) dynAssetUrls.push(u); });
          }
        });
        const totalToDownload = mediaItems.length + dynAssetUrls.length;
        let downloaded = 0;
        let failedCount = 0;

        for (let i = 0; i < mediaItems.length; i++) {
          const item = mediaItems[i];
          const ok = await cacheMediaUrl(item.url, item.sha256);
          if (!ok) failedCount++;
          downloaded++;
          state.progressoSync = Math.round((downloaded / Math.max(1, totalToDownload)) * 100);
        }
        for (let j = 0; j < dynAssetUrls.length; j++) {
          await cacheMediaUrl(dynAssetUrls[j], null);
          downloaded++;
          state.progressoSync = Math.round((downloaded / Math.max(1, totalToDownload)) * 100);
        }

        // Ativação atômica: não substitui uma playlist funcional por uma completamente quebrada
        const hasNonBinaryItems = nextPlaylist.some((i) => i.tipo !== 'imagem' && i.tipo !== 'video');
        if (!isFirstLoad && !wasOnlyFallback && !hasNonBinaryItems && mediaItems.length > 0 && failedCount === mediaItems.length) {
          state.statusPlayer = prevStatus;
          state.progressoSync = 100;
          state.ultimoErro = 'Falha ao baixar mídias da nova playlist; mantendo playlist anterior.';
          scheduleNextSync(30000);
          return;
        }

        state.activePlaylist = nextPlaylist;
        state.activeVersion = data.version || String(Date.now());
        state.etag = newEtag;
        if (data.config) state.config = { ...state.config, ...data.config };
        state.progressoSync = 100;
        state.ultimoErro = null;
        state.backoffMs = 5000;

        lsSet('playlist_cache', JSON.stringify({
          version: state.activeVersion,
          playlist: state.activePlaylist,
          config: state.config,
        }));

        applyLayoutConfig();

        // Limpa mídias órfãs protegendo todas as mídias ativas e assets de telas dinâmicas
        const activeAssetList = [];
        state.activePlaylist.forEach((p) => {
          if (p.url) activeAssetList.push(p.url);
          if (Array.isArray(p.cache_assets)) activeAssetList.push(...p.cache_assets);
        });
        cleanupOrphanMedia(activeAssetList);

        if (isFirstLoad || wasOnlyFallback || forceStart || !state.watchdogTimer) {
          state.indice = 0;
          tocar();
        }
      }

      syncNoticias();
      syncClima();
      scheduleNextSync();
    } catch (err) {
      state.backoffMs = Math.min(120000, state.backoffMs * 2);
      scheduleNextSync(state.backoffMs);
    } finally {
      state.syncing = false;
    }
  }

  function scheduleNextSync(customMs) {
    if (state.syncTimer) clearTimeout(state.syncTimer);
    const base = customMs || (state.config.sync_interval || 120) * 1000;
    state.syncTimer = setTimeout(() => syncPlaylist(false), jitter(base));
  }

  async function syncNoticias() {
    if (!state.tvId || state.config.exibir_noticias === false) return;
    try {
      const res = await apiFetch(`/api/noticias/${encodeURIComponent(state.tvId)}`);
      if (res.ok) {
        const arr = await res.json();
        if (Array.isArray(arr) && arr.length) state.noticias = arr;
      }
    } catch {}
  }

  async function syncClima() {
    if (!state.tvId || state.config.exibir_clima === false) {
      rodapeDirEl.textContent = '';
      return;
    }
    try {
      const res = await apiFetch(`/api/clima/${encodeURIComponent(state.tvId)}`);
      if (res.ok) {
        const c = await res.json();
        if (c && c.cidade && c.temperatura !== undefined) {
          state.clima = c;
          const extras = [];
          if (c.sensacao !== undefined && c.sensacao !== null) extras.push(`Sensação ${c.sensacao}°`);
          if (c.umidade !== undefined && c.umidade !== null) extras.push(`💧 ${c.umidade}%`);
          const localStr = `${c.cidade}${c.estado ? '/' + c.estado : ''}`;
          rodapeDirEl.textContent = `${localStr} ${c.temperatura}°C${extras.length ? ' • ' + extras.join(' • ') : ''}`;
          return;
        }
      }
    } catch {}
    if (!state.clima) rodapeDirEl.textContent = '';
  }

  /* =========================
     HEARTBEAT + TELEMETRIA + COMANDOS REMOTOS
  ========================= */
  function detectAndroidVersion() {
    const m = (navigator.userAgent || '').match(/Android\s([0-9.]+)/i);
    return m ? `Android ${m[1]}` : 'Web/Desktop';
  }

  async function sendHeartbeat() {
    if (!state.tvId) return;
    const storage = await getStorageEstimate();
    try {
      const res = await apiFetch(`/api/ping/${encodeURIComponent(state.tvId)}`, {
        method: 'POST',
        body: {
          status_player: state.statusPlayer,
          versao_android: detectAndroidVersion(),
          versao_player: PLAYER_VERSION,
          navegador: (navigator.userAgent || '').slice(0, 150),
          resolucao: `${window.screen.width}x${window.screen.height}`,
          armazenamento_livre: storage.livre,
          armazenamento_total: storage.total,
          playlist_ativa: state.activeVersion || 'local',
          midia_atual: state.midiaAtual,
          progresso_sync: state.progressoSync,
          ultimo_erro: state.ultimoErro,
          uptime_segundos: Math.floor((Date.now() - START_TIME) / 1000),
        },
        timeout: 10000,
      });

      if (res.status === 401) {
        const err = await res.json().catch(() => ({}));
        if (err.revogado) {
          handleRevokedToken();
          return;
        }
      }

      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.comandos)) {
          for (const cmd of data.comandos) executeCommand(cmd);
        }
        flushPoP();
      }
    } catch {}
  }

  async function ackCommand(cmdId, status, resultado) {
    try {
      await apiFetch(`/api/tv/${encodeURIComponent(state.tvId)}/comando/${encodeURIComponent(cmdId)}/ack`, {
        method: 'POST',
        body: { status, resultado: resultado || null },
      });
    } catch {}
  }

  function tryCapturePreview() {
    const el = state.activeMediaEl;
    if (!el) return null;
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 320;
      canvas.height = 180;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, 320, 180);
      ctx.drawImage(el, 0, 0, 320, 180);
      return canvas.toDataURL('image/jpeg', 0.6);
    } catch {
      return null; // CORS tainted ou elemento incompatível
    }
  }

  async function executeCommand(cmd) {
    if (!cmd || !cmd.id) return;
    switch (cmd.tipo) {
      case 'atualizar_playlist':
      case 'sincronizar':
        state.etag = null;
        await syncPlaylist(true);
        return ackCommand(cmd.id, 'executado', { version: state.activeVersion });
      case 'reiniciar_reproducao':
        state.indice = 0;
        state.anunciosRodados = 0;
        tocar();
        return ackCommand(cmd.id, 'executado');
      case 'recarregar_player':
        await ackCommand(cmd.id, 'executado');
        setTimeout(() => window.location.reload(), 500);
        return;
      case 'limpar_cache':
        if (hasCacheStorage()) await caches.delete(MEDIA_CACHE_NAME).catch(() => {});
        lsDel('playlist_cache');
        lsDel('media_hashes');
        state.etag = null;
        await syncPlaylist(true);
        return ackCommand(cmd.id, 'executado', { cache_limpo: true });
      case 'alterar_orientacao':
        if (cmd.payload) {
          if (cmd.payload.rotacao !== undefined) state.config.rotacao = Number(cmd.payload.rotacao) || 0;
          if (cmd.payload.orientacao) state.config.orientacao = cmd.payload.orientacao;
          applyLayoutConfig();
        }
        return ackCommand(cmd.id, 'executado');
      case 'alterar_volume':
        if (cmd.payload) {
          state.config.volume = Number(cmd.payload.volume) || 0;
          if (state.activeVideo) {
            state.activeVideo.muted = state.config.volume <= 0;
            state.activeVideo.volume = Math.max(0, Math.min(1, state.config.volume / 100));
          }
        }
        return ackCommand(cmd.id, 'executado');
      case 'diagnostico': {
        const storage = await getStorageEstimate();
        return ackCommand(cmd.id, 'executado', {
          modo: 'modern',
          versao: PLAYER_VERSION,
          storage,
          caps: window.__SAMIDIA_CAPS || {},
          screen: `${window.screen.width}x${window.screen.height}`,
        });
      }
      case 'capturar_previa': {
        const dataUrl = tryCapturePreview();
        if (dataUrl) return ackCommand(cmd.id, 'executado', { preview_data_url: dataUrl });
        return ackCommand(cmd.id, 'nao_suportado', { motivo: 'Mídia atual não permite captura por política CORS ou tipo de slide' });
      }
      default:
        return ackCommand(cmd.id, 'nao_suportado', { motivo: 'Comando desconhecido' });
    }
  }

  function handleRevokedToken() {
    clearTimers();
    releaseActiveMedia();
    lsDel('tv_id');
    lsDel('device_token');
    lsDel('playlist_cache');
    state.tvId = null;
    state.deviceToken = null;
    startPairingFlow('Dispositivo revogado pelo administrador. Vincule novamente.');
  }

  /* =========================
     RENDERIZAÇÃO DE MÍDIAS & WIDGETS
  ========================= */
  function getFitClass() {
    const m = state.config.modo_exibicao || 'cover';
    return ['cover', 'contain', 'fill', 'center'].includes(m) ? `fit-${m}` : 'fit-cover';
  }

  function renderContingencia(sub) {
    releaseActiveMedia();
    state.statusPlayer = 'erro';
    state.midiaAtual = 'Contingência';
    const titulo = state.config.tela_contingencia_texto || state.config.nome_tela || 'SAmídia Digital Signage';
    conteudoEl.innerHTML = `
      <div class="contingencia-screen"><div class="contingencia-cell">
        <img class="contingencia-logo" src="/img/fallback.jpg" alt="SAmídia" />
        <div class="contingencia-titulo">${escapeHtml(titulo)}</div>
        <div class="contingencia-sub">${escapeHtml(sub || 'Tentando recuperar reprodução automaticamente...')}</div>
      </div></div>`;
    armWatchdog(15000, () => {
      state.falhasConsecutivas = 0;
      syncPlaylist(false);
      tocar();
    });
  }

  async function renderMidia(item) {
    clearWatchdog();
    const mySeq = ++state.renderSeq;

    const inicioMs = Date.now();
    const durSec = Number(item.duracao) || (item.tipo === 'video' ? 20 : 10);
    state.midiaAtual = item.nome || item.id;
    state.statusPlayer = 'reproduzindo';

    const finishSuccess = () => {
      if (mySeq !== state.renderSeq) return;
      state.falhasConsecutivas = 0;
      state.ultimoErro = null;
      const fimMs = Date.now();
      if (item.id !== 'fallback') {
        queuePoP({
          evento_id: makeEventId(),
          tv_id: state.tvId,
          campanha_id: item.campanha_id || null,
          midia_id: item.id,
          tipo: item.tipo,
          inicio: inicioMs,
          fim: fimMs,
          duracao: Math.round((fimMs - inicioMs) / 1000),
          concluida: true,
        });
      }
      tocar();
    };

    const finishError = (reason) => {
      if (mySeq !== state.renderSeq) return;
      state.falhasConsecutivas++;
      state.ultimoErro = reason;
      const fimMs = Date.now();
      if (item.id !== 'fallback') {
        queuePoP({
          evento_id: makeEventId(),
          tv_id: state.tvId,
          campanha_id: item.campanha_id || null,
          midia_id: item.id,
          tipo: item.tipo,
          inicio: inicioMs,
          fim: fimMs,
          duracao: Math.round((fimMs - inicioMs) / 1000),
          concluida: false,
          erro: reason,
        });
      }
      if (state.falhasConsecutivas >= Math.max(state.activePlaylist.length, 3)) {
        renderContingencia('Aguardando mídias válidas...');
      } else {
        tocar();
      }
    };

    if (item.tipo === 'dynamic_screen' && item.dynamic_screen && window.SAmidiaDynamicRenderer) {
      try {
        const layer = document.createElement('div');
        transitionToLayer(layer, {});
        const cleanup = window.SAmidiaDynamicRenderer.renderInto(layer, item.dynamic_screen, {
          clima: state.clima,
          config: state.config,
        });
        if (state.activeLayer && state.activeLayer.el === layer) {
          state.activeLayer.dynamicCleanup = cleanup;
          state.activeDynamicCleanup = cleanup;
        }
        armWatchdog(durSec * 1000, finishSuccess);
      } catch (e) {
        finishError('Falha ao renderizar tela dinâmica');
      }
      return;
    }

    if (item.tipo === 'texto') {
      const layer = document.createElement('div');
      layer.innerHTML = `
        <div class="slide-texto"><div class="slide-texto-inner">
          <div class="slide-texto-titulo">${escapeHtml(item.nome || 'Comunicado')}</div>
          <div class="slide-texto-corpo">${escapeHtml(item.conteudo_texto || '')}</div>
        </div></div>`;
      transitionToLayer(layer, {});
      armWatchdog(durSec * 1000, finishSuccess);
      return;
    }

    if (item.tipo === 'html') {
      const layer = document.createElement('div');
      const iframe = document.createElement('iframe');
      iframe.className = 'slide-html-frame';
      iframe.setAttribute('sandbox', 'allow-same-origin');
      iframe.srcdoc = item.conteudo_texto || '';
      layer.appendChild(iframe);
      transitionToLayer(layer, {});
      armWatchdog(durSec * 1000, finishSuccess);
      return;
    }

    const resolved = await resolvePlayableUrl(item.url);
    if (mySeq !== state.renderSeq) {
      if (resolved.isObjectUrl) {
        try { URL.revokeObjectURL(resolved.src); } catch {}
      }
      return;
    }
    const objUrl = resolved.isObjectUrl ? resolved.src : null;

    const wrap = document.createElement('div');
    wrap.className = `midia-wrap ${getFitClass()}`;

    if (item.tipo === 'imagem') {
      const img = document.createElement('img');
      img.className = 'midia-el';
      img.crossOrigin = 'anonymous';
      img.decoding = 'async';

      let settled = false;
      const onReady = () => {
        if (settled) return;
        settled = true;
        if (mySeq !== state.renderSeq) {
          if (objUrl) { try { URL.revokeObjectURL(objUrl); } catch {} }
          return;
        }
        wrap.appendChild(img);
        transitionToLayer(wrap, { objectUrl: objUrl, mediaEl: img });
        armWatchdog(durSec * 1000, finishSuccess);
      };

      img.onload = () => {
        if (typeof img.decode === 'function') {
          img.decode().catch(() => {}).finally(onReady);
        } else {
          onReady();
        }
      };
      img.onerror = () => {
        if (settled) return;
        settled = true;
        if (objUrl) { try { URL.revokeObjectURL(objUrl); } catch {} }
        finishError('Imagem indisponível ou corrompida');
      };
      // Timeout de segurança caso a imagem demore muito para carregar
      armWatchdog(12000, () => {
        if (!settled) {
          settled = true;
          if (objUrl) { try { URL.revokeObjectURL(objUrl); } catch {} }
          finishError('Tempo esgotado ao carregar imagem');
        }
      });
      img.src = resolved.src;
      return;
    }

    if (item.tipo === 'video') {
      const video = document.createElement('video');
      video.className = 'midia-el';
      video.playsInline = true;
      video.controls = false;
      video.preload = 'auto';
      const vol = Number(state.config.volume) || 0;
      video.muted = vol <= 0;
      video.volume = Math.max(0, Math.min(1, vol / 100));

      video.onended = finishSuccess;
      video.onerror = () => finishError('Erro de decodificação de vídeo');
      video.src = resolved.src;
      wrap.appendChild(video);
      transitionToLayer(wrap, { objectUrl: objUrl, video, mediaEl: video });

      try {
        await video.play();
      } catch {
        video.muted = true;
        try {
          await video.play();
        } catch {
          finishError('Autoplay bloqueado pelo navegador');
          return;
        }
      }

      if (mySeq !== state.renderSeq) return;
      const safeDur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : durSec;
      armWatchdog((safeDur + 12) * 1000, finishSuccess);
      return;
    }

    finishError('Tipo de mídia desconhecido');
  }

  function renderNoticia() {
    if (!state.noticias.length) return tocar();
    clearWatchdog();
    state.renderSeq++;
    const n = state.noticias[Math.floor(Math.random() * state.noticias.length)];
    state.midiaAtual = `Notícia: ${n.titulo}`;
    const fonteBase = n.fonte || 'Últimas Notícias';
    const badgeTxt = n.regiao_label && !fonteBase.toLowerCase().includes(String(n.regiao_label).toLowerCase())
      ? `${fonteBase} • ${n.regiao_label}`
      : fonteBase;
    const hasPhoto = Boolean(n.imagem && !String(n.imagem).includes('fallback.jpg'));
    const layer = document.createElement('div');
    layer.innerHTML = `
      <div class="noticia-full" style="${hasPhoto ? '' : 'background:linear-gradient(135deg,#0f172a 0%,#1e293b 55%,#0c4a6e 100%);'}">
        ${hasPhoto ? `<img class="noticia-img" src="${escapeHtml(n.imagem)}" alt="" />` : ''}
        <div class="noticia-overlay">
          <div class="noticia-badge">${escapeHtml(badgeTxt)}</div>
          <div class="noticia-titulo">${escapeHtml(n.titulo)}</div>
          ${n.resumo ? `<div class="noticia-resumo">${escapeHtml(n.resumo)}</div>` : ''}
        </div>
      </div>`;
    transitionToLayer(layer, {});
    armWatchdog((state.config.noticias_duracao || 10) * 1000, tocar);
  }

  function getClimaThemeClass(c) {
    if (c && c.is_day === 0) return 'clima-theme-night';
    const d = String((c && (c.condicao || c.descricao)) || '').toLowerCase();
    if (d.includes('rain') || d.includes('chuva') || d.includes('thunder') || d.includes('tempest')) return 'clima-theme-rain';
    if (d.includes('clear') || d.includes('limpo') || d.includes('sol')) return 'clima-theme-sun';
    return 'clima-theme-cloud';
  }

  function getClimaSvg(cond, size, isDay = 1) {
    const s = size || 96;
    const d = String(cond || '').toLowerCase();
    if (d.includes('thunder') || d.includes('tempest')) {
      return `<svg width="${s}" height="${s}" viewBox="0 0 64 64"><path d="M18 42h29a10 10 0 0 0 2-19.8A15 15 0 0 0 20 18a11 11 0 0 0-2 24z" fill="#94a3b8"/><polygon points="34,36 26,50 32,50 28,60 40,45 34,45" fill="#fbbf24"/></svg>`;
    }
    if (d.includes('rain') || d.includes('chuva') || d.includes('garoa')) {
      return `<svg width="${s}" height="${s}" viewBox="0 0 64 64"><path d="M18 39h29a10 10 0 0 0 2-19.8A15 15 0 0 0 20 15a11 11 0 0 0-2 24z" fill="#cbd5e1"/><line x1="23" y1="45" x2="20" y2="55" stroke="#38bdf8" stroke-width="3" stroke-linecap="round"/><line x1="33" y1="45" x2="30" y2="55" stroke="#38bdf8" stroke-width="3" stroke-linecap="round"/><line x1="43" y1="45" x2="40" y2="55" stroke="#38bdf8" stroke-width="3" stroke-linecap="round"/></svg>`;
    }
    if (d.includes('clear') || d.includes('limpo') || d.includes('sol')) {
      if (isDay === 0) {
        return `<svg width="${s}" height="${s}" viewBox="0 0 64 64"><path d="M40 14a18 18 0 1 0 10 32 15 15 0 0 1-10-32z" fill="#fde68a"/><circle cx="46" cy="18" r="2" fill="#fff"/><circle cx="52" cy="26" r="1.5" fill="#fff"/></svg>`;
      }
      return `<svg width="${s}" height="${s}" viewBox="0 0 64 64"><circle cx="32" cy="32" r="14" fill="#fbbf24"/><g stroke="#fde047" stroke-width="3.5" stroke-linecap="round"><line x1="32" y1="6" x2="32" y2="12"/><line x1="32" y1="52" x2="32" y2="58"/><line x1="6" y1="32" x2="12" y2="32"/><line x1="52" y1="32" x2="58" y2="32"/><line x1="14" y1="14" x2="18" y2="18"/><line x1="46" y1="46" x2="50" y2="50"/><line x1="14" y1="50" x2="18" y2="46"/><line x1="46" y1="18" x2="50" y2="14"/></g></svg>`;
    }
    if (d.includes('partly') || d.includes('parcial')) {
      return `<svg width="${s}" height="${s}" viewBox="0 0 64 64"><circle cx="24" cy="24" r="10" fill="#fbbf24"/><path d="M22 48h25a9 9 0 0 0 1.5-17.8A13 13 0 0 0 24 27a9.5 9.5 0 0 0-2 21z" fill="#e2e8f0"/></svg>`;
    }
    return `<svg width="${s}" height="${s}" viewBox="0 0 64 64"><path d="M16 46h32a11 11 0 0 0 2-21.8A16 16 0 0 0 19 20a12 12 0 0 0-3 26z" fill="#cbd5e1"/></svg>`;
  }

  function renderClima() {
    if (!state.clima || !state.clima.cidade) return tocar();
    clearWatchdog();
    state.renderSeq++;
    const c = state.clima;
    state.midiaAtual = `Clima: ${c.cidade} ${c.temperatura}°C`;

    const themeCls = getClimaThemeClass(c);
    const sunTimes =
      c.nascer_sol && c.por_sol
        ? `🌅 ${escapeHtml(c.nascer_sol)} &nbsp;•&nbsp; 🌇 ${escapeHtml(c.por_sol)}`
        : '';

    const minMaxHtml =
      c.max_hoje !== undefined && c.min_hoje !== undefined
        ? `<div class="clima-minmax"><span class="c-max">↑ ${escapeHtml(c.max_hoje)}°</span><span class="c-min">↓ ${escapeHtml(c.min_hoje)}°</span></div>`
        : '';

    const sensacaoHtml =
      c.sensacao !== undefined && c.sensacao !== null
        ? `<div class="clima-sensacao">Sensação térmica: <b>${escapeHtml(c.sensacao)}°C</b></div>`
        : '';

    const metricsHtml = `
      <div class="clima-metrics">
        <div class="clima-metric-box">
          <div class="clima-metric-label">💧 Umidade</div>
          <div class="clima-metric-val">${c.umidade !== null && c.umidade !== undefined ? escapeHtml(c.umidade) + '%' : '--'}</div>
          <div class="clima-metric-sub">Ar relativo</div>
        </div>
        <div class="clima-metric-box">
          <div class="clima-metric-label">💨 Vento</div>
          <div class="clima-metric-val">${c.vento_kmh !== null && c.vento_kmh !== undefined ? escapeHtml(c.vento_kmh) + ' km/h' : '--'}</div>
          <div class="clima-metric-sub">Velocidade</div>
        </div>
        <div class="clima-metric-box">
          <div class="clima-metric-label">☔ Chuva Hoje</div>
          <div class="clima-metric-val">${c.chance_chuva !== null && c.chance_chuva !== undefined ? escapeHtml(c.chance_chuva) + '%' : '0%'}</div>
          <div class="clima-metric-sub">Probabilidade</div>
        </div>
        <div class="clima-metric-box">
          <div class="clima-metric-label">☀️ Índice UV</div>
          <div class="clima-metric-val">${c.uv_max !== null && c.uv_max !== undefined ? escapeHtml(c.uv_max) : '--'}</div>
          <div class="clima-metric-sub">${escapeHtml(c.uv_nivel || 'Radiação solar')}</div>
        </div>
      </div>`;

    const prevHtml = (c.previsao || [])
      .map(
        (d) => `
      <div class="clima-prev-col">
        <div class="clima-prev-dia">${escapeHtml(d.dia)}</div>
        <div class="clima-prev-data">${escapeHtml(d.data_curta || '')}</div>
        <div class="clima-prev-ico">${getClimaSvg(d.condicao || d.descricao, 44, 1)}</div>
        <div class="clima-prev-desc">${escapeHtml(d.descricao || '')}</div>
        <div class="clima-prev-temp">${escapeHtml(d.max)}° <span class="clima-prev-min">${escapeHtml(d.min)}°</span></div>
        ${d.chance_chuva !== undefined ? `<div class="clima-prev-rain">☔ ${escapeHtml(d.chance_chuva)}%</div>` : ''}
      </div>`
      )
      .join('');

    const layer = document.createElement('div');
    layer.innerHTML = `
      <div class="clima-full ${themeCls}"><div class="clima-center"><div class="clima-card">
        <div class="clima-header">
          <div class="clima-header-left"><span class="clima-badge">Previsão do Tempo${c.regiao ? ' • ' + escapeHtml(c.regiao) : ''}</span></div>
          <div class="clima-header-right"><span class="clima-sun-times">${sunTimes}</span></div>
        </div>
        <div class="clima-hero">
          <div class="clima-hero-icon">${getClimaSvg(c.condicao || c.descricao, 118, c.is_day)}</div>
          <div class="clima-hero-temp-col">
            <div class="clima-temp">${escapeHtml(c.temperatura)}°</div>
            ${minMaxHtml}
          </div>
          <div class="clima-hero-info">
            <div class="clima-cidade">${escapeHtml(c.cidade)}${c.estado ? ' <span class="clima-uf">' + escapeHtml(c.estado) + '</span>' : ''}</div>
            <div class="clima-desc">${escapeHtml(c.descricao || '')}</div>
            ${sensacaoHtml}
          </div>
        </div>
        ${metricsHtml}
        <div class="clima-prev-title">Próximos Dias</div>
        <div class="clima-prev-table">${prevHtml}</div>
      </div></div></div>`;
    transitionToLayer(layer, {});
    armWatchdog((state.config.clima_duracao || 12) * 1000, tocar);
  }

  function tocar() {
    clearWatchdog();
    if (!state.activePlaylist.length) {
      renderContingencia('Aguardando playlist do painel...');
      return;
    }

    const nFreq = Number(state.config.noticias_frequencia) || 0;
    const cFreq = Number(state.config.clima_frequencia) || 0;

    if (state.config.exibir_noticias !== false && nFreq > 0 && state.anunciosRodados === nFreq && state.noticias.length) {
      state.anunciosRodados++;
      renderNoticia();
      return;
    }
    if (state.config.exibir_clima !== false && cFreq > 0 && state.anunciosRodados >= cFreq && state.clima) {
      state.anunciosRodados = 0;
      renderClima();
      return;
    }

    let item;
    if (state.config.aleatorio && state.activePlaylist.length > 1) {
      item = state.activePlaylist[Math.floor(Math.random() * state.activePlaylist.length)];
    } else {
      if (state.indice >= state.activePlaylist.length) state.indice = 0;
      item = state.activePlaylist[state.indice];
      state.indice = (state.indice + 1) % state.activePlaylist.length;
    }

    state.anunciosRodados++;
    renderMidia(item);
  }

  function updateClock() {
    if (state.config.exibir_relogio === false) {
      rodapeEsqEl.textContent = '';
      return;
    }
    const d = new Date();
    const dia = d.toLocaleDateString('pt-BR', { weekday: 'long' });
    const data = d.toLocaleDateString('pt-BR');
    const hora = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    rodapeEsqEl.textContent = `${dia.charAt(0).toUpperCase() + dia.slice(1)} - ${data} - ${hora}`;
  }

  /* =========================
     PAREAMENTO INTELIGENTE (6 DÍGITOS + QR CODE)
  ========================= */
  function startPairingFlow(msg) {
    clearTimers();
    releaseActiveMedia();
    state.statusPlayer = 'aguardando';

    const showUI = (code, statusMsg) => {
      const claimUrl = `${window.location.origin}/admin/tvs?parear=${encodeURIComponent(code)}`;
      conteudoEl.style.opacity = '1';
      conteudoEl.innerHTML = `
        <div class="pairing-screen"><div class="pairing-cell"><div class="pairing-box">
          <div class="pairing-brand">SAmídia Player</div>
          <div class="pairing-sub">Acesse <b>${escapeHtml(window.location.host)}/admin</b> → TVs → Parear Tela e digite o código:</div>
          <div class="pairing-code">${escapeHtml(code)}</div>
          <div class="pairing-meta">${escapeHtml(statusMsg)}</div>
          <div class="pairing-meta" style="font-size:12px;color:#64748b;word-break:break-all;">Link rápido: ${escapeHtml(claimUrl)}</div>
          <button type="button" class="pairing-btn" id="btn-new-code">Gerar novo código</button>
          <button type="button" class="pairing-btn pairing-btn-sec" id="btn-diag">Central de Diagnóstico</button>
        </div></div></div>`;
      document.getElementById('btn-new-code')?.addEventListener('click', requestNewCode);
      document.getElementById('btn-diag')?.addEventListener('click', () => { window.location.href = '/diagnostico.html'; });
    };

    const requestNewCode = async () => {
      if (state.pairingTimer) clearTimeout(state.pairingTimer);
      showUI('......', msg || 'Gerando código temporário...');
      try {
        const res = await apiFetch('/api/pairing/init', {
          method: 'POST',
          body: {
            versao_android: detectAndroidVersion(),
            versao_player: PLAYER_VERSION,
            navegador: (navigator.userAgent || '').slice(0, 140),
            resolucao: `${window.screen.width}x${window.screen.height}`,
          },
        });
        if (!res.ok) throw new Error();
        const data = await res.json();
        state.pairingCode = data.code;
        showUI(data.code, 'Código válido por 10 minutos (uso único). Aguardando vinculação...');
        pollStatus();
      } catch {
        showUI('OFFLINE', 'Sem conexão com o servidor. Tentando novamente em 10s...');
        state.pairingTimer = setTimeout(requestNewCode, 10000);
      }
    };

    const pollStatus = () => {
      state.pairingTimer = setTimeout(async () => {
        try {
          const res = await apiFetch(`/api/pairing/status/${encodeURIComponent(state.pairingCode)}`);
          if (res.status === 410 || res.status === 404) {
            requestNewCode();
            return;
          }
          if (res.ok) {
            const d = await res.json();
            if (d.status === 'pareado' && d.tv_id) {
              state.tvId = d.tv_id;
              state.deviceToken = d.device_token || null;
              lsSet('tv_id', state.tvId);
              if (state.deviceToken) lsSet('device_token', state.deviceToken);
              bootPlayback();
              return;
            }
          }
        } catch {}
        pollStatus();
      }, 4000);
    };

    requestNewCode();
  }

  function clearTimers() {
    clearWatchdog();
    clearTimeout(state.syncTimer);
    clearInterval(state.heartbeatTimer);
    clearInterval(state.climaTimer);
    clearInterval(state.clockTimer);
    clearTimeout(state.pairingTimer);
  }

  function bootPlayback() {
    clearTimers();
    updateClock();
    state.clockTimer = setInterval(updateClock, 1000);

    // Offline-first: inicia imediatamente com a última playlist REAL válida local
    // (não exibe fallback antigo em cache antes de consultar o servidor)
    const cached = safeParse(lsGet('playlist_cache'), null);
    const cachedReal =
      cached && Array.isArray(cached.playlist)
        ? cached.playlist.filter((i) => i.id !== 'fallback')
        : [];
    if (cachedReal.length > 0) {
      state.activePlaylist = cachedReal;
      state.activeVersion = cached.version || 'cached';
      if (cached.config) state.config = { ...state.config, ...cached.config };
      applyLayoutConfig();
      tocar();
    } else {
      if (cached && cached.config) state.config = { ...state.config, ...cached.config };
      applyLayoutConfig();
    }

    syncPlaylist(cachedReal.length === 0);
    syncClima();
    sendHeartbeat();

    state.heartbeatTimer = setInterval(sendHeartbeat, (state.config.heartbeat_interval || 30) * 1000);
    state.climaTimer = setInterval(syncClima, 10 * 60 * 1000);

    window.addEventListener('online', () => {
      state.backoffMs = 5000;
      syncPlaylist(false);
      sendHeartbeat();
      flushPoP();
    });
  }

  // Atalho secreto (5 toques no canto superior direito ou Ctrl+Shift+D)
  let tapCount = 0;
  let lastTap = 0;
  hotspotEl?.addEventListener('click', () => {
    const now = Date.now();
    tapCount = now - lastTap > 3000 ? 1 : tapCount + 1;
    lastTap = now;
    if (tapCount >= 5) {
      tapCount = 0;
      window.location.href = `/diagnostico.html?tv=${encodeURIComponent(state.tvId || '')}`;
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'd') {
      window.location.href = `/diagnostico.html?tv=${encodeURIComponent(state.tvId || '')}`;
    }
  });
  window.addEventListener('resize', applyLayoutConfig);

  // Inicialização
  const params = new URLSearchParams(window.location.search);
  const urlTv = params.get('tv');
  const urlToken = params.get('token');

  state.tvId = urlTv || lsGet('tv_id');
  state.deviceToken = urlToken || lsGet('device_token');
  if (urlTv) lsSet('tv_id', urlTv);
  if (urlToken) lsSet('device_token', urlToken);

  if (!state.tvId) startPairingFlow();
  else bootPlayback();
})();
