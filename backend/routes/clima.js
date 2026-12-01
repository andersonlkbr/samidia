const express = require('express');
const router = express.Router();
const fetch = require('node-fetch');
const db = require('../database');
const {
  getEstadoInfo,
  getDefaultTimezoneForUf,
  normalizeText,
} = require('../data/regioesBrasil');

const OPENWEATHER_URL = 'https://api.openweathermap.org/data/2.5';
const cacheClima = {};
const geoCache = {};
const CACHE_TTL = 15 * 60 * 1000; // 15 minutos

const WMO_CODES = {
  0: { desc: 'céu limpo', cond: 'Clear', icon: '01d' },
  1: { desc: 'predominantemente limpo', cond: 'Clear', icon: '02d' },
  2: { desc: 'parcialmente nublado', cond: 'PartlyCloudy', icon: '03d' },
  3: { desc: 'nublado', cond: 'Clouds', icon: '04d' },
  45: { desc: 'neblina', cond: 'Mist', icon: '50d' },
  48: { desc: 'neblina densa', cond: 'Mist', icon: '50d' },
  51: { desc: 'garoa leve', cond: 'Rain', icon: '09d' },
  53: { desc: 'garoa moderada', cond: 'Rain', icon: '09d' },
  55: { desc: 'garoa forte', cond: 'Rain', icon: '09d' },
  61: { desc: 'chuva leve', cond: 'Rain', icon: '10d' },
  63: { desc: 'chuva moderada', cond: 'Rain', icon: '10d' },
  65: { desc: 'chuva forte', cond: 'Rain', icon: '10d' },
  80: { desc: 'pancadas leves', cond: 'Rain', icon: '09d' },
  81: { desc: 'pancadas moderadas', cond: 'Rain', icon: '09d' },
  82: { desc: 'chuva intensa', cond: 'Rain', icon: '09d' },
  95: { desc: 'tempestade', cond: 'Thunderstorm', icon: '11d' },
  96: { desc: 'tempestade com granizo', cond: 'Thunderstorm', icon: '11d' },
  99: { desc: 'tempestade forte', cond: 'Thunderstorm', icon: '11d' },
};

function mapWmo(code) {
  return WMO_CODES[code] || { desc: 'parcialmente nublado', cond: 'PartlyCloudy', icon: '03d' };
}

function uvLabel(uv) {
  if (uv === null || uv === undefined) return '';
  if (uv < 3) return 'Baixo';
  if (uv < 6) return 'Moderado';
  if (uv < 8) return 'Alto';
  if (uv < 11) return 'Muito Alto';
  return 'Extremo';
}

function formatShortDate(isoDate) {
  if (!isoDate || !isoDate.includes('-')) return '';
  const parts = isoDate.split('-');
  return `${parts[2]}/${parts[1]}`;
}

function extractTimeHHMM(isoDateTime) {
  if (!isoDateTime) return null;
  const idx = isoDateTime.indexOf('T');
  return idx !== -1 ? isoDateTime.slice(idx + 1, idx + 6) : null;
}

function unixToHHMM(unixSec, offsetSec = -10800) {
  if (!unixSec) return null;
  const d = new Date((unixSec + offsetSec) * 1000);
  const h = String(d.getUTCHours()).padStart(2, '0');
  const m = String(d.getUTCMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

async function fetchJsonWithTimeout(url, timeoutMs = 6000) {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const res = await fetch(url, controller ? { signal: controller.signal } : undefined);
    const data = await res.json();
    return { ok: res.ok, status: res.status, data };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function fetchOpenWeather(cidade, estadoInfo, regiaoCustom, apiKey) {
  if (!apiKey) return null;
  const uf = estadoInfo ? estadoInfo.uf : '';
  const queries = uf ? [`${cidade},${uf},BR`, `${cidade},BR`] : [`${cidade},BR`];

  let atual = null;
  let matchedQuery = null;
  for (const rawQ of queries) {
    const q = encodeURIComponent(rawQ);
    const atualRes = await fetchJsonWithTimeout(
      `${OPENWEATHER_URL}/weather?q=${q}&appid=${apiKey}&units=metric&lang=pt_br`
    );
    if (atualRes.ok && Number(atualRes.data?.cod) === 200) {
      atual = atualRes.data;
      matchedQuery = q;
      break;
    }
  }
  if (!atual) return null;

  const tzOffset = Number(atual.timezone) || -10800;
  let previsao = [];
  let chanceChuvaHoje = 0;

  try {
    const prevRes = await fetchJsonWithTimeout(
      `${OPENWEATHER_URL}/forecast?q=${matchedQuery}&appid=${apiKey}&units=metric&lang=pt_br`
    );
    if (prevRes.ok && String(prevRes.data?.cod) === '200') {
      const dias = {};
      prevRes.data.list.forEach((item) => {
        const data = item.dt_txt.split(' ')[0];
        if (!dias[data]) dias[data] = [];
        dias[data].push(item);
      });
      const keys = Object.keys(dias);
      if (keys.length > 0 && dias[keys[0]]) {
        chanceChuvaHoje = Math.round(Math.max(...dias[keys[0]].map((d) => (d.pop || 0) * 100)));
      }
      previsao = keys.slice(1, 5).map((data) => {
        const temps = dias[data].map((d) => d.main.temp);
        const pops = dias[data].map((d) => (d.pop || 0) * 100);
        const climaInfo = dias[data][Math.floor(dias[data].length / 2)].weather[0];
        const diaSemana = new Date(`${data}T12:00:00Z`)
          .toLocaleDateString('pt-BR', { weekday: 'short', timeZone: 'UTC' })
          .replace('.', '')
          .toUpperCase();
        return {
          dia: diaSemana,
          data_curta: formatShortDate(data),
          min: Math.round(Math.min(...temps)),
          max: Math.round(Math.max(...temps)),
          chance_chuva: Math.round(Math.max(...pops)),
          descricao: climaInfo.description,
          condicao: climaInfo.main,
          icone: climaInfo.icon,
        };
      });
    }
  } catch (_) {}

  const nowSec = Math.floor(Date.now() / 1000);
  const isDay =
    atual.sys?.sunrise && atual.sys?.sunset
      ? nowSec >= atual.sys.sunrise && nowSec <= atual.sys.sunset
      : true;

  return {
    fonte: 'openweather',
    cidade: atual.name || cidade,
    cidade_configurada: cidade,
    estado: uf || null,
    estado_nome: estadoInfo?.nome || null,
    regiao: regiaoCustom || estadoInfo?.regiao || null,
    pais: atual.sys?.country || 'BR',
    temperatura: Math.round(atual.main.temp),
    sensacao: Math.round(atual.main.feels_like ?? atual.main.temp),
    min_hoje: Math.round(atual.main.temp_min ?? atual.main.temp),
    max_hoje: Math.round(atual.main.temp_max ?? atual.main.temp),
    umidade: atual.main.humidity ?? null,
    vento_kmh: atual.wind?.speed !== undefined ? Math.round(atual.wind.speed * 3.6) : null,
    chance_chuva: chanceChuvaHoje,
    uv_max: null,
    uv_nivel: null,
    nascer_sol: unixToHHMM(atual.sys?.sunrise, tzOffset),
    por_sol: unixToHHMM(atual.sys?.sunset, tzOffset),
    is_day: isDay ? 1 : 0,
    descricao: atual.weather[0].description,
    condicao: atual.weather[0].main,
    icone: atual.weather[0].icon,
    previsao,
    atualizado_em: Date.now(),
  };
}

async function resolveGeoCoords(cidade, estadoInfo) {
  const uf = estadoInfo ? estadoInfo.uf : '';
  const geoKey = `${normalizeText(cidade)}|${uf}`;
  if (geoCache[geoKey]) return geoCache[geoKey];

  const trySearch = async (searchName) => {
    const geoRes = await fetchJsonWithTimeout(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(searchName)}&count=20&language=pt&format=json`
    );
    if (!geoRes.ok || !Array.isArray(geoRes.data?.results) || !geoRes.data.results.length) {
      return null;
    }
    const brResults = geoRes.data.results.filter((r) => r.country_code === 'BR');
    const pool = brResults.length ? brResults : geoRes.data.results;

    if (estadoInfo) {
      const targetAdmin = normalizeText(estadoInfo.nome);
      const exactState = pool.find((r) => {
        const a1 = normalizeText(r.admin1 || '');
        return a1 === targetAdmin || a1.includes(targetAdmin) || targetAdmin.includes(a1);
      });
      if (exactState) return exactState;
    }
    return pool[0];
  };

  let match = await trySearch(cidade);
  if (!match && estadoInfo && estadoInfo.capital && normalizeText(cidade) !== normalizeText(estadoInfo.capital)) {
    match = await trySearch(estadoInfo.capital);
  }
  if (!match) return null;

  const coords = {
    lat: match.latitude,
    lon: match.longitude,
    nome: match.name || cidade,
    admin1: match.admin1 || estadoInfo?.nome || null,
    timezone: match.timezone || (estadoInfo ? estadoInfo.timezone : 'America/Fortaleza'),
  };
  geoCache[geoKey] = coords;
  return coords;
}

async function fetchOpenMeteo(cidade, estadoInfo, regiaoCustom, tzOverride) {
  const coords = await resolveGeoCoords(cidade, estadoInfo);
  if (!coords) return null;

  const tz = tzOverride || coords.timezone || getDefaultTimezoneForUf(estadoInfo?.uf);
  const wUrl =
    `https://api.open-meteo.com/v1/forecast?latitude=${coords.lat}&longitude=${coords.lon}` +
    `&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,weather_code,wind_speed_10m` +
    `&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,uv_index_max,precipitation_probability_max` +
    `&timezone=${encodeURIComponent(tz)}&forecast_days=5`;

  const wRes = await fetchJsonWithTimeout(wUrl);
  if (!wRes.ok || !wRes.data?.current) return null;

  const cur = wRes.data.current;
  const curInfo = mapWmo(cur.weather_code);
  const daily = wRes.data.daily || {};
  const times = daily.time || [];

  const previsao = [];
  for (let i = 1; i < Math.min(times.length, 5); i++) {
    const info = mapWmo(daily.weather_code?.[i]);
    const diaSemana = new Date(`${times[i]}T12:00:00Z`)
      .toLocaleDateString('pt-BR', { weekday: 'short', timeZone: 'UTC' })
      .replace('.', '')
      .toUpperCase();
    previsao.push({
      dia: diaSemana,
      data_curta: formatShortDate(times[i]),
      min: Math.round(daily.temperature_2m_min?.[i] ?? cur.temperature_2m),
      max: Math.round(daily.temperature_2m_max?.[i] ?? cur.temperature_2m),
      chance_chuva: daily.precipitation_probability_max?.[i] ?? 0,
      descricao: info.desc,
      condicao: info.cond,
      icone: info.icon,
    });
  }

  const uvHoje = daily.uv_index_max?.[0] !== undefined ? Math.round(daily.uv_index_max[0]) : null;

  return {
    fonte: 'open-meteo',
    cidade: coords.nome,
    cidade_configurada: cidade,
    estado: estadoInfo?.uf || null,
    estado_nome: estadoInfo?.nome || coords.admin1 || null,
    regiao: regiaoCustom || estadoInfo?.regiao || null,
    timezone: tz,
    pais: 'BR',
    temperatura: Math.round(cur.temperature_2m),
    sensacao: Math.round(cur.apparent_temperature ?? cur.temperature_2m),
    min_hoje: Math.round(daily.temperature_2m_min?.[0] ?? cur.temperature_2m),
    max_hoje: Math.round(daily.temperature_2m_max?.[0] ?? cur.temperature_2m),
    umidade: cur.relative_humidity_2m !== undefined ? Math.round(cur.relative_humidity_2m) : null,
    vento_kmh: cur.wind_speed_10m !== undefined ? Math.round(cur.wind_speed_10m) : null,
    chance_chuva: daily.precipitation_probability_max?.[0] ?? 0,
    uv_max: uvHoje,
    uv_nivel: uvHoje !== null ? uvLabel(uvHoje) : null,
    nascer_sol: extractTimeHHMM(daily.sunrise?.[0]),
    por_sol: extractTimeHHMM(daily.sunset?.[0]),
    is_day: cur.is_day === 0 ? 0 : 1,
    descricao: curInfo.desc,
    condicao: curInfo.cond,
    icone: curInfo.icon,
    previsao,
    atualizado_em: Date.now(),
  };
}

async function buscarClimaRegional({ cidade, estado, regiao, timezone, forceRefresh = false }) {
  const estadoInfo = getEstadoInfo(estado);
  const uf = estadoInfo ? estadoInfo.uf : String(estado || '').trim().toUpperCase().slice(0, 2);
  const cidadeFinal = String(cidade || estadoInfo?.capital || 'Porteiras').trim();
  const regiaoCustom = regiao ? String(regiao).trim() : null;
  const cacheKey = `${normalizeText(cidadeFinal)}|${uf}|${normalizeText(regiaoCustom || '')}`;
  const agora = Date.now();

  if (!forceRefresh && cacheClima[cacheKey] && agora - cacheClima[cacheKey].timestamp < CACHE_TTL) {
    return cacheClima[cacheKey].data;
  }

  const apiKey = process.env.OPENWEATHER_API_KEY || '';
  let resposta = null;

  if (apiKey) {
    try {
      resposta = await fetchOpenWeather(cidadeFinal, estadoInfo, regiaoCustom, apiKey);
    } catch (_) {}
  }

  if (!resposta) {
    try {
      resposta = await fetchOpenMeteo(cidadeFinal, estadoInfo, regiaoCustom, timezone || null);
    } catch (_) {}
  }

  if (resposta) {
    cacheClima[cacheKey] = { data: resposta, timestamp: agora };
    return resposta;
  }

  if (cacheClima[cacheKey]) {
    return { ...cacheClima[cacheKey].data, stale: true };
  }

  return null;
}

// Prévia de clima por cidade/estado (usado no teste rápido do painel)
router.get('/preview/local', async (req, res) => {
  try {
    const cidade = String(req.query.cidade || '').trim();
    const estado = String(req.query.estado || '').trim();
    const regiao = String(req.query.regiao || '').trim();
    const timezone = String(req.query.timezone || '').trim();
    const refresh = req.query.refresh === '1' || req.query.refresh === 'true';

    const data = await buscarClimaRegional({
      cidade: cidade || 'Porteiras',
      estado: estado || 'CE',
      regiao: regiao || null,
      timezone: timezone || null,
      forceRefresh: refresh,
    });
    if (!data) {
      return res.status(503).json({ erro: 'Não foi possível consultar o clima para esta região' });
    }
    res.json(data);
  } catch (err) {
    console.error('Erro clima preview:', err.message);
    res.status(503).json({ erro: 'Serviço de clima indisponível' });
  }
});

// GET /api/clima/:tvId — Clima específico pela região da TV
router.get('/:tvId', async (req, res) => {
  const { tvId } = req.params;
  const refresh = req.query.refresh === '1' || req.query.refresh === 'true';

  try {
    const tv = await db.getAsync(
      'SELECT cidade, estado, regiao, timezone FROM tvs WHERE id = ?',
      [tvId]
    );
    const cfgRow = await db.getAsync("SELECT valor_json FROM configuracoes_sistema WHERE chave = 'geral'");
    const cfg = cfgRow ? JSON.parse(cfgRow.valor_json) : {};

    const estadoRaw = (tv?.estado || cfg.clima_estado_padrao || 'CE').trim();
    const estadoInfo = getEstadoInfo(estadoRaw);
    const cidade = (tv?.cidade || estadoInfo?.capital || cfg.clima_cidade_padrao || 'Porteiras').trim();
    const regiao = tv?.regiao ? String(tv.regiao).trim() : null;

    const resposta = await buscarClimaRegional({
      cidade,
      estado: estadoRaw,
      regiao,
      timezone: tv?.timezone || null,
      forceRefresh: refresh,
    });

    if (resposta) {
      res.setHeader('Cache-Control', refresh ? 'no-cache' : 'public, max-age=300');
      return res.json(resposta);
    }

    return res.status(503).json({ erro: 'Serviço de clima temporariamente indisponível' });
  } catch (err) {
    console.error('Erro clima:', err.message);
    res.status(503).json({ erro: 'Serviço de clima indisponível' });
  }
});

module.exports = router;
module.exports.buscarClimaRegional = buscarClimaRegional;
