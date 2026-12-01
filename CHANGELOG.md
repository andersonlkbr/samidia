# Changelog — SAmídia

## [3.2.1] — 2026-12-01

### Clima e Notícias pela Região de cada TV
- **Mapeamento nacional (`backend/data/regioesBrasil.js`):** todas as 27 UFs brasileiras com nome oficial, capital, macrorregião, fuso horário automático e feed oficial G1 verificado.
- **Migration `005_tv_regiao_noticias`:** novas colunas `regiao`, `noticias_escopo` (`auto`, `estado`, `cidade`, `nacional`, `personalizado`) e `noticias_feeds` em `tvs`.
- **Clima regional sem ambiguidade (`backend/routes/clima.js`):** desambiguação de cidades homônimas por estado (`admin1` no Open-Meteo e `cidade,UF,BR` no OpenWeather), fuso horário regional automático, fallback seguro para capital e rota de prévia `/api/clima/preview/local`.
- **Notícias regionais por TV (`backend/routes/noticias.js`):** cache independente por região (fim do cache global único), correção de parsing gzip do RSS G1 via `node-fetch`, destaque automático de matérias da cidade/região da TV, suporte a modo `cidade` (Google News local + G1 estadual) e feeds RSS personalizados por TV com proteção anti-SSRF.
- **Sincronização imediata & Painel Admin:** alterar cidade/UF/região da TV invalida automaticamente o `ETag` da playlist e força atualização imediata de clima e notícias nos players Web (Moderno + ES5 Legado) e Android; novo seletor de 27 UFs e botão **"Testar Clima & Notícias"** em `TVs`.

## [3.2.0] — 2026-12-01

### Novo Módulo: Telas Dinâmicas Personalizáveis + Banco de Frases
- **Migration `004_telas_dinamicas`:** tabelas `telas_dinamicas`, `tela_dinamica_tvs`, `frases_categorias`, `frases` e coluna `midias.tela_dinamica_id` (100% compatível com dados existentes).
- **Seed inicial:** modelo compartilhável *Tela Motivacional — Studio Sandra Nascimento* (preto, rosa pink, branco) + **105 frases motivacionais** femininas de academia + modelos prontos de Comunicado, Aniversariantes, Promoção com QR Code e Informações Gerais.
- **Editor Visual (`/admin/telas-dinamicas`):** upload seguro de logomarca/fundo/foto, cores/gradientes, tipografia, margens de segurança, decorações, orientação 16:9 e 9:16, prévia em tempo real + tela cheia, agendamento, vinculação a TVs/playlists e Banco de Frases com importação em massa.
- **Player Web (Moderno + ES5 Legado) & Android:** novo renderizador extensível `public/dynamic-renderer.js` (100% ES5), suporte nativo ao tipo `dynamic_screen` intercalado nas playlists, saudação automática por horário (`America/Fortaleza`), 6 modos de rotação de frases offline, QR SVG offline (`qrcode`) e atualização remota automática por `ETag`/versionamento.

## [3.1.0] — 2026-12-01

### Clima Broadcast
- Novo layout de clima estilo TV broadcast com ícones SVG vetoriais, tema dinâmico (sol, nublado, chuva, noite), sensação térmica, mínima/máxima, umidade, vento, probabilidade de chuva, índice UV, nascer/pôr do sol e previsão de 4 dias.

## [3.0.0] — 2026-12-01

### Segurança & Auditoria (Bugs Críticos Corrigidos)
- **Corrigido acesso sem autenticação em `/api/tv`:** todas as rotas de CRUD, configuração e comandos remotos de TVs agora exigem JWT e isolamento por empresa (mantendo apenas `POST /api/tv/parear` público com rate limit).
- **Corrigido bug de ordem de rotas em `/api/auth/eu` e `/api/auth/senha`:** middleware `autenticar` aplicado diretamente no router; alteração de senha agora aceita tanto `senha_atual/nova_senha` quanto `senhaAtual/novaSenha`.
- **Corrigido 401 no Proof of Play (`POST /api/relatorio`):** autenticado agora via token individual de dispositivo (`autenticarDispositivo`) com deduplicação offline (`evento_id`).
- **Isolamento Multi-Tenant (Anti-IDOR):** aplicado em TVs, Campanhas, Mídias, Empresas, Usuários, Relatórios e Dashboard.
- **Validação binária de uploads (Magic Bytes):** rejeita arquivos com assinatura inválida ou extensões executáveis/HTML/SVG disfarçadas.
- **Hardening geral:** headers de segurança, rate limiting em memória, sanitização XSS de slides HTML e feeds RSS, tokens individuais revogáveis por dispositivo (`sdt_...`) e tabela `audit_logs`.

### Correções de Interface & Integração
- **Dashboard:** corrigido mismatch de chaves (`totalTVs`/`totalTvs`, `online`/`tvsOnline`, etc.) e adicionados indicadores reais (erros, sincronizando, espaço em disco, gráfico 7 dias, atividades e exibições recentes).
- **Relatórios:** corrigido formato de resposta e implementados filtros por cliente, anunciante, campanha, tela, período e status + exportação CSV e impressão/PDF.
- **Empresas & Usuários:** corrigidos campos `total_tvs`, `empresa_nome`, status booleano `ativo` e atualização de senha ao editar usuário.
- **TVs:** corrigido salvamento de orientação em `PUT /api/tv/:id/config` e adicionados controles completos de resolução, rotação, ajuste, perfil de vídeo, widgets e comandos remotos.
- **Clima & Notícias:** adicionado fallback automático gratuito via Open-Meteo (funciona mesmo sem chave OpenWeather) e cache backend de 15 min no RSS com imagem fallback local `/img/fallback.jpg`.
- **Fallback SPA `/admin`:** corrigido `<Navigate to="/" replace />` e proteção de `/admin/assets/*` retornando 404 real em vez de HTML.

### Novas Funcionalidades (v3.0)
- **Banco de Dados:** SQLite em modo WAL, `busy_timeout=5000`, `foreign_keys=ON`, índices e migrations versionadas (`backend/migrations/index.js`).
- **Player Web Dual-Build:** `player.html` (bootstrap ES5), `player-legacy.js` (ES5 estrito, `< 15 KB` gzip), `player-modern.js` (offline-first com CacheStorage, ativação atômica e limpeza de órfãos) e `diagnostico.html`.
- **Fila FFmpeg Assíncrona:** `backend/services/mediaQueue.js` com perfis `economico` (480p), `legado` (720p H.264 Baseline YUV420P AAC-LC faststart) e `padrao` (1080p) + thumbnails.
- **Pareamento Inteligente:** código temporário de 6 dígitos de uso único (`/api/pairing/init`, `/status/:code`, `/claim`).
- **Grupos de Telas, Campanhas Emergenciais, Contingência, Duplicação e Biblioteca de Mídias (`/midias`).**
- **Android Nativo (`SAmidiaPlayer`):** Product Flavors `legacy` (`minSdk 21`) e `modern` (`minSdk 24`), reprodução nativa com `VideoView`/`ImageView`, `MediaCacheManager` offline-first, `BootReceiver`, `FLAG_KEEP_SCREEN_ON` e suporte a Android TV / D-Pad.
