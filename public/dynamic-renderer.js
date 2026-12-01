/* SAmidia Dynamic Screen Renderer v3.2 — 100% Strict ES5
   Modular, extensivel, offline-first, compativel com Android 4.4+ / TV Boxes 1GB RAM.
   Sem const/let, sem arrow functions, sem async/await, sem CSS Grid, sem WebGL. */
(function (win, doc) {
  'use strict';

  var STORAGE_PREFIX = 'samidia_dyn_';
  var registry = {};

  function lsGet(k) {
    try { return win.localStorage ? win.localStorage.getItem(STORAGE_PREFIX + k) : null; } catch (e) { return null; }
  }
  function lsSet(k, v) {
    try { if (win.localStorage) win.localStorage.setItem(STORAGE_PREFIX + k, String(v)); } catch (e) {}
  }

  function escapeHtml(s) {
    if (s === null || s === undefined) return '';
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function hashString(str) {
    var h = 5381;
    for (var i = 0; i < str.length; i++) {
      h = ((h << 5) + h) + str.charCodeAt(i);
      h = h & 0x7fffffff;
    }
    return h;
  }

  function pad2(n) {
    return n < 10 ? '0' + n : String(n);
  }

  function getTimePeriod(hour) {
    if (hour >= 0 && hour < 5) return 'madrugada';
    if (hour >= 5 && hour < 12) return 'manha';
    if (hour >= 12 && hour < 18) return 'tarde';
    return 'noite';
  }

  function getGreeting(conteudo, now) {
    if (!conteudo) return '';
    if (conteudo.saudacao_automatica === false) {
      return conteudo.titulo_fixo || '';
    }
    var h = now.getHours();
    var p = getTimePeriod(h);
    if (p === 'madrugada') return conteudo.saudacao_madrugada || 'Boa madrugada!';
    if (p === 'manha') return conteudo.saudacao_manha || 'Bom dia!';
    if (p === 'tarde') return conteudo.saudacao_tarde || 'Boa tarde!';
    return conteudo.saudacao_noite || 'Boa noite!';
  }

  function selectPhrase(screenId, conteudo, frasesLista, now) {
    var fallback = (conteudo && conteudo.frase_fallback) ? conteudo.frase_fallback : 'Hoje é um ótimo dia para evoluir!';
    if (!frasesLista || !frasesLista.length) return { texto: fallback, autor: '' };

    var ddmm = pad2(now.getDate()) + '/' + pad2(now.getMonth() + 1);
    var ymd = now.getFullYear() + '-' + pad2(now.getMonth() + 1) + '-' + pad2(now.getDate());

    // 1. Prioridade para frases com data específica igual a hoje (DD/MM ou YYYY-MM-DD)
    var dated = [];
    for (var i = 0; i < frasesLista.length; i++) {
      var de = frasesLista[i].data_especifica;
      if (de && (de === ddmm || de === ymd)) dated.push(frasesLista[i]);
    }
    if (dated.length > 0) {
      return dated[hashString(screenId + ymd) % dated.length];
    }

    var modo = (conteudo && conteudo.modo_frases) ? conteudo.modo_frases : 'por_passagem';
    var pool = frasesLista;

    // Modo por horário filtra frases do período atual (fallback para todas se vazio)
    if (modo === 'horario') {
      var period = getTimePeriod(now.getHours());
      var matched = [];
      for (var j = 0; j < frasesLista.length; j++) {
        if (frasesLista[j].periodo_horario === period) matched.push(frasesLista[j]);
      }
      if (matched.length > 0) pool = matched;
    }

    if (modo === 'diaria') {
      // Seleção determinística por dia — permanece consistente mesmo após reinicializações!
      var idxDay = hashString(String(screenId) + '_' + ymd) % pool.length;
      return pool[idxDay];
    }

    if (modo === 'intervalo') {
      var mins = parseInt(conteudo.intervalo_minutos, 10) || 60;
      var bucket = Math.floor(now.getTime() / (mins * 60000));
      var idxInt = hashString(String(screenId) + '_' + bucket) % pool.length;
      return pool[idxInt];
    }

    if (modo === 'aleatoria') {
      var lastId = lsGet('last_rnd_' + screenId);
      var idxRnd = Math.floor(Math.random() * pool.length);
      if (pool.length > 1 && String(pool[idxRnd].id) === String(lastId)) {
        idxRnd = (idxRnd + 1) % pool.length;
      }
      lsSet('last_rnd_' + screenId, pool[idxRnd].id || idxRnd);
      return pool[idxRnd];
    }

    // 'sequencial', 'por_passagem' ou 'horario' -> avança índice persistido a cada passagem
    var curIdx = parseInt(lsGet('seq_' + screenId), 10);
    if (isNaN(curIdx) || curIdx < 0) curIdx = 0;
    var chosen = pool[curIdx % pool.length];
    lsSet('seq_' + screenId, (curIdx + 1) % pool.length);
    return chosen;
  }

  function buildWrapper(dyn, innerHtml, extraStyle) {
    var v = dyn.visual || {};
    var bg = v.bg_gradiente !== false
      ? ('linear-gradient(135deg, ' + (v.bg_cor || '#050507') + ' 0%, ' + (v.bg_cor2 || '#1a0613') + ' 100%)')
      : (v.bg_cor || '#050507');

    var margin = parseInt(v.margem_seguranca, 10) || 48;
    var align = v.alinhamento || 'center';
    var font = v.fonte || 'Roboto, Arial, sans-serif';
    var prim = v.cor_primaria || '#ec4899';
    var textCol = v.cor_texto || '#ffffff';
    var deco = v.elementos_decorativos || 'fitness_glow';
    var orientCls = dyn.orientacao === 'vertical' ? 'dyn-vertical' : 'dyn-horizontal';

    var bgImgHtml = '';
    if (v.bg_imagem) {
      var op = (v.bg_opacidade !== undefined && v.bg_opacidade !== null) ? Number(v.bg_opacidade) : 0.25;
      bgImgHtml = '<div class="dyn-bg-img" style="background-image:url(\'' + escapeHtml(v.bg_imagem) + '\');opacity:' + op + ';"></div>';
    }

    var decoHtml = '';
    if (deco === 'fitness_glow') {
      decoHtml =
        '<div class="dyn-deco-bar-top" style="background:' + escapeHtml(prim) + ';"></div>' +
        '<div class="dyn-deco-corner-tl" style="border-color:' + escapeHtml(prim) + ';"></div>' +
        '<div class="dyn-deco-corner-br" style="border-color:' + escapeHtml(prim) + ';"></div>';
    } else if (deco === 'linhas') {
      decoHtml =
        '<div class="dyn-deco-bar-top" style="background:' + escapeHtml(prim) + ';"></div>' +
        '<div class="dyn-deco-bar-bottom" style="background:' + escapeHtml(prim) + ';"></div>';
    } else if (deco === 'moldura') {
      decoHtml = '<div class="dyn-deco-frame" style="border-color:' + escapeHtml(prim) + ';"></div>';
    } else if (deco === 'confete') {
      decoHtml =
        '<div class="dyn-deco-bar-top" style="background:' + escapeHtml(prim) + ';"></div>' +
        '<div class="dyn-deco-dots" style="color:' + escapeHtml(prim) + ';">✦ &nbsp; ★ &nbsp; ✦</div>';
    }

    var logoHtml = '';
    if (v.logo_url) {
      var logoH = parseInt(v.logo_tamanho, 10) || 100;
      var pos = v.logo_posicao || 'topo_centro';
      logoHtml =
        '<div class="dyn-logo-wrap dyn-logo-' + escapeHtml(pos) + '">' +
        '<img src="' + escapeHtml(v.logo_url) + '" alt="Logo" style="max-height:' + logoH + 'px;" />' +
        '</div>';
    }

    var qrHtml = '';
    if (dyn.qr_svg && dyn.tipo_modelo !== 'promocao') {
      qrHtml =
        '<div class="dyn-qr-float">' +
        '<div class="dyn-qr-box">' + dyn.qr_svg + '</div>' +
        (v.qr_label ? '<div class="dyn-qr-lbl">' + escapeHtml(v.qr_label) + '</div>' : '') +
        '</div>';
    }

    return (
      '<div class="dyn-root ' + orientCls + '" style="background:' + escapeHtml(bg) + ';color:' + escapeHtml(textCol) + ';font-family:' + escapeHtml(font) + ';' + (extraStyle || '') + '">' +
      bgImgHtml +
      decoHtml +
      logoHtml +
      '<div class="dyn-stage" style="padding:' + margin + 'px;text-align:' + escapeHtml(align) + ';">' +
      '<div class="dyn-cell">' + innerHtml + '</div>' +
      '</div>' +
      qrHtml +
      '</div>'
    );
  }

  /* =========================
     MODELO 1: MOTIVACIONAL
  ========================= */
  registry.motivacional = function (dyn, ctx) {
    var v = dyn.visual || {};
    var c = dyn.conteudo || {};
    var now = new Date();
    var saudacao = getGreeting(c, now);
    var fraseObj = selectPhrase(dyn.id || 'mot', c, dyn.frases_lista || [], now);
    var prim = v.cor_primaria || '#ec4899';
    var sec = v.cor_secundaria || '#fbcfe8';
    var tSize = parseInt(v.tamanho_titulo, 10) || 44;
    var fSize = parseInt(v.tamanho_texto, 10) || 52;

    var inner =
      '<div class="dyn-mot-wrap">' +
      (saudacao ? '<div class="dyn-mot-greeting" style="color:' + escapeHtml(prim) + ';font-size:' + tSize + 'px;">' + escapeHtml(saudacao) + '</div>' : '') +
      '<div class="dyn-mot-divider" style="background:' + escapeHtml(prim) + ';"></div>' +
      '<div class="dyn-mot-quote" style="font-size:' + fSize + 'px;">“' + escapeHtml(fraseObj.texto) + '”</div>' +
      (fraseObj.autor ? '<div class="dyn-mot-author" style="color:' + escapeHtml(sec) + ';">— ' + escapeHtml(fraseObj.autor) + '</div>' : '') +
      (c.subtitulo ? '<div class="dyn-mot-sub" style="color:' + escapeHtml(sec) + ';">' + escapeHtml(c.subtitulo) + '</div>' : '') +
      '</div>';

    return { html: buildWrapper(dyn, inner), cleanup: null };
  };

  /* =========================
     MODELO 2: COMUNICADO
  ========================= */
  registry.comunicado = function (dyn) {
    var v = dyn.visual || {};
    var c = dyn.conteudo || {};
    var prim = v.cor_primaria || '#3b82f6';
    var sec = v.cor_secundaria || '#bfdbfe';
    var tSize = parseInt(v.tamanho_titulo, 10) || 48;
    var fSize = parseInt(v.tamanho_texto, 10) || 30;

    var inner =
      '<div class="dyn-card-panel" style="border-left:8px solid ' + escapeHtml(prim) + ';">' +
      (c.badge ? '<div class="dyn-pill" style="background:' + escapeHtml(prim) + ';">' + escapeHtml(c.badge) + '</div>' : '') +
      '<div class="dyn-title" style="font-size:' + tSize + 'px;">' + escapeHtml(c.titulo || 'Comunicado') + '</div>' +
      (c.subtitulo ? '<div class="dyn-sub" style="color:' + escapeHtml(sec) + ';">' + escapeHtml(c.subtitulo) + '</div>' : '') +
      '<div class="dyn-body" style="font-size:' + fSize + 'px;">' + escapeHtml(c.mensagem || '') + '</div>' +
      (c.destaque ? '<div class="dyn-highlight" style="border-color:' + escapeHtml(prim) + ';color:' + escapeHtml(sec) + ';">' + escapeHtml(c.destaque) + '</div>' : '') +
      '</div>';

    return { html: buildWrapper(dyn, inner), cleanup: null };
  };

  /* =========================
     MODELO 3: ANIVERSARIANTES
  ========================= */
  registry.aniversariantes = function (dyn) {
    var v = dyn.visual || {};
    var c = dyn.conteudo || {};
    var prim = v.cor_primaria || '#f472b6';
    var sec = v.cor_secundaria || '#fbcfe8';
    var now = new Date();
    var hojeDDMM = pad2(now.getDate()) + '/' + pad2(now.getMonth() + 1);
    var mesAtual = pad2(now.getMonth() + 1);

    var lista = c.lista || [];
    var filtrados = [];
    for (var i = 0; i < lista.length; i++) {
      var item = lista[i];
      if (!item || !item.nome) continue;
      var dStr = String(item.data || '');
      if (c.modo === 'dia') {
        if (dStr === hojeDDMM) filtrados.push(item);
      } else {
        var parts = dStr.split('/');
        if (!dStr || (parts.length >= 2 && parts[1] === mesAtual)) filtrados.push(item);
      }
    }
    if (filtrados.length === 0 && lista.length > 0) {
      filtrados = lista.slice(0, 6);
    }

    var cardsHtml = '';
    for (var j = 0; j < Math.min(filtrados.length, 6); j++) {
      var p = filtrados[j];
      var initials = String(p.nome || 'A').charAt(0).toUpperCase();
      var avatar = p.foto_url
        ? '<img class="dyn-bday-photo" src="' + escapeHtml(p.foto_url) + '" alt="" />'
        : '<div class="dyn-bday-avatar" style="background:' + escapeHtml(prim) + ';">' + escapeHtml(initials) + '</div>';
      cardsHtml +=
        '<div class="dyn-bday-card" style="border-color:' + escapeHtml(prim) + ';">' +
        avatar +
        '<div class="dyn-bday-name">' + escapeHtml(p.nome) + '</div>' +
        (p.cargo ? '<div class="dyn-bday-role" style="color:' + escapeHtml(sec) + ';">' + escapeHtml(p.cargo) + '</div>' : '') +
        (p.data ? '<div class="dyn-bday-date" style="background:' + escapeHtml(prim) + ';">🎂 ' + escapeHtml(p.data) + '</div>' : '') +
        '</div>';
    }

    var inner =
      '<div class="dyn-bday-wrap">' +
      '<div class="dyn-title" style="font-size:' + (parseInt(v.tamanho_titulo, 10) || 46) + 'px;">🎉 ' + escapeHtml(c.titulo || 'Aniversariantes') + '</div>' +
      (c.subtitulo ? '<div class="dyn-sub" style="color:' + escapeHtml(sec) + ';">' + escapeHtml(c.subtitulo) + '</div>' : '') +
      '<div class="dyn-bday-grid">' + (cardsHtml || '<div class="dyn-body">Nenhum aniversariante cadastrado.</div>') + '</div>' +
      '</div>';

    return { html: buildWrapper(dyn, inner), cleanup: null };
  };

  /* =========================
     MODELO 4: PRODUTOS E PROMOÇÕES
  ========================= */
  registry.promocao = function (dyn) {
    var v = dyn.visual || {};
    var c = dyn.conteudo || {};
    var prim = v.cor_primaria || '#f97316';
    var sec = v.cor_secundaria || '#fed7aa';

    var imgCol = c.imagem_url
      ? '<div class="dyn-promo-img-col"><img class="dyn-promo-img" src="' + escapeHtml(c.imagem_url) + '" alt="" /></div>'
      : '';

    var qrBlock = dyn.qr_svg
      ? '<div class="dyn-promo-qr"><div class="dyn-qr-box">' + dyn.qr_svg + '</div>' +
        (v.qr_label ? '<div class="dyn-qr-lbl">' + escapeHtml(v.qr_label) + '</div>' : '') + '</div>'
      : '';

    var inner =
      '<div class="dyn-promo-table">' +
      imgCol +
      '<div class="dyn-promo-info-col">' +
      (c.selo ? '<div class="dyn-pill" style="background:' + escapeHtml(prim) + ';">' + escapeHtml(c.selo) + '</div>' : '') +
      '<div class="dyn-title" style="font-size:' + (parseInt(v.tamanho_titulo, 10) || 48) + 'px;">' + escapeHtml(c.produto || 'Promoção') + '</div>' +
      (c.descricao ? '<div class="dyn-body" style="font-size:' + (parseInt(v.tamanho_texto, 10) || 26) + 'px;margin-top:12px;">' + escapeHtml(c.descricao) + '</div>' : '') +
      '<div class="dyn-promo-prices">' +
      (c.preco_original ? '<span class="dyn-price-old">De ' + escapeHtml(c.preco_original) + '</span>' : '') +
      (c.preco_promocional ? '<span class="dyn-price-new" style="color:' + escapeHtml(prim) + ';">' + escapeHtml(c.preco_promocional) + '</span>' : '') +
      '</div>' +
      (c.validade ? '<div class="dyn-promo-valid" style="color:' + escapeHtml(sec) + ';">' + escapeHtml(c.validade) + '</div>' : '') +
      qrBlock +
      '</div></div>';

    return { html: buildWrapper(dyn, inner), cleanup: null };
  };

  /* =========================
     MODELO 5: INFORMAÇÕES GERAIS (Relógio / Calendário / Contagem / Clima / Comemorativa)
  ========================= */
  registry.informacoes = function (dyn, ctx) {
    var v = dyn.visual || {};
    var c = dyn.conteudo || {};
    var prim = v.cor_primaria || '#06b6d4';
    var sec = v.cor_secundaria || '#a5f3fc';
    var subtipo = c.subtipo || 'relogio_calendario';
    var uid = 'dyn_info_' + (new Date().getTime());

    var bodyHtml = '';
    if (subtipo === 'contagem_regressiva' && c.data_alvo) {
      bodyHtml = '<div id="' + uid + '" class="dyn-countdown" style="color:' + escapeHtml(prim) + ';">--d --h --m --s</div>';
    } else if (subtipo === 'clima' && ctx && ctx.clima && ctx.clima.cidade) {
      var cl = ctx.clima;
      bodyHtml =
        '<div class="dyn-info-weather">' +
        '<div class="dyn-info-temp" style="color:' + escapeHtml(prim) + ';">' + escapeHtml(cl.temperatura) + '°C</div>' +
        '<div class="dyn-sub">' + escapeHtml(cl.cidade) + ' • ' + escapeHtml(cl.descricao || '') + '</div>' +
        '</div>';
    } else if (subtipo === 'comemorativa') {
      bodyHtml = '<div class="dyn-body" style="font-size:' + (parseInt(v.tamanho_texto, 10) || 34) + 'px;margin-top:20px;">' + escapeHtml(c.mensagem || '') + '</div>';
    } else {
      bodyHtml = '<div id="' + uid + '" class="dyn-big-clock" style="color:' + escapeHtml(prim) + ';">--:--</div>' +
        '<div id="' + uid + '_date" class="dyn-big-date" style="color:' + escapeHtml(sec) + ';"></div>';
    }

    var inner =
      '<div class="dyn-info-wrap">' +
      '<div class="dyn-title" style="font-size:' + (parseInt(v.tamanho_titulo, 10) || 44) + 'px;">' + escapeHtml(c.titulo || 'Bem-vindo!') + '</div>' +
      (c.subtitulo ? '<div class="dyn-sub" style="color:' + escapeHtml(sec) + ';">' + escapeHtml(c.subtitulo) + '</div>' : '') +
      bodyHtml +
      (subtipo !== 'comemorativa' && c.mensagem ? '<div class="dyn-mot-sub" style="margin-top:20px;">' + escapeHtml(c.mensagem) + '</div>' : '') +
      '</div>';

    var timer = null;
    function mount(container) {
      var el = doc.getElementById(uid);
      if (!el) return;
      function tick() {
        var now = new Date();
        if (subtipo === 'contagem_regressiva' && c.data_alvo) {
          var target = new Date(c.data_alvo).getTime();
          var diff = Math.max(0, target - now.getTime());
          var d = Math.floor(diff / 86400000);
          var h = Math.floor((diff % 86400000) / 3600000);
          var m = Math.floor((diff % 3600000) / 60000);
          var s = Math.floor((diff % 60000) / 1000);
          el.innerHTML = d + 'd ' + pad2(h) + 'h ' + pad2(m) + 'm ' + pad2(s) + 's';
        } else {
          var dias = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'];
          var meses = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
          el.innerHTML = pad2(now.getHours()) + ':' + pad2(now.getMinutes()) + ':' + pad2(now.getSeconds());
          var dEl = doc.getElementById(uid + '_date');
          if (dEl) dEl.innerHTML = dias[now.getDay()] + ', ' + now.getDate() + ' de ' + meses[now.getMonth()] + ' de ' + now.getFullYear();
        }
      }
      tick();
      timer = setInterval(tick, 1000);
    }

    return {
      html: buildWrapper(dyn, inner),
      onMount: mount,
      cleanup: function () { if (timer) { clearInterval(timer); timer = null; } }
    };
  };

  /* =========================
     MODELO 6: PÁGINA EXTERNA (com fallback seguro)
  ========================= */
  registry.pagina_externa = function (dyn) {
    var c = dyn.conteudo || {};
    var url = c.url_externa || '';
    if (!url || !/^https?:\/\//i.test(url)) {
      var fb = '<div class="dyn-title">' + escapeHtml(c.fallback_titulo || 'Página Externa') + '</div>' +
        '<div class="dyn-body" style="margin-top:16px;">' + escapeHtml(c.fallback_mensagem || 'URL não configurada.') + '</div>';
      return { html: buildWrapper(dyn, fb), cleanup: null };
    }
    var fid = 'dyn_ext_' + (new Date().getTime());
    var html =
      '<div class="dyn-ext-wrap">' +
      '<iframe id="' + fid + '" class="slide-html-frame" sandbox="allow-scripts allow-same-origin" src="' + escapeHtml(url) + '"></iframe>' +
      '</div>';
    return {
      html: html,
      cleanup: function () {
        var f = doc.getElementById(fid);
        if (f) { try { f.src = 'about:blank'; } catch (e) {} }
      }
    };
  };

  /* =========================
     API PÚBLICA DO RENDERIZADOR
  ========================= */
  win.SAmidiaDynamicRenderer = {
    registerType: function (tipo, fn) {
      registry[tipo] = fn;
    },
    renderInto: function (containerEl, dyn, ctx) {
      if (!containerEl || !dyn) return null;
      var tipo = dyn.tipo_modelo || dyn.tipo || 'motivacional';
      var renderer = registry[tipo] || registry.motivacional;
      var res = renderer(dyn, ctx || {});
      containerEl.innerHTML = res.html || '';
      if (typeof res.onMount === 'function') {
        try { res.onMount(containerEl); } catch (e) {}
      }
      return res.cleanup || null;
    }
  };
})(window, document);
