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
  2: { desc: 'parcialmente nublado', cond: 'Clouds', icon: '03d' },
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
  return WMO_CODES[code] || { desc: 'parcialmente nublado', cond: 'Clouds', icon: '03d' };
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
  let previsao = [];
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
      previsao = Object.keys(dias)
        .slice(1, 4)
        .map((data) => {
          const temps = dias[data].map((d) => d.main.temp);
          const climaInfo = dias[data][Math.floor(dias[data].length / 2)].weather[0];
          const diaSemana = new Date(`${data}T12:00:00Z`)
            .toLocaleDateString('pt-BR', { weekday: 'short', timeZone: 'UTC' })
            .replace('.', '')
            .toUpperCase();
          return {
            dia: diaSemana,
            min: Math.round(Math.min(...temps)),
            max: Math.round(Math.max(...temps)),
            descricao: climaInfo.description,
            condicao: climaInfo.main,
            icone: climaInfo.icon,
          };
        });
    }
  } catch (_) {}

  return {
    fonte: 'openweather',
    cidade: atual.name,
    estado,
    pais: atual.sys?.country || 'BR',
    temperatura: Math.round(atual.main.temp),
    descricao: atual.weather[0].description,
    condicao: atual.weather[0].main,
    icone: atual.weather[0].icon,
    previsao,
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

  const wRes = await fetchJsonWithTimeout(
    `https://api.open-meteo.com/v1/forecast?latitude=${coords.lat}&longitude=${coords.lon}&current=temperature_2m,weather_code&daily=weather_code,temperature_2m_max,temperature_2m_min&timezone=America%2FSao_Paulo&forecast_days=4`
  );
  if (!wRes.ok || !wRes.data?.current) return null;

  const cur = wRes.data.current;
  const curInfo = mapWmo(cur.weather_code);
  const daily = wRes.data.daily || {};
  const times = daily.time || [];

  const previsao = [];
  for (let i = 1; i < Math.min(times.length, 4); i++) {
    const info = mapWmo(daily.weather_code?.[i]);
    const diaSemana = new Date(`${times[i]}T12:00:00Z`)
      .toLocaleDateString('pt-BR', { weekday: 'short', timeZone: 'UTC' })
      .replace('.', '')
      .toUpperCase();
    previsao.push({
      dia: diaSemana,
      min: Math.round(daily.temperature_2m_min?.[i] ?? cur.temperature_2m),
      max: Math.round(daily.temperature_2m_max?.[i] ?? cur.temperature_2m),
      descricao: info.desc,
      condicao: info.cond,
      icone: info.icon,
    });
  }

  return {
    fonte: 'open-meteo',
    cidade: coords.nome,
    estado,
    pais: 'BR',
    temperatura: Math.round(cur.temperature_2m),
    descricao: curInfo.desc,
    condicao: curInfo.cond,
    icone: curInfo.icon,
    previsao,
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

    // 1. Tenta OpenWeather se houver chave
    if (apiKey) {
      try {
        resposta = await fetchOpenWeather(cidade, estado, apiKey);
      } catch (_) {}
    }

    // 2. Fallback automático gratuito e sem chave (Open-Meteo)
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

    // 3. Se ambos falharem, devolve último cache válido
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
