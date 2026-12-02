/* SAmidia Player Legacy v3.0.0 — 100% Strict ES5
   Compativel com Android 4.4 / 5.1 / 6+ WebViews, Chromium 30+, TV Boxes 1GB RAM.
   Sem arrow functions, sem const/let, sem async/await, sem Promise, sem fetch, sem ES Modules. */
(function (win, doc) {
  'use strict';

  var PLAYER_VERSION = '3.0.0-legacy';
  var STORAGE_PREFIX = 'samidia_v3_';
  var START_TIME = new Date().getTime();

  var viewportEl = doc.getElementById('viewport');
  var conteudoEl = doc.getElementById('conteudo');
  var rodapeEsqEl = doc.getElementById('rodape-esq');
  var rodapeDirEl = doc.getElementById('rodape-dir');
  var tickerBarEl = doc.getElementById('ticker-bar');
  var tickerTextEl = doc.getElementById('ticker-text');
  var brandLogoEl = doc.getElementById('brand-logo');
  var hotspotEl = doc.getElementById('secret-hotspot');

  var state = {
    tvId: null,
    deviceToken: null,
    playlist: [],
    playlistVersion: null,
    playlistEtag: null,
    noticias: [],
    clima: null,
    config: {
      orientacao: 'horizontal',
      modo_exibicao: 'cover',
      rotacao: 0,
      heartbeat_interval: 30,
      sync_interval: 120,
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
      aleatorio: false
    },
    indice: 0,
    anunciosRodados: 0,
    falhasConsecutivas: 0,
    backoffMs: 5000,
    statusPlayer: 'aguardando',
    midiaAtual: '',
    ultimoErro: null,
    activeVideo: null,
    activeObjectUrl: null,
    activeDynamicCleanup: null,
    preloadedImg: null,
    watchdogTimer: null,
    syncTimer: null,
    heartbeatTimer: null,
    climaTimer: null,
    clockTimer: null,
    pairingTimer: null,
    pairingCode: null,
    destroyed: false
  };

  /* =========================
     UTILITARIOS ES5 SEGUROS
  ========================= */
  function lsGet(k) {
    try { return win.localStorage ? win.localStorage.getItem(STORAGE_PREFIX + k) : null; } catch (e) { return null; }
  }
  function lsSet(k, v) {
    try { if (win.localStorage) win.localStorage.setItem(STORAGE_PREFIX + k, v); } catch (e) {}
  }
  function lsDel(k) {
    try { if (win.localStorage) win.localStorage.removeItem(STORAGE_PREFIX + k); } catch (e) {}
  }
  function safeJsonParse(str, fallback) {
    if (str === null || str === undefined || str === '') return fallback;
    try {
      var parsed = JSON.parse(str);
      return parsed === null ? fallback : parsed;
    } catch (e) {
      return fallback;
    }
  }
  function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }
  function getQueryParam(name) {
    var q = win.location.search || '';
    if (q.charAt(0) === '?') q = q.substring(1);
    var parts = q.split('&');
    for (var i = 0; i < parts.length; i++) {
      var kv = parts[i].split('=');
      if (decodeURIComponent(kv[0] || '') === name) {
        return decodeURIComponent((kv[1] || '').replace(/\+/g, ' '));
      }
    }
    return null;
  }
  function makeEventId() {
    return 'ev_' + (new Date().getTime()) + '_' + Math.floor(Math.random() * 1000000);
  }
  function getJitterMs(baseMs) {
    var jitter = Math.floor(Math.random() * Math.min(3000, baseMs * 0.2));
    return baseMs + jitter;
  }

  /* =========================
     XHR (SEM FETCH / SEM PROMISE)
  ========================= */
  function xhrRequest(opts, cb) {
    var xhr = new XMLHttpRequest();
    var done = false;
    function finish(err, status, body, responseHeaders) {
      if (done) return;
      done = true;
      cb(err, status, body, responseHeaders);
    }
    try {
      xhr.open(opts.method || 'GET', opts.url, true);
      xhr.timeout = opts.timeout || 15000;
      if (state.deviceToken) {
        xhr.setRequestHeader('X-Device-Token', state.deviceToken);
      }
      if (opts.headers) {
        for (var h in opts.headers) {
          if (opts.headers.hasOwnProperty(h)) {
            xhr.setRequestHeader(h, opts.headers[h]);
          }
        }
      }
      if (opts.body !== undefined) {
        xhr.setRequestHeader('Content-Type', 'application/json');
      }
      xhr.onreadystatechange = function () {
        if (xhr.readyState === 4) {
          var etag = null;
          try { etag = xhr.getResponseHeader('ETag'); } catch (e) {}
          if (xhr.status === 0) {
            finish(new Error('network_error'), 0, null, {});
          } else {
            finish(null, xhr.status, xhr.responseText, { etag: etag });
          }
        }
      };
      xhr.ontimeout = function () { finish(new Error('timeout'), 0, null, {}); };
      xhr.onerror = function () { finish(new Error('network_error'), 0, null, {}); };
      xhr.send(opts.body !== undefined ? JSON.stringify(opts.body) : null);
    } catch (e) {
      finish(e, 0, null, {});
    }
  }

  /* =========================
     LIMPEZA AGRESSIVA DE MEMORIA (1GB RAM)
  ========================= */
  function clearWatchdog() {
    if (state.watchdogTimer) {
      clearTimeout(state.watchdogTimer);
      state.watchdogTimer = null;
    }
  }

  function armWatchdog(ms, fn) {
    clearWatchdog();
    state.watchdogTimer = setTimeout(function () {
      state.watchdogTimer = null;
      fn();
    }, ms);
  }

  function releaseActiveMedia() {
    if (typeof state.activeDynamicCleanup === 'function') {
      try { state.activeDynamicCleanup(); } catch (e) {}
      state.activeDynamicCleanup = null;
    }
    if (state.activeVideo) {
      try {
        state.activeVideo.onended = null;
        state.activeVideo.onerror = null;
        state.activeVideo.oncanplay = null;
        state.activeVideo.pause();
        state.activeVideo.removeAttribute('src');
        state.activeVideo.load();
      } catch (e) {}
      state.activeVideo = null;
    }
    if (state.activeObjectUrl && win.URL && win.URL.revokeObjectURL) {
      try { win.URL.revokeObjectURL(state.activeObjectUrl); } catch (e) {}
      state.activeObjectUrl = null;
    }
    while (conteudoEl.firstChild) {
      conteudoEl.removeChild(conteudoEl.firstChild);
    }
  }

  /* =========================
     ROTACAO E LAYOUT (SEM SUPORTE NATIVO)
  ========================= */
  function resolveVirtualCanvas(cfg) {
    var orient = cfg.orientacao === 'vertical' ? 'vertical' : 'horizontal';
    var raw = String(cfg.resolucao || '1280x720').toLowerCase();
    var cw = orient === 'vertical' ? 720 : 1280;
    var ch = orient === 'vertical' ? 1280 : 720;

    if (raw !== 'auto' && raw !== 'padrao') {
      var m = raw.match(/^(\d{3,4})x(\d{3,4})$/);
      if (m) {
        var pw = parseInt(m[1], 10);
        var ph = parseInt(m[2], 10);
        if (pw >= 640 && ph >= 480) {
          cw = pw;
          ch = ph;
        }
      }
    }

    if (orient === 'vertical' && cw > ch) {
      var tmp1 = cw; cw = ch; ch = tmp1;
    } else if (orient === 'horizontal' && ch > cw) {
      var tmp2 = cw; cw = ch; ch = tmp2;
    }

    if (orient === 'horizontal' && (cw < 1280 || ch < 720)) {
      cw = 1280; ch = 720;
    } else if (orient === 'vertical' && (cw < 720 || ch < 1280)) {
      cw = 720; ch = 1280;
    }
    return { width: cw, height: ch };
  }

  function applyLayoutConfig() {
    var cfg = state.config || {};
    var rot = parseInt(cfg.rotacao, 10) || 0;
    var winW = win.innerWidth || doc.documentElement.clientWidth || 1280;
    var winH = win.innerHeight || doc.documentElement.clientHeight || 720;
    var canvas = resolveVirtualCanvas(cfg);
    var escalaPct = parseInt(cfg.escala_tela, 10) || 100;
    if (escalaPct < 50) escalaPct = 50;
    if (escalaPct > 125) escalaPct = 125;
    var overscanPct = parseInt(cfg.margem_overscan, 10) || 0;
    if (overscanPct < 0) overscanPct = 0;
    if (overscanPct > 12) overscanPct = 12;

    var safeW = winW * (1 - (overscanPct * 2) / 100);
    var safeH = winH * (1 - (overscanPct * 2) / 100);
    var swapped = (rot === 90 || rot === 270);
    var availW = swapped ? safeH : safeW;
    var availH = swapped ? safeW : safeH;
    var scale = Math.min(availW / canvas.width, availH / canvas.height) * (escalaPct / 100);
    var tf = (rot ? ('rotate(' + rot + 'deg) ') : '') + 'scale(' + scale.toFixed(4) + ')';

    viewportEl.style.width = canvas.width + 'px';
    viewportEl.style.height = canvas.height + 'px';
    viewportEl.style.left = ((winW - canvas.width) / 2) + 'px';
    viewportEl.style.top = ((winH - canvas.height) / 2) + 'px';
    viewportEl.style.webkitTransformOrigin = 'center center';
    viewportEl.style.transformOrigin = 'center center';
    viewportEl.style.webkitTransform = tf;
    viewportEl.style.transform = tf;

    var classes = ['mode-legacy'];
    if (cfg.exibir_relogio === false && cfg.exibir_clima === false) {
      classes.push('no-footer');
    }
    if (cfg.ticker_texto && String(cfg.ticker_texto).replace(/\s/g, '') !== '') {
      classes.push('has-ticker');
      tickerTextEl.innerHTML = escapeHtml(cfg.ticker_texto);
      tickerBarEl.style.display = 'block';
    } else {
      tickerBarEl.style.display = 'none';
    }
    doc.body.className = classes.join(' ');

    if (cfg.logo) {
      brandLogoEl.src = cfg.logo;
      brandLogoEl.style.display = 'block';
    } else {
      brandLogoEl.style.display = 'none';
    }
  }

  /* =========================
     PROOF OF PLAY (FILA OFFLINE COM DEDUPLICACAO)
  ========================= */
  function queueProofOfPlay(evento) {
    if (!state.tvId) return;
    var list = safeJsonParse(lsGet('pop_queue'), []);
    if (!list || !(list instanceof Array)) list = [];
    list.push(evento);
    if (list.length > 300) list = list.slice(list.length - 300);
    lsSet('pop_queue', JSON.stringify(list));
    flushProofOfPlay();
  }

  function flushProofOfPlay() {
    if (!state.tvId) return;
    var list = safeJsonParse(lsGet('pop_queue'), []);
    if (!list || !list.length) return;
    var batch = list.slice(0, 40);
    xhrRequest({
      method: 'POST',
      url: '/api/relatorio',
      body: { tv_id: state.tvId, eventos: batch },
      timeout: 10000
    }, function (err, status) {
      if (!err && status >= 200 && status < 300) {
        var current = safeJsonParse(lsGet('pop_queue'), []);
        if (current && current.length >= batch.length) {
          current.splice(0, batch.length);
          lsSet('pop_queue', JSON.stringify(current));
        }
      }
    });
  }

  /* =========================
     HEARTBEAT + COMANDOS REMOTOS (HTTP POLLING)
  ========================= */
  function detectAndroidVersion() {
    var ua = (win.navigator && win.navigator.userAgent) ? win.navigator.userAgent : '';
    var m = ua.match(/Android\s([0-9.]+)/i);
    return m ? ('Android ' + m[1]) : 'Web/Desktop';
  }

  function sendHeartbeat() {
    if (!state.tvId || state.destroyed) return;
    var uptimeSec = Math.floor((new Date().getTime() - START_TIME) / 1000);
    var resStr = (win.screen ? win.screen.width + 'x' + win.screen.height : 'unknown');

    xhrRequest({
      method: 'POST',
      url: '/api/ping/' + encodeURIComponent(state.tvId),
      timeout: 10000,
      body: {
        status_player: state.statusPlayer,
        versao_android: detectAndroidVersion(),
        versao_player: PLAYER_VERSION,
        navegador: (win.navigator && win.navigator.userAgent) ? win.navigator.userAgent.slice(0, 150) : 'unknown',
        resolucao: resStr,
        playlist_ativa: state.playlistVersion || 'local',
        midia_atual: state.midiaAtual || '',
        progresso_sync: 100,
        ultimo_erro: state.ultimoErro,
        uptime_segundos: uptimeSec
      }
    }, function (err, status, body) {
      if (status === 401) {
        var parsedErr = safeJsonParse(body, {});
        if (parsedErr && parsedErr.revogado) {
          handleRevokedToken();
          return;
        }
      }
      if (!err && status === 200) {
        var data = safeJsonParse(body, {});
        if (data && data.comandos && data.comandos.length) {
          for (var i = 0; i < data.comandos.length; i++) {
            executeCommand(data.comandos[i]);
          }
        }
        flushProofOfPlay();
      }
    });
  }

  function ackCommand(cmdId, status, resultado) {
    if (!state.tvId) return;
    xhrRequest({
      method: 'POST',
      url: '/api/tv/' + encodeURIComponent(state.tvId) + '/comando/' + encodeURIComponent(cmdId) + '/ack',
      body: { status: status, resultado: resultado || null },
      timeout: 8000
    }, function () {});
  }

  function executeCommand(cmd) {
    if (!cmd || !cmd.id) return;
    var t = cmd.tipo;
    if (t === 'atualizar_playlist' || t === 'sincronizar') {
      state.playlistEtag = null;
      syncPlaylist(true);
      ackCommand(cmd.id, 'executado', { modo: 'legacy' });
    } else if (t === 'reiniciar_reproducao') {
      state.indice = 0;
      state.anunciosRodados = 0;
      tocar();
      ackCommand(cmd.id, 'executado');
    } else if (t === 'recarregar_player') {
      ackCommand(cmd.id, 'executado');
      setTimeout(function () { win.location.reload(); }, 600);
    } else if (t === 'limpar_cache') {
      lsDel('playlist_cache');
      state.playlistEtag = null;
      syncPlaylist(true);
      ackCommand(cmd.id, 'executado', { cache_limpo: 'localStorage_manifest' });
    } else if (t === 'alterar_orientacao' && cmd.payload) {
      if (cmd.payload.rotacao !== undefined) state.config.rotacao = parseInt(cmd.payload.rotacao, 10) || 0;
      if (cmd.payload.orientacao) state.config.orientacao = cmd.payload.orientacao;
      applyLayoutConfig();
      ackCommand(cmd.id, 'executado');
    } else if (t === 'alterar_volume' && cmd.payload) {
      state.config.volume = parseInt(cmd.payload.volume, 10) || 0;
      if (state.activeVideo) {
        try {
          state.activeVideo.muted = state.config.volume <= 0;
          state.activeVideo.volume = Math.max(0, Math.min(1, state.config.volume / 100));
        } catch (e) {}
      }
      ackCommand(cmd.id, 'executado');
    } else if (t === 'diagnostico') {
      ackCommand(cmd.id, 'executado', {
        modo: 'legacy',
        versao: PLAYER_VERSION,
        caps: win.__SAMIDIA_CAPS || {},
        screen: win.screen ? (win.screen.width + 'x' + win.screen.height) : 'unknown'
      });
    } else {
      // Nunca simular comandos não suportados no modo legado
      ackCommand(cmd.id, 'nao_suportado', { motivo: 'Recurso indisponível no modo legado' });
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
    startPairingFlow('Dispositivo desconectado pelo administrador. Gere um novo vínculo.');
  }

  /* =========================
     SINCRONIZACAO DE PLAYLIST (ETAG + BACKOFF COM JITTER)
  ========================= */
  function syncPlaylist(immediateRestart) {
    if (!state.tvId || state.destroyed) return;
    var headers = {};
    if (state.playlistEtag) {
      headers['If-None-Match'] = state.playlistEtag;
    }

    xhrRequest({
      method: 'GET',
      url: '/api/playlist/' + encodeURIComponent(state.tvId) + '?perfil=economico',
      headers: headers,
      timeout: 15000
    }, function (err, status, body, resHeaders) {
      if (status === 401) {
        var pe = safeJsonParse(body, {});
        if (pe && pe.revogado) {
          handleRevokedToken();
          return;
        }
      }

      if (!err && status === 304) {
        // Sem alterações — economiza 100% da banda
        state.backoffMs = 5000;
        scheduleNextSync();
        return;
      }

      if (!err && status === 200) {
        var data = safeJsonParse(body, null);
        if (data && data.playlist && data.playlist.length > 0) {
          var wasOnlyFallback = state.playlist && state.playlist.length === 1 && state.playlist[0].id === 'fallback';
          state.playlist = data.playlist;
          state.playlistVersion = data.version || String(new Date().getTime());
          state.playlistEtag = (resHeaders && resHeaders.etag) ? resHeaders.etag : null;
          if (data.config) {
            for (var k in data.config) {
              if (data.config.hasOwnProperty(k)) state.config[k] = data.config[k];
            }
          }
          // Salva apenas o manifesto JSON pequeno (nunca mídia binária em localStorage)
          lsSet('playlist_cache', JSON.stringify({
            version: state.playlistVersion,
            playlist: state.playlist,
            config: state.config
          }));
          applyLayoutConfig();
          state.backoffMs = 5000;
          state.ultimoErro = null;

          if (immediateRestart || wasOnlyFallback || !state.watchdogTimer) {
            state.indice = 0;
            tocar();
          }
        }
        syncNoticias();
        syncClima();
        scheduleNextSync();
      } else {
        // Falha de rede: mantém última playlist válida e usa backoff exponencial com jitter
        state.backoffMs = Math.min(120000, state.backoffMs * 2);
        scheduleNextSync(state.backoffMs);
      }
    });
  }

  function scheduleNextSync(customMs) {
    if (state.syncTimer) clearTimeout(state.syncTimer);
    var base = customMs || ((state.config.sync_interval || 120) * 1000);
    state.syncTimer = setTimeout(function () {
      syncPlaylist(false);
    }, getJitterMs(base));
  }

  function syncNoticias() {
    if (!state.tvId || state.config.exibir_noticias === false) return;
    xhrRequest({
      method: 'GET',
      url: '/api/noticias/' + encodeURIComponent(state.tvId),
      timeout: 10000
    }, function (err, status, body) {
      if (!err && status === 200) {
        var arr = safeJsonParse(body, []);
        if (arr && arr.length) state.noticias = arr;
      }
    });
  }

  function syncClima() {
    if (!state.tvId || state.config.exibir_clima === false) {
      rodapeDirEl.innerHTML = '';
      return;
    }
    xhrRequest({
      method: 'GET',
      url: '/api/clima/' + encodeURIComponent(state.tvId),
      timeout: 10000
    }, function (err, status, body) {
      if (!err && status === 200) {
        var c = safeJsonParse(body, null);
        if (c && c.cidade && c.temperatura !== undefined) {
          state.clima = c;
          var extra = '';
          if (c.sensacao !== undefined && c.sensacao !== null) extra += ' • Sensação ' + c.sensacao + '°';
          if (c.umidade !== undefined && c.umidade !== null) extra += ' • 💧 ' + c.umidade + '%';
          var localStr = c.cidade + (c.estado ? '/' + c.estado : '');
          rodapeDirEl.innerHTML = escapeHtml(localStr + ' ' + c.temperatura + '°C' + extra);
          return;
        }
      }
      if (!state.clima) rodapeDirEl.innerHTML = '';
    });
  }

  /* =========================
     PRÉ-CARREGAMENTO DE 1 ÚNICO ITEM (NEXT)
  ========================= */
  function preloadNextItem() {
    state.preloadedImg = null;
    if (!state.playlist || state.playlist.length < 2) return;
    var nextItem = state.playlist[state.indice % state.playlist.length];
    if (nextItem && nextItem.tipo === 'imagem' && nextItem.url) {
      var img = new Image();
      img.src = nextItem.url;
      state.preloadedImg = img;
    }
  }

  /* =========================
     RENDERIZACAO DE MIDIAS (TROCA DIRETA, ZERO VAZAMENTO)
  ========================= */
  function getFitClass() {
    var m = state.config.modo_exibicao || 'cover';
    if (m === 'contain' || m === 'fill' || m === 'center') return 'fit-' + m;
    return 'fit-cover';
  }

  function renderContingencia(sub) {
    releaseActiveMedia();
    state.statusPlayer = 'erro';
    state.midiaAtual = 'Contingencia';
    var titulo = state.config.tela_contingencia_texto || state.config.nome_tela || 'SAmídia Digital Signage';
    var div = doc.createElement('div');
    div.className = 'contingencia-screen';
    div.innerHTML =
      '<div class="contingencia-cell">' +
      '<img class="contingencia-logo" src="/img/fallback.jpg" alt="SAmidia" />' +
      '<div class="contingencia-titulo">' + escapeHtml(titulo) + '</div>' +
      '<div class="contingencia-sub">' + escapeHtml(sub || 'Reconectando automaticamente...') + '</div>' +
      '</div>';
    conteudoEl.appendChild(div);
    // Tenta recuperar sem entrar em loop agressivo
    armWatchdog(15000, function () {
      state.falhasConsecutivas = 0;
      syncPlaylist(false);
      tocar();
    });
  }

  function renderMidia(item) {
    releaseActiveMedia();
    clearWatchdog();

    var inicioMs = new Date().getTime();
    var durSec = parseInt(item.duracao, 10) || (item.tipo === 'video' ? 20 : 10);
    state.midiaAtual = item.nome || item.id;
    state.statusPlayer = 'reproduzindo';

    function onSuccessEnd() {
      state.falhasConsecutivas = 0;
      state.ultimoErro = null;
      var fimMs = new Date().getTime();
      if (item.id !== 'fallback') {
        queueProofOfPlay({
          evento_id: makeEventId(),
          tv_id: state.tvId,
          campanha_id: item.campanha_id || null,
          midia_id: item.id,
          tipo: item.tipo,
          inicio: inicioMs,
          fim: fimMs,
          duracao: Math.round((fimMs - inicioMs) / 1000),
          concluida: true
        });
      }
      tocar();
    }

    function onFail(reason) {
      state.falhasConsecutivas++;
      state.ultimoErro = reason || 'Erro ao reproduzir mídia';
      var fimMs = new Date().getTime();
      if (item.id !== 'fallback') {
        queueProofOfPlay({
          evento_id: makeEventId(),
          tv_id: state.tvId,
          campanha_id: item.campanha_id || null,
          midia_id: item.id,
          tipo: item.tipo,
          inicio: inicioMs,
          fim: fimMs,
          duracao: Math.round((fimMs - inicioMs) / 1000),
          concluida: false,
          erro: state.ultimoErro
        });
      }
      if (state.falhasConsecutivas >= Math.max(state.playlist.length, 3)) {
        renderContingencia('Aguardando mídias válidas...');
      } else {
        tocar();
      }
    }

    if (item.tipo === 'dynamic_screen' && item.dynamic_screen && win.SAmidiaDynamicRenderer) {
      try {
        state.activeDynamicCleanup = win.SAmidiaDynamicRenderer.renderInto(conteudoEl, item.dynamic_screen, {
          clima: state.clima,
          config: state.config
        });
        preloadNextItem();
        armWatchdog(durSec * 1000, onSuccessEnd);
      } catch (e) {
        onFail('Falha ao renderizar tela dinâmica');
      }
      return;
    }

    if (item.tipo === 'texto') {
      var d = doc.createElement('div');
      d.className = 'slide-texto';
      d.innerHTML =
        '<div class="slide-texto-inner">' +
        '<div class="slide-texto-titulo">' + escapeHtml(item.nome || 'Comunicado') + '</div>' +
        '<div class="slide-texto-corpo">' + escapeHtml(item.conteudo_texto || '') + '</div>' +
        '</div>';
      conteudoEl.appendChild(d);
      preloadNextItem();
      armWatchdog(durSec * 1000, onSuccessEnd);
      return;
    }

    if (item.tipo === 'html') {
      var iframe = doc.createElement('iframe');
      iframe.className = 'slide-html-frame';
      iframe.setAttribute('sandbox', 'allow-same-origin');
      iframe.srcdoc = item.conteudo_texto || '';
      conteudoEl.appendChild(iframe);
      preloadNextItem();
      armWatchdog(durSec * 1000, onSuccessEnd);
      return;
    }

    var wrap = doc.createElement('div');
    wrap.className = 'midia-wrap ' + getFitClass();

    if (item.tipo === 'imagem') {
      wrap.className += ' midia-fade-in';
      var img = doc.createElement('img');
      img.className = 'midia-el';
      img.onload = function () {
        wrap.className = 'midia-wrap ' + getFitClass() + ' midia-fade-in midia-fade-visible';
        preloadNextItem();
      };
      img.onerror = function () {
        onFail('Imagem indisponível ou corrompida');
      };
      img.src = item.url;
      wrap.appendChild(img);
      conteudoEl.appendChild(wrap);
      armWatchdog(durSec * 1000, onSuccessEnd);
      return;
    }

    if (item.tipo === 'video') {
      var video = doc.createElement('video');
      video.className = 'midia-el';
      video.setAttribute('playsinline', 'playsinline');
      video.setAttribute('webkit-playsinline', 'webkit-playsinline');
      video.preload = 'metadata';
      video.controls = false;
      var vol = parseInt(state.config.volume, 10) || 0;
      video.muted = vol <= 0;
      try { video.volume = Math.max(0, Math.min(1, vol / 100)); } catch (e) {}

      state.activeVideo = video;
      video.onended = function () { onSuccessEnd(); };
      video.onerror = function () { onFail('Erro de decodificação de vídeo'); };
      video.src = item.url;
      wrap.appendChild(video);
      conteudoEl.appendChild(wrap);

      try {
        var playRes = video.play();
        if (playRes && typeof playRes.catch === 'function') {
          playRes.catch(function () {
            video.muted = true;
            try { video.play(); } catch (e2) { onFail('Autoplay bloqueado'); }
          });
        }
      } catch (e) {
        onFail('Falha ao iniciar vídeo');
        return;
      }

      // Watchdog de segurança para vídeos travados
      armWatchdog((durSec + 12) * 1000, onSuccessEnd);
      preloadNextItem();
      return;
    }

    onFail('Tipo de mídia não suportado');
  }

  function renderNoticia() {
    if (!state.noticias || !state.noticias.length) return tocar();
    releaseActiveMedia();
    clearWatchdog();
    var n = state.noticias[Math.floor(Math.random() * state.noticias.length)];
    state.midiaAtual = 'Notícia: ' + (n.titulo || '');
    var fonteBase = n.fonte || 'Últimas Notícias';
    var badgeTxt = (n.regiao_label && fonteBase.toLowerCase().indexOf(String(n.regiao_label).toLowerCase()) === -1)
      ? (fonteBase + ' • ' + n.regiao_label)
      : fonteBase;

    var hasPhoto = Boolean(n.imagem && String(n.imagem).indexOf('fallback.jpg') === -1);
    var div = doc.createElement('div');
    div.className = 'noticia-full';
    if (!hasPhoto) div.style.background = '#0f172a';
    div.innerHTML =
      (hasPhoto ? '<img class="noticia-img" src="' + escapeHtml(n.imagem) + '" alt="" />' : '') +
      '<div class="noticia-overlay">' +
      '<div class="noticia-badge">' + escapeHtml(badgeTxt) + '</div>' +
      '<div class="noticia-titulo">' + escapeHtml(n.titulo || '') + '</div>' +
      (n.resumo ? '<div class="noticia-resumo">' + escapeHtml(n.resumo) + '</div>' : '') +
      '</div>';
    conteudoEl.appendChild(div);
    armWatchdog((state.config.noticias_duracao || 10) * 1000, tocar);
  }

  function getClimaThemeClass(c) {
    if (c && c.is_day === 0) return 'clima-theme-night';
    var d = String((c && (c.condicao || c.descricao)) || '').toLowerCase();
    if (d.indexOf('rain') !== -1 || d.indexOf('chuva') !== -1 || d.indexOf('thunder') !== -1 || d.indexOf('tempest') !== -1) return 'clima-theme-rain';
    if (d.indexOf('clear') !== -1 || d.indexOf('limpo') !== -1 || d.indexOf('sol') !== -1) return 'clima-theme-sun';
    return 'clima-theme-cloud';
  }

  function getClimaSvg(cond, size, isDay) {
    var s = size || 96;
    var d = String(cond || '').toLowerCase();
    if (d.indexOf('thunder') !== -1 || d.indexOf('tempest') !== -1) {
      return '<svg width="' + s + '" height="' + s + '" viewBox="0 0 64 64"><path d="M18 42h29a10 10 0 0 0 2-19.8A15 15 0 0 0 20 18a11 11 0 0 0-2 24z" fill="#94a3b8"/><polygon points="34,36 26,50 32,50 28,60 40,45 34,45" fill="#fbbf24"/></svg>';
    }
    if (d.indexOf('rain') !== -1 || d.indexOf('chuva') !== -1 || d.indexOf('garoa') !== -1) {
      return '<svg width="' + s + '" height="' + s + '" viewBox="0 0 64 64"><path d="M18 39h29a10 10 0 0 0 2-19.8A15 15 0 0 0 20 15a11 11 0 0 0-2 24z" fill="#cbd5e1"/><line x1="23" y1="45" x2="20" y2="55" stroke="#38bdf8" stroke-width="3" stroke-linecap="round"/><line x1="33" y1="45" x2="30" y2="55" stroke="#38bdf8" stroke-width="3" stroke-linecap="round"/><line x1="43" y1="45" x2="40" y2="55" stroke="#38bdf8" stroke-width="3" stroke-linecap="round"/></svg>';
    }
    if (d.indexOf('clear') !== -1 || d.indexOf('limpo') !== -1 || d.indexOf('sol') !== -1) {
      if (isDay === 0) {
        return '<svg width="' + s + '" height="' + s + '" viewBox="0 0 64 64"><path d="M40 14a18 18 0 1 0 10 32 15 15 0 0 1-10-32z" fill="#fde68a"/><circle cx="46" cy="18" r="2" fill="#fff"/></svg>';
      }
      return '<svg width="' + s + '" height="' + s + '" viewBox="0 0 64 64"><circle cx="32" cy="32" r="14" fill="#fbbf24"/><g stroke="#fde047" stroke-width="3.5" stroke-linecap="round"><line x1="32" y1="6" x2="32" y2="12"/><line x1="32" y1="52" x2="32" y2="58"/><line x1="6" y1="32" x2="12" y2="32"/><line x1="52" y1="32" x2="58" y2="32"/><line x1="14" y1="14" x2="18" y2="18"/><line x1="46" y1="46" x2="50" y2="50"/><line x1="14" y1="50" x2="18" y2="46"/><line x1="46" y1="18" x2="50" y2="14"/></g></svg>';
    }
    if (d.indexOf('partly') !== -1 || d.indexOf('parcial') !== -1) {
      return '<svg width="' + s + '" height="' + s + '" viewBox="0 0 64 64"><circle cx="24" cy="24" r="10" fill="#fbbf24"/><path d="M22 48h25a9 9 0 0 0 1.5-17.8A13 13 0 0 0 24 27a9.5 9.5 0 0 0-2 21z" fill="#e2e8f0"/></svg>';
    }
    return '<svg width="' + s + '" height="' + s + '" viewBox="0 0 64 64"><path d="M16 46h32a11 11 0 0 0 2-21.8A16 16 0 0 0 19 20a12 12 0 0 0-3 26z" fill="#cbd5e1"/></svg>';
  }

  function renderClima() {
    if (!state.clima || !state.clima.cidade) return tocar();
    releaseActiveMedia();
    clearWatchdog();
    var c = state.clima;
    state.midiaAtual = 'Clima: ' + c.cidade + ' ' + c.temperatura + '°C';

    var themeCls = getClimaThemeClass(c);
    var sunTimes = (c.nascer_sol && c.por_sol) ? ('🌅 ' + escapeHtml(c.nascer_sol) + ' • 🌇 ' + escapeHtml(c.por_sol)) : '';
    var minMaxHtml = (c.max_hoje !== undefined && c.min_hoje !== undefined)
      ? '<div class="clima-minmax"><span class="c-max">↑ ' + escapeHtml(c.max_hoje) + '°</span><span class="c-min">↓ ' + escapeHtml(c.min_hoje) + '°</span></div>'
      : '';
    var sensacaoHtml = (c.sensacao !== undefined && c.sensacao !== null)
      ? '<div class="clima-sensacao">Sensação térmica: <b>' + escapeHtml(c.sensacao) + '°C</b></div>'
      : '';

    var metricsHtml =
      '<div class="clima-metrics">' +
      '<div class="clima-metric-box"><div class="clima-metric-label">💧 Umidade</div><div class="clima-metric-val">' + (c.umidade !== null && c.umidade !== undefined ? escapeHtml(c.umidade) + '%' : '--') + '</div><div class="clima-metric-sub">Ar relativo</div></div>' +
      '<div class="clima-metric-box"><div class="clima-metric-label">💨 Vento</div><div class="clima-metric-val">' + (c.vento_kmh !== null && c.vento_kmh !== undefined ? escapeHtml(c.vento_kmh) + ' km/h' : '--') + '</div><div class="clima-metric-sub">Velocidade</div></div>' +
      '<div class="clima-metric-box"><div class="clima-metric-label">☔ Chuva Hoje</div><div class="clima-metric-val">' + (c.chance_chuva !== null && c.chance_chuva !== undefined ? escapeHtml(c.chance_chuva) + '%' : '0%') + '</div><div class="clima-metric-sub">Probabilidade</div></div>' +
      '<div class="clima-metric-box"><div class="clima-metric-label">☀️ Índice UV</div><div class="clima-metric-val">' + (c.uv_max !== null && c.uv_max !== undefined ? escapeHtml(c.uv_max) : '--') + '</div><div class="clima-metric-sub">' + escapeHtml(c.uv_nivel || 'Radiação solar') + '</div></div>' +
      '</div>';

    var prevHtml = '';
    var list = c.previsao || [];
    for (var i = 0; i < list.length; i++) {
      prevHtml +=
        '<div class="clima-prev-col">' +
        '<div class="clima-prev-dia">' + escapeHtml(list[i].dia) + '</div>' +
        '<div class="clima-prev-data">' + escapeHtml(list[i].data_curta || '') + '</div>' +
        '<div class="clima-prev-ico">' + getClimaSvg(list[i].condicao || list[i].descricao, 44, 1) + '</div>' +
        '<div class="clima-prev-desc">' + escapeHtml(list[i].descricao || '') + '</div>' +
        '<div class="clima-prev-temp">' + escapeHtml(list[i].max) + '° <span class="clima-prev-min">' + escapeHtml(list[i].min) + '°</span></div>' +
        (list[i].chance_chuva !== undefined ? '<div class="clima-prev-rain">☔ ' + escapeHtml(list[i].chance_chuva) + '%</div>' : '') +
        '</div>';
    }

    var div = doc.createElement('div');
    div.className = 'clima-full ' + themeCls;
    div.innerHTML =
      '<div class="clima-center"><div class="clima-card">' +
      '<div class="clima-header">' +
      '<div class="clima-header-left"><span class="clima-badge">Previsão do Tempo' + (c.regiao ? ' • ' + escapeHtml(c.regiao) : '') + '</span></div>' +
      '<div class="clima-header-right"><span class="clima-sun-times">' + sunTimes + '</span></div>' +
      '</div>' +
      '<div class="clima-hero">' +
      '<div class="clima-hero-icon">' + getClimaSvg(c.condicao || c.descricao, 118, c.is_day) + '</div>' +
      '<div class="clima-hero-temp-col"><div class="clima-temp">' + escapeHtml(c.temperatura) + '°</div>' + minMaxHtml + '</div>' +
      '<div class="clima-hero-info"><div class="clima-cidade">' + escapeHtml(c.cidade) + (c.estado ? ' <span class="clima-uf">' + escapeHtml(c.estado) + '</span>' : '') + '</div>' +
      '<div class="clima-desc">' + escapeHtml(c.descricao || '') + '</div>' + sensacaoHtml + '</div>' +
      '</div>' +
      metricsHtml +
      '<div class="clima-prev-title">Próximos Dias</div>' +
      '<div class="clima-prev-table">' + prevHtml + '</div>' +
      '</div></div>';
    conteudoEl.appendChild(div);
    armWatchdog((state.config.clima_duracao || 12) * 1000, tocar);
  }

  /* =========================
     LOOP PRINCIPAL
  ========================= */
  function tocar() {
    clearWatchdog();
    if (state.destroyed) return;
    if (!state.playlist || !state.playlist.length) {
      renderContingencia('Aguardando conteúdo do painel...');
      return;
    }

    var nFreq = parseInt(state.config.noticias_frequencia, 10) || 0;
    var cFreq = parseInt(state.config.clima_frequencia, 10) || 0;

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

    var item;
    if (state.config.aleatorio && state.playlist.length > 1) {
      item = state.playlist[Math.floor(Math.random() * state.playlist.length)];
    } else {
      if (state.indice >= state.playlist.length) state.indice = 0;
      item = state.playlist[state.indice];
      state.indice = (state.indice + 1) % state.playlist.length;
    }

    state.anunciosRodados++;
    renderMidia(item);
  }

  /* =========================
     RELÓGIO
  ========================= */
  function updateClock() {
    if (state.config.exibir_relogio === false) {
      rodapeEsqEl.innerHTML = '';
      return;
    }
    var d = new Date();
    var dias = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
    var pad = function (n) { return n < 10 ? '0' + n : String(n); };
    rodapeEsqEl.innerHTML =
      dias[d.getDay()] + ' - ' +
      pad(d.getDate()) + '/' + pad(d.getMonth() + 1) + '/' + d.getFullYear() + ' - ' +
      pad(d.getHours()) + ':' + pad(d.getMinutes());
  }

  /* =========================
     FLUXO DE PAREAMENTO INTELIGENTE (6 DÍGITOS)
  ========================= */
  function startPairingFlow(msg) {
    clearTimers();
    releaseActiveMedia();
    state.statusPlayer = 'aguardando';

    function showPairingUI(codeText, statusMsg) {
      releaseActiveMedia();
      var div = doc.createElement('div');
      div.className = 'pairing-screen';
      div.innerHTML =
        '<div class="pairing-cell"><div class="pairing-box">' +
        '<div class="pairing-brand">SAmídia Player <span style="color:#60a5fa;font-size:14px;">(Modo Legado)</span></div>' +
        '<div class="pairing-sub">Acesse o Painel Admin → TVs → Parear Tela e informe o código abaixo:</div>' +
        '<div class="pairing-code">' + escapeHtml(codeText) + '</div>' +
        '<div class="pairing-meta">' + escapeHtml(statusMsg || 'Aguardando vinculação...') + '</div>' +
        '<button type="button" class="pairing-btn" id="btn-new-code">Gerar novo código</button>' +
        '<button type="button" class="pairing-btn pairing-btn-sec" id="btn-diag">Diagnóstico</button>' +
        '</div></div>';
      conteudoEl.appendChild(div);

      var bNew = doc.getElementById('btn-new-code');
      if (bNew) bNew.onclick = function () { requestNewCode(); };
      var bDiag = doc.getElementById('btn-diag');
      if (bDiag) bDiag.onclick = function () { win.location.href = '/diagnostico.html'; };
    }

    function requestNewCode() {
      if (state.pairingTimer) clearTimeout(state.pairingTimer);
      showPairingUI('......', msg || 'Solicitando código ao servidor...');
      xhrRequest({
        method: 'POST',
        url: '/api/pairing/init',
        body: {
          versao_android: detectAndroidVersion(),
          versao_player: PLAYER_VERSION,
          navegador: (win.navigator && win.navigator.userAgent) ? win.navigator.userAgent.slice(0, 140) : '',
          resolucao: win.screen ? (win.screen.width + 'x' + win.screen.height) : ''
        }
      }, function (err, status, body) {
        if (!err && status === 201) {
          var data = safeJsonParse(body, {});
          if (data && data.code) {
            state.pairingCode = data.code;
            showPairingUI(data.code, 'Código válido por 10 minutos. Aguardando administrador...');
            pollPairingStatus();
            return;
          }
        }
        showPairingUI('OFFLINE', 'Sem conexão com o servidor. Tentando novamente em 10s...');
        state.pairingTimer = setTimeout(requestNewCode, 10000);
      });
    }

    function pollPairingStatus() {
      if (!state.pairingCode) return;
      state.pairingTimer = setTimeout(function () {
        xhrRequest({
          method: 'GET',
          url: '/api/pairing/status/' + encodeURIComponent(state.pairingCode)
        }, function (err, status, body) {
          if (!err && status === 200) {
            var d = safeJsonParse(body, {});
            if (d && d.status === 'pareado' && d.tv_id) {
              state.tvId = d.tv_id;
              state.deviceToken = d.device_token || null;
              lsSet('tv_id', state.tvId);
              if (state.deviceToken) lsSet('device_token', state.deviceToken);
              bootPlayback();
              return;
            }
          } else if (status === 410 || status === 404) {
            requestNewCode();
            return;
          }
          pollPairingStatus();
        });
      }, 4000);
    }

    requestNewCode();
  }

  /* =========================
     ATALHO SECRETO (5 TOQUES OU CTRL+SHIFT+D)
  ========================= */
  var tapCount = 0;
  var lastTap = 0;
  if (hotspotEl) {
    hotspotEl.onclick = function () {
      var now = new Date().getTime();
      if (now - lastTap > 3000) tapCount = 1;
      else tapCount++;
      lastTap = now;
      if (tapCount >= 5) {
        tapCount = 0;
        win.location.href = '/diagnostico.html?tv=' + encodeURIComponent(state.tvId || '');
      }
    };
  }
  doc.onkeydown = function (e) {
    e = e || win.event;
    if (e && e.ctrlKey && e.shiftKey && e.keyCode === 68) {
      win.location.href = '/diagnostico.html?tv=' + encodeURIComponent(state.tvId || '');
    }
  };

  function clearTimers() {
    clearWatchdog();
    if (state.syncTimer) clearTimeout(state.syncTimer);
    if (state.heartbeatTimer) clearInterval(state.heartbeatTimer);
    if (state.climaTimer) clearInterval(state.climaTimer);
    if (state.clockTimer) clearInterval(state.clockTimer);
    if (state.pairingTimer) clearTimeout(state.pairingTimer);
  }

  function bootPlayback() {
    clearTimers();
    updateClock();
    state.clockTimer = setInterval(updateClock, 1000);

    // Carrega última playlist REAL válida salva localmente (não exibe fallback antigo antes de consultar o servidor)
    var cached = safeJsonParse(lsGet('playlist_cache'), null);
    var cachedReal = [];
    if (cached && cached.playlist && cached.playlist.length > 0) {
      for (var ci = 0; ci < cached.playlist.length; ci++) {
        if (cached.playlist[ci] && cached.playlist[ci].id !== 'fallback') {
          cachedReal.push(cached.playlist[ci]);
        }
      }
    }
    if (cached && cached.config) {
      for (var k in cached.config) {
        if (cached.config.hasOwnProperty(k)) state.config[k] = cached.config[k];
      }
    }
    if (cachedReal.length > 0) {
      state.playlist = cachedReal;
      state.playlistVersion = cached.version || 'cached';
      applyLayoutConfig();
      tocar();
    } else {
      applyLayoutConfig();
    }

    syncPlaylist(cachedReal.length === 0);
    syncClima();
    sendHeartbeat();

    var hbMs = (state.config.heartbeat_interval || 30) * 1000;
    state.heartbeatTimer = setInterval(sendHeartbeat, hbMs);
    state.climaTimer = setInterval(syncClima, 10 * 60 * 1000);
  }

  /* =========================
     INICIALIZAÇÃO
  ========================= */
  var urlTv = getQueryParam('tv');
  var urlToken = getQueryParam('token');

  if (urlTv) {
    state.tvId = urlTv;
    lsSet('tv_id', urlTv);
  } else {
    state.tvId = lsGet('tv_id');
  }

  if (urlToken) {
    state.deviceToken = urlToken;
    lsSet('device_token', urlToken);
  } else {
    state.deviceToken = lsGet('device_token');
  }

  win.onresize = applyLayoutConfig;

  if (!state.tvId) {
    startPairingFlow();
  } else {
    bootPlayback();
  }
})(window, document);
