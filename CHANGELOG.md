# Changelog — SAmídia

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
