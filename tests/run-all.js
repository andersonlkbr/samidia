/**
 * SAmídia v3.0 — Suíte de Testes Automatizados (Backend, Segurança, E2E, ES5 Legacy)
 * Execução: node --test tests/run-all.js
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const http = require('node:http');

// Configurar ambiente isolado ANTES de carregar o backend
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'samidia-test-'));
process.env.NODE_ENV = 'test';
process.env.DB_PATH = path.join(tmpDir, 'test.sqlite');
process.env.JWT_SECRET = 'test-jwt-secret-key-for-automated-suite-32bytes';
process.env.DISABLE_RATE_LIMIT = '1';

const bcrypt = require('bcrypt');
const { v4: uuidv4 } = require('uuid');
const db = require('../backend/database');
const app = require('../backend/server');

let server;
let baseUrl;
let adminToken;
let adminBToken;
let empresaAId;
let empresaBId;
let tvAId;
let tvAToken;
let campanhaAId;

async function req(method, urlPath, { token, deviceToken, headers = {}, body, rawBody } = {}) {
  const h = { ...headers };
  if (token) h.Authorization = `Bearer ${token}`;
  if (deviceToken) h['X-Device-Token'] = deviceToken;
  let payload;
  if (rawBody !== undefined) {
    payload = rawBody;
  } else if (body !== undefined) {
    h['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const res = await fetch(`${baseUrl}${urlPath}`, { method, headers: h, body: payload });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch {}
  return { status: res.status, headers: res.headers, text, json };
}

function buildMultipart(fieldName, filename, mimeType, buffer, extraFields = {}) {
  const boundary = '----SAmidiaTestBoundary' + Date.now();
  const chunks = [];
  for (const [k, v] of Object.entries(extraFields)) {
    chunks.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`));
  }
  chunks.push(
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="${fieldName}"; filename="${filename}"\r\nContent-Type: ${mimeType}\r\n\r\n`
    )
  );
  chunks.push(buffer);
  chunks.push(Buffer.from(`\r\n--${boundary}--\r\n`));
  return {
    boundary,
    body: Buffer.concat(chunks),
    contentType: `multipart/form-data; boundary=${boundary}`,
  };
}

test.before(async () => {
  await db.ready;

  // Seed duas empresas e dois usuários (SuperAdmin na Empresa A, Admin na Empresa B)
  empresaAId = uuidv4();
  empresaBId = uuidv4();
  await db.runAsync('INSERT INTO empresas (id, nome, criado_em) VALUES (?, ?, ?)', [empresaAId, 'Empresa Alpha', Date.now()]);
  await db.runAsync('INSERT INTO empresas (id, nome, criado_em) VALUES (?, ?, ?)', [empresaBId, 'Empresa Beta', Date.now()]);

  const hash = await bcrypt.hash('senha123', 6);
  await db.runAsync(
    `INSERT INTO usuarios (id, empresa_id, nome, email, senha_hash, role, ativo, criado_em) VALUES (?, ?, ?, ?, ?, 'super_admin', 1, ?)`,
    [uuidv4(), empresaAId, 'Super Alpha', 'alpha@samidia.test', hash, Date.now()]
  );
  await db.runAsync(
    `INSERT INTO usuarios (id, empresa_id, nome, email, senha_hash, role, ativo, criado_em) VALUES (?, ?, ?, ?, ?, 'admin', 1, ?)`,
    [uuidv4(), empresaBId, 'Admin Beta', 'beta@samidia.test', hash, Date.now()]
  );

  await new Promise((resolve) => {
    server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

test.after(async () => {
  if (server) await new Promise((r) => server.close(r));
  await new Promise((r) => db.close(r));
  try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
});

/* =========================================================
   1. COMPATIBILIDADE ES5 LEGADO & META DE TAMANHO DO PLAYER
========================================================= */
test('Player Legacy JS é 100% ES5 estrito (sem const/let/arrow/async/fetch/Promise)', () => {
  const code = fs.readFileSync(path.join(__dirname, '../public/player-legacy.js'), 'utf8');
  const stripped = code
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/.*/g, '')
    .replace(/'(?:\\.|[^'\\])*'/g, "''")
    .replace(/"(?:\\.|[^"\\])*"/g, '""');

  const forbidden = [
    { name: 'const', re: /\bconst\s+/ },
    { name: 'let', re: /\blet\s+/ },
    { name: 'arrow function', re: /=>/ },
    { name: 'async/await', re: /\b(async|await)\b/ },
    { name: 'class', re: /\bclass\s+/ },
    { name: 'template literal', re: /`/ },
    { name: 'optional chaining', re: /\?\./ },
    { name: 'nullish coalescing', re: /\?\?/ },
    { name: 'fetch()', re: /\bfetch\s*\(/ },
    { name: 'new Promise', re: /\bnew\s+Promise\b/ },
  ];

  for (const rule of forbidden) {
    assert.equal(rule.re.test(stripped), false, `Sintaxe ES6+ proibida encontrada em player-legacy.js: ${rule.name}`);
  }
});

test('Bundle inicial do Player Web Legado é inferior a 150 KB compactados (gzip)', () => {
  const files = ['public/player.html', 'public/player.css', 'public/player-legacy.js'];
  let totalGzip = 0;
  for (const f of files) {
    const buf = fs.readFileSync(path.join(__dirname, '..', f));
    totalGzip += zlib.gzipSync(buf).length;
  }
  assert.ok(totalGzip < 150 * 1024, `Bundle legado excedeu 150KB gzip: ${totalGzip} bytes`);
});

/* =========================================================
   2. HEALTH, HEADERS DE SEGURANÇA & AUTENTICAÇÃO
========================================================= */
test('Health check, speedtest e headers de segurança', async () => {
  const r = await req('GET', '/api/health');
  assert.equal(r.status, 200);
  assert.equal(r.json.status, 'ok');
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(r.headers.get('x-frame-options'), 'SAMEORIGIN');
  assert.equal(r.headers.get('x-powered-by'), null);

  const sp = await req('GET', '/api/diagnostico/speedtest');
  assert.equal(sp.status, 200);
  assert.equal(sp.text.length, 65536);
});

test('Rotas administrativas rejeitam acesso sem autenticação (401)', async () => {
  for (const ep of ['/api/tv', '/api/campanha', '/api/midia', '/api/dashboard', '/api/relatorio', '/api/configuracoes']) {
    const r = await req('GET', ep);
    assert.equal(r.status, 401, `Endpoint ${ep} deveria exigir autenticação`);
  }
});

test('Login, /api/auth/eu e alteração de senha funcionam corretamente', async () => {
  const fail = await req('POST', '/api/auth/login', { body: { email: 'alpha@samidia.test', senha: 'errada' } });
  assert.equal(fail.status, 401);

  const okA = await req('POST', '/api/auth/login', { body: { email: 'alpha@samidia.test', senha: 'senha123' } });
  assert.equal(okA.status, 200);
  assert.ok(okA.json.token);
  adminToken = okA.json.token;

  const okB = await req('POST', '/api/auth/login', { body: { email: 'beta@samidia.test', senha: 'senha123' } });
  assert.equal(okB.status, 200);
  adminBToken = okB.json.token;

  const eu = await req('GET', '/api/auth/eu', { token: adminToken });
  assert.equal(eu.status, 200);
  assert.equal(eu.json.email, 'alpha@samidia.test');

  const pwd = await req('PUT', '/api/auth/senha', {
    token: adminBToken,
    body: { senha_atual: 'senha123', nova_senha: 'novaSenha456' },
  });
  assert.equal(pwd.status, 200);
  const relogin = await req('POST', '/api/auth/login', { body: { email: 'beta@samidia.test', senha: 'novaSenha456' } });
  assert.equal(relogin.status, 200);
  adminBToken = relogin.json.token;
});

/* =========================================================
   3. PAREAMENTO INTELIGENTE, TOKEN INDIVIDUAL & ISOLAMENTO IDOR
========================================================= */
test('Pareamento inteligente (6 dígitos uso único) + token individual + isolamento multi-tenant', async () => {
  // 1. Player inicia pareamento
  const init = await req('POST', '/api/pairing/init', {
    body: { versao_android: 'Android 9', versao_player: '3.0.0-modern', resolucao: '1920x1080' },
  });
  assert.equal(init.status, 201);
  assert.match(init.json.code, /^\d{6}$/);

  // 2. Status pendente
  const st1 = await req('GET', `/api/pairing/status/${init.json.code}`);
  assert.equal(st1.status, 200);
  assert.equal(st1.json.status, 'pendente');

  // 3. Admin vincula o código criando TV na Empresa Alpha
  const claim = await req('POST', '/api/pairing/claim', {
    token: adminToken,
    body: { code: init.json.code, nome: 'TV Recepção Alpha', cidade: 'Fortaleza', estado: 'CE', empresa_id: empresaAId },
  });
  assert.equal(claim.status, 200);
  assert.ok(claim.json.tv.id);

  // 4. Player consulta e recebe tv_id + device_token
  const st2 = await req('GET', `/api/pairing/status/${init.json.code}`);
  assert.equal(st2.status, 200);
  assert.equal(st2.json.status, 'pareado');
  assert.ok(st2.json.device_token.startsWith('sdt_'));
  tvAId = st2.json.tv_id;
  tvAToken = st2.json.device_token;

  // 5. Código é de uso único (segunda tentativa retorna 410)
  const st3 = await req('GET', `/api/pairing/status/${init.json.code}`);
  assert.equal(st3.status, 410);

  // 6. IDOR: Admin da Empresa Beta NÃO pode acessar nem editar TV da Empresa Alpha
  const idorGet = await req('GET', `/api/tv/${tvAId}`, { token: adminBToken });
  assert.equal(idorGet.status, 403);
  const idorDel = await req('DELETE', `/api/tv/${tvAId}`, { token: adminBToken });
  assert.equal(idorDel.status, 403);
});

/* =========================================================
   4. UPLOAD SEGURO (MAGIC BYTES), CAMPANHAS, AGENDAMENTO, ETAG & EMERGÊNCIA
========================================================= */
test('Upload valida assinatura binária (rejeita XSS/PHP, aceita PNG e MP4 válidos)', async () => {
  const c = await req('POST', '/api/campanha', {
    token: adminToken,
    body: { nome: 'Campanha Principal', empresa_id: empresaAId, anunciante: 'Cliente Teste', prioridade: 10 },
  });
  assert.equal(c.status, 201);
  campanhaAId = c.json.id;

  // Upload malicioso disfarçado de .jpg
  const fakeJpg = buildMultipart('arquivo', 'evil.jpg', 'image/jpeg', Buffer.from('<script>alert(1)</script>notajpg'));
  const rBad = await req('POST', `/api/midia/campanha/${campanhaAId}`, {
    token: adminToken,
    headers: { 'Content-Type': fakeJpg.contentType },
    rawBody: fakeJpg.body,
  });
  assert.equal(rBad.status, 400);

  // Upload extensão .php bloqueada
  const fakePhp = buildMultipart('arquivo', 'shell.php', 'image/png', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]));
  const rPhp = await req('POST', `/api/midia/campanha/${campanhaAId}`, {
    token: adminToken,
    headers: { 'Content-Type': fakePhp.contentType },
    rawBody: fakePhp.body,
  });
  assert.equal(rPhp.status, 400);

  // Upload PNG válido (magic bytes 89 50 4E 47)
  const validPng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  const mpPng = buildMultipart('arquivo', 'banner.png', 'image/png', validPng, { duracao: '12' });
  const rOkPng = await req('POST', `/api/midia/campanha/${campanhaAId}`, {
    token: adminToken,
    headers: { 'Content-Type': mpPng.contentType },
    rawBody: mpPng.body,
  });
  assert.equal(rOkPng.status, 201);
  assert.equal(rOkPng.json.tipo, 'imagem');
  assert.ok(rOkPng.json.sha256);

  // Upload MP4 válido (ftyp box)
  const validMp4 = Buffer.from([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d, 0, 0, 0, 0]);
  const mpMp4 = buildMultipart('arquivo', 'promo.mp4', 'video/mp4', validMp4, { duracao: '15' });
  const rOkMp4 = await req('POST', `/api/midia/campanha/${campanhaAId}`, {
    token: adminToken,
    headers: { 'Content-Type': mpMp4.contentType },
    rawBody: mpMp4.body,
  });
  assert.equal(rOkMp4.status, 201);
  assert.equal(rOkMp4.json.tipo, 'video');

  // Slide HTML sanitiza <script>
  const rHtml = await req('POST', `/api/midia/campanha/${campanhaAId}/conteudo`, {
    token: adminToken,
    body: { tipo: 'html', nome: 'Aviso', conteudo_texto: '<h1>Olá</h1><script>alert(1)</script>', duracao: 8 },
  });
  assert.equal(rHtml.status, 201);

  // Vincular campanha à TV
  const link = await req('POST', `/api/campanha/${campanhaAId}/tvs`, {
    token: adminToken,
    body: { tv_ids: [tvAId] },
  });
  assert.equal(link.status, 200);
});

test('Playlist aplica ETag/304, agendamento expirado, prioridade emergencial e duplicação', async () => {
  // Sem token de dispositivo -> 401
  const noTok = await req('GET', `/api/playlist/${tvAId}`);
  assert.equal(noTok.status, 401);

  // Com token válido -> 200 + ETag
  const p1 = await req('GET', `/api/playlist/${tvAId}`, { deviceToken: tvAToken });
  assert.equal(p1.status, 200);
  assert.equal(p1.json.playlist.length, 3);
  const htmlSlide = p1.json.playlist.find((x) => x.tipo === 'html');
  assert.ok(htmlSlide && !htmlSlide.conteudo_texto.includes('<script>'));
  const etag = p1.headers.get('etag');
  assert.ok(etag);

  // Requisição condicional com If-None-Match -> 304 Not Modified
  const p304 = await req('GET', `/api/playlist/${tvAId}`, {
    deviceToken: tvAToken,
    headers: { 'If-None-Match': etag },
  });
  assert.equal(p304.status, 304);

  // Campanha expirada NÃO aparece
  const cExp = await req('POST', '/api/campanha', {
    token: adminToken,
    body: { nome: 'Expirada', empresa_id: empresaAId, data_inicio: '2020-01-01', data_fim: '2020-01-02' },
  });
  await req('POST', `/api/midia/campanha/${cExp.json.id}/conteudo`, {
    token: adminToken,
    body: { tipo: 'texto', nome: 'Não deve aparecer', conteudo_texto: 'Expirado' },
  });
  await req('POST', `/api/campanha/${cExp.json.id}/tvs`, { token: adminToken, body: { tv_ids: [tvAId] } });

  const pAfterExp = await req('GET', `/api/playlist/${tvAId}`, { deviceToken: tvAToken });
  assert.equal(pAfterExp.json.playlist.some((i) => i.nome === 'Não deve aparecer'), false);

  // Campanha emergencial interrompe todas as demais
  const cEmerg = await req('POST', '/api/campanha', {
    token: adminToken,
    body: { nome: 'Alerta Emergencial', empresa_id: empresaAId, emergencial: true },
  });
  await req('POST', `/api/midia/campanha/${cEmerg.json.id}/conteudo`, {
    token: adminToken,
    body: { tipo: 'texto', nome: 'ALERTA', conteudo_texto: 'Evacuação imediata' },
  });
  await req('POST', `/api/campanha/${cEmerg.json.id}/tvs`, { token: adminToken, body: { tv_ids: [tvAId] } });

  const pEmerg = await req('GET', `/api/playlist/${tvAId}`, { deviceToken: tvAToken });
  assert.equal(pEmerg.json.modo, 'emergencial');
  assert.equal(pEmerg.json.playlist.length, 1);
  assert.equal(pEmerg.json.playlist[0].nome, 'ALERTA');

  // Duplicar campanha
  const dup = await req('POST', `/api/campanha/${campanhaAId}/duplicar`, { token: adminToken });
  assert.equal(dup.status, 201);
  const dupMidias = await req('GET', `/api/midia/campanha/${dup.json.id}`, { token: adminToken });
  assert.equal(dupMidias.json.length, 3);
});

/* =========================================================
   5. TELEMETRIA, COMANDOS REMOTOS, PROOF-OF-PLAY OFFLINE & REVOGAÇÃO
========================================================= */
test('Comandos remotos via polling HTTP, Proof-of-Play com deduplicação, CSV e revogação de token', async () => {
  // Enfileirar comando remoto
  const cmd = await req('POST', `/api/tv/${tvAId}/comando`, {
    token: adminToken,
    body: { tipo: 'atualizar_playlist' },
  });
  assert.equal(cmd.status, 201);

  // Heartbeat entrega o comando e atualiza telemetria
  const ping = await req('POST', `/api/ping/${tvAId}`, {
    deviceToken: tvAToken,
    body: { status_player: 'reproduzindo', versao_player: '3.0.0-modern', progresso_sync: 100, midia_atual: 'banner.png' },
  });
  assert.equal(ping.status, 200);
  assert.equal(ping.json.comandos.length, 1);
  assert.equal(ping.json.comandos[0].id, cmd.json.id);

  // Dispositivo confirma execução
  const ack = await req('POST', `/api/tv/${tvAId}/comando/${cmd.json.id}/ack`, {
    deviceToken: tvAToken,
    body: { status: 'executado', resultado: { ok: true } },
  });
  assert.equal(ack.status, 200);

  // Proof of Play lote offline com deduplicação por evento_id
  const batch = {
    tv_id: tvAId,
    eventos: [
      { evento_id: 'ev_unique_1', campanha_id: campanhaAId, tipo: 'imagem', duracao: 12, concluida: true },
      { evento_id: 'ev_unique_2', campanha_id: campanhaAId, tipo: 'video', duracao: 3, concluida: false, erro: 'Falha codec' },
    ],
  };
  const pop1 = await req('POST', '/api/relatorio', { deviceToken: tvAToken, body: batch });
  assert.equal(pop1.status, 200);
  assert.equal(pop1.json.inseridos, 2);

  // Reenvio duplicado (offline retry) não duplica registros
  const pop2 = await req('POST', '/api/relatorio', { deviceToken: tvAToken, body: batch });
  assert.equal(pop2.status, 200);
  assert.equal(pop2.json.inseridos, 0);
  assert.equal(pop2.json.duplicados, 2);

  // Relatório + CSV
  const rel = await req('GET', `/api/relatorio?tv_id=${tvAId}`, { token: adminToken });
  assert.equal(rel.status, 200);
  assert.equal(rel.json.resumo.concluidas, 1);
  assert.equal(rel.json.resumo.interrompidas, 1);

  const csv = await req('GET', `/api/relatorio/export/csv?tv_id=${tvAId}`, { token: adminToken });
  assert.equal(csv.status, 200);
  assert.ok(csv.text.includes('Concluida'));
  assert.ok(csv.text.includes('Interrompida'));

  // Dashboard com dados reais
  const dash = await req('GET', '/api/dashboard', { token: adminToken });
  assert.equal(dash.status, 200);
  assert.ok(dash.json.totalTVs >= 1);
  assert.ok(dash.json.online >= 1);
  assert.ok(dash.json.exibicoes >= 2);
  assert.ok(Array.isArray(dash.json.historicoReproducao));
  assert.ok(Array.isArray(dash.json.ultimasAtividades));

  // Revogar token desconecta imediatamente o dispositivo
  const rev = await req('POST', `/api/tv/${tvAId}/revogar-token`, { token: adminToken });
  assert.equal(rev.status, 200);

  const blocked = await req('GET', `/api/playlist/${tvAId}`, { deviceToken: tvAToken });
  assert.equal(blocked.status, 401);
  assert.equal(blocked.json.revogado, true);
});
