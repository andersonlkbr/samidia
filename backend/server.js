require('dotenv').config();

const express = require('express');
const cors = require('cors');
const path = require('path');

const db = require('./database');
const { autenticar, apenasRole } = require('./middleware/auth');
const { securityHeaders, gzipCompression, createRateLimiter } = require('./middleware/security');

const app = express();
app.set('trust proxy', 1);

/* ==========================
   MIDDLEWARES GLOBAIS
========================== */
app.use(securityHeaders);
app.use(cors());
app.use(gzipCompression);
app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: true, limit: '5mb' }));

// Rate limiter geral para APIs (proteção contra abuso sem travar dezenas/centenas de TVs)
const apiLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 600,
  message: 'Muitas requisições à API. Tente novamente em instantes.',
});
app.use('/api', apiLimiter);

/* ==========================
   ARQUIVOS ESTÁTICOS (com HTTP Range para vídeos e cache inteligente)
========================== */
app.use(
  '/uploads',
  express.static(path.join(__dirname, '../public/uploads'), {
    acceptRanges: true,
    etag: true,
    lastModified: true,
    maxAge: '7d',
  })
);

app.use(
  express.static(path.join(__dirname, '../public'), {
    acceptRanges: true,
    etag: true,
    lastModified: true,
  })
);

/* ==========================
   HEALTH CHECK & DIAGNÓSTICO DE REDE
========================== */
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'SAmidia Digital Signage',
    version: '3.0.0',
    uptime: Math.round(process.uptime()),
    timestamp: Date.now(),
  });
});

// Payload de teste de velocidade para a Central de Diagnóstico (64 KB)
const SPEEDTEST_BUFFER = Buffer.alloc(64 * 1024, 'S');
app.get('/api/diagnostico/speedtest', (req, res) => {
  res.setHeader('Content-Type', 'application/octet-stream');
  res.setHeader('Cache-Control', 'no-store');
  res.send(SPEEDTEST_BUFFER);
});

/* ==========================
   ROTAS DA API
========================== */
// Autenticação (login público; /eu e /senha autenticados dentro do router)
app.use('/api/auth', require('./routes/auth'));

// Pareamento inteligente (init/status públicos; claim autenticado dentro do router)
app.use('/api/pairing', require('./routes/pairing'));

// Player (dispositivo autenticado por token individual / modo legado dentro dos routers)
app.use('/api/playlist', require('./routes/playlist'));
app.use('/api/ping', require('./routes/ping'));
app.use('/api/noticias', require('./routes/noticias'));
app.use('/api/clima', require('./routes/clima'));

// Relatórios Proof-of-Play (POST autenticado pelo dispositivo; GET autenticado pelo painel)
app.use('/api/relatorio', require('./routes/relatorio'));

// Gestão de TVs, Grupos e Comandos Remotos (autenticação por rota dentro do router)
app.use('/api/tv', require('./routes/tv'));

// Gestão de Campanhas / Playlists
app.use('/api/campanha', autenticar, require('./routes/campanha'));

// Gestão de Empresas
app.use('/api/empresa', autenticar, apenasRole('super_admin', 'admin'), require('./routes/empresa'));

// Gestão de Mídias & Biblioteca
app.use('/api/midia', autenticar, require('./routes/midia'));

// Telas Dinâmicas & Banco de Frases
app.use('/api/telas-dinamicas', autenticar, require('./routes/telasDinamicas'));
app.use('/api/frases', autenticar, require('./routes/frases'));

// Gestão de Usuários
app.use('/api/usuario', autenticar, apenasRole('super_admin', 'admin'), require('./routes/usuario'));

// Dashboard
app.use('/api/dashboard', autenticar, require('./routes/dashboard'));

// Configurações gerais, Auditoria e Backup
app.use('/api/configuracoes', autenticar, require('./routes/configuracoes'));

/* ==========================
   PAINEL ADMIN REACT (SPA)
========================== */
app.use('/admin', express.static(path.join(__dirname, '../public/admin')));

// Evitar retornar HTML com MIME incorreto quando um asset JS/CSS não existe
app.get('/admin/assets/{*path}', (req, res) => {
  res.status(404).json({ erro: 'Asset não encontrado' });
});

app.get('/admin/{*path}', (req, res) => {
  res.sendFile(path.join(__dirname, '../public/admin/index.html'));
});

app.get('/', (req, res) => {
  res.redirect('/admin');
});

// Fallback 404 para APIs
app.use((req, res) => {
  res.status(404).json({ erro: 'Rota não encontrada' });
});

// Handler global de erros
app.use((err, req, res, next) => {
  console.error('Erro não tratado:', err);
  res.status(err.status || 500).json({ erro: 'Erro interno no servidor' });
});

/* ==========================
   START DO SERVIDOR
========================== */
const PORT = process.env.PORT || 3000;

if (require.main === module) {
  db.ready
    .then(() => {
      app.listen(PORT, '0.0.0.0', () => {
        console.log(`🚀 SAmídia v3.0.0 rodando na porta ${PORT}`);
      });
    })
    .catch((err) => {
      console.error('❌ Falha ao inicializar banco:', err);
      process.exit(1);
    });
}

module.exports = app;
