const express = require('express');
const router = express.Router();
const fetch = require('node-fetch');
const db = require('../database');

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

async function fetchOpenWeather(cidade, estado, apiKey) {
  if (!apiKey) return null;
  const q = encodeURIComponent(`${cidade},BR`);
  const atualRes = await fetchJsonWithTimeout(
    `${OPENWEATHER_URL}/weather?q=${q}&appid=${apiKey}&units=metric&lang=pt_br`
  );
  if (!atualRes.ok || Number(atualRes.data?.cod) !== 200) return null;

  const atual = atualRes.data;
  const tzOffset = Number(atual.timezone) || -10800;
  let previsao = [];
  let chanceChuvaHoje = 0;

  try {
    const prevRes = await fetchJsonWithTimeout(
      `${OPENWEATHER_URL}/forecast?q=${q}&appid=${apiKey}&units=metric&lang=pt_br`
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
  const isDay = atual.sys?.sunrise && atual.sys?.sunset
    ? nowSec >= atual.sys.sunrise && nowSec <= atual.sys.sunset
    : true;

  return {
    fonte: 'openweather',
    cidade: atual.name,
    estado,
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

async function fetchOpenMeteo(cidade, estado) {
  const geoKey = `${cidade.toLowerCase()}-${estado.toLowerCase()}`;
  let coords = geoCache[geoKey];

  if (!coords) {
    const geoRes = await fetchJsonWithTimeout(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(cidade)}&count=5&language=pt&format=json`
    );
    if (!geoRes.ok || !geoRes.data?.results?.length) return null;
    const match =
      geoRes.data.results.find((r) => r.country_code === 'BR') || geoRes.data.results[0];
    coords = {
      lat: match.latitude,
      lon: match.longitude,
      nome: match.name || cidade,
    };
    geoCache[geoKey] = coords;
  }

  const wUrl =
    `https://api.open-meteo.com/v1/forecast?latitude=${coords.lat}&longitude=${coords.lon}` +
    `&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,weather_code,wind_speed_10m` +
    `&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,uv_index_max,precipitation_probability_max` +
    `&timezone=America%2FSao_Paulo&forecast_days=5`;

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
    estado,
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

router.get('/:tvId', async (req, res) => {
  const { tvId } = req.params;

  try {
    const tv = await db.getAsync('SELECT cidade, estado FROM tvs WHERE id = ?', [tvId]);
    const cfgRow = await db.getAsync("SELECT valor_json FROM configuracoes_sistema WHERE chave = 'geral'");
    const cfg = cfgRow ? JSON.parse(cfgRow.valor_json) : {};

    const cidade = (tv?.cidade || cfg.clima_cidade_padrao || 'Porteiras').trim();
    const estado = (tv?.estado || cfg.clima_estado_padrao || 'CE').trim();
    const cacheKey = `${cidade.toLowerCase()}-${estado.toLowerCase()}`;
    const agora = Date.now();

    if (cacheClima[cacheKey] && agora - cacheClima[cacheKey].timestamp < CACHE_TTL) {
      res.setHeader('Cache-Control', 'public, max-age=300');
      return res.json(cacheClima[cacheKey].data);
    }

    const apiKey = process.env.OPENWEATHER_API_KEY || '';
    let resposta = null;

    if (apiKey) {
      try {
        resposta = await fetchOpenWeather(cidade, estado, apiKey);
      } catch (_) {}
    }

    if (!resposta) {
      try {
        resposta = await fetchOpenMeteo(cidade, estado);
      } catch (_) {}
    }

    if (resposta) {
      cacheClima[cacheKey] = { data: resposta, timestamp: agora };
      res.setHeader('Cache-Control', 'public, max-age=300');
      return res.json(resposta);
    }

    if (cacheClima[cacheKey]) {
      return res.json({ ...cacheClima[cacheKey].data, stale: true });
    }

    return res.status(503).json({ erro: 'Serviço de clima temporariamente indisponível' });
  } catch (err) {
    console.error('Erro clima:', err.message);
    res.status(503).json({ erro: 'Serviço de clima indisponível' });
  }
});

module.exports = router;
