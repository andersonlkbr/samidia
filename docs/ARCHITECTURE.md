# Arquitetura do Sistema — SAmídia v3.0

## Visão Geral

```
┌───────────────────────────┐       HTTPS / Nginx (443)       ┌──────────────────────────────────┐
│  Painel Admin (React/SPA) │ ──────────────────────────────► │       Backend Node.js/Express    │
│  /admin (Tema Claro/Esc.) │                                 │  - Auth JWT + RBAC + Multi-tenant│
└───────────────────────────┘                                 │  - Device Token Auth (sdt_...)   │
                                                              │  - Rate Limit + Security Headers │
┌───────────────────────────┐   ETag/304 + Gzip + Polling     │  - ETag/304 + HTTP Range         │
│  Web Player (Modern/ES5)  │ ◄─────────────────────────────► │  - Fila FFmpeg Assíncrona        │
│  /player.html + Diag.     │                                 │  - Weather (OWM + Open-Meteo)    │
└───────────────────────────┘                                 │  - RSS Cache + Sanitização       │
                                                              └───────────────┬──────────────────┘
┌───────────────────────────┐   Cache Disco + VideoView                       │
│ Android App (Legacy/Mod.) │ ◄─────────────────────────────►        SQLite (WAL Mode)
│ SAmidiaPlayer (APK)       │                                  + Disco Local / Cloudflare R2
└───────────────────────────┘
```

## Estrutura de Diretórios

- `backend/database.js` — Conexão SQLite com `WAL`, `busy_timeout`, `foreign_keys`, helpers Promise e fila de transações.
- `backend/migrations/index.js` — Migrations versionadas (`schema_migrations`), tabelas e índices.
- `backend/middleware/auth.js` — `autenticar` (JWT), `autenticarDispositivo` (`X-Device-Token` com `timingSafeEqual` e verificação de revogação), `apenasRole`, isolamento multi-tenant.
- `backend/middleware/security.js` — Headers HTTP, compressão Gzip, rate limiter com limpeza automática, validador binário de magic bytes, sanitização HTML e `registrarAuditoria`.
- `backend/services/mediaQueue.js` — Fila FIFO assíncrona de transcodificação FFmpeg/FFprobe (`concurrency = 1`).
- `backend/utils/uploadR2.js` — Storage híbrido: Cloudflare R2 quando configurado, ou disco local persistente em `public/uploads/midia/`.
- `backend/routes/` — Rotas modulares: `auth`, `pairing`, `tv`, `campanha`, `midia`, `playlist`, `ping`, `clima`, `noticias`, `relatorio`, `dashboard`, `empresa`, `usuario`, `configuracoes`.
- `public/` — Player web independente (`player.html`, `player.css`, `player-legacy.js`, `player-modern.js`, `sw.js`, `diagnostico.html`) e bundle compilado do admin em `public/admin/`.
- `frontend/` — Código-fonte React 19 + Vite + Tailwind CSS do Painel Administrativo.
- `SAmidiaPlayer/` — Projeto Android Kotlin nativo com flavors `legacy` e `modern`.
- `tests/run-all.js` — Suíte automatizada de testes de integração, segurança e validação ES5.

## Referência das APIs Principais

### Autenticação & Usuários
- `POST /api/auth/login` — Autentica usuário e retorna JWT.
- `GET /api/auth/eu` — Dados do usuário autenticado.
- `PUT /api/auth/senha` — Altera a própria senha.
- `GET/POST/PUT/DELETE /api/usuario` — CRUD de usuários (admin/super_admin).

### Pareamento Inteligente & Dispositivos
- `POST /api/pairing/init` — Dispositivo solicita código temporário de 6 dígitos (10 min, uso único).
- `GET /api/pairing/status/:code` — Dispositivo consulta pareamento; ao concluir, recebe `tv_id` e `device_token` e o código é consumido.
- `POST /api/pairing/claim` — Administrador vincula o código a uma tela nova ou existente (+ campanha opcional).
- `POST /api/tv/parear` — Pareamento legado por PIN da TV (também emite `device_token`).
- `POST /api/tv/:id/revogar-token` / `regenerar-token` — Revoga ou rotaciona o token do dispositivo.

### Telas, Grupos, Telemetria & Comandos Remotos
- `GET/POST/PUT/DELETE /api/tv` — Gestão de telas.
- `GET/PUT /api/tv/:id/config` — Resolução, orientação, rotação, ajuste, fuso horário, perfil de vídeo, intervalos, widgets, ticker e contingência.
- `GET/POST/PUT/DELETE /api/tv/grupos` — Agrupamento de telas.
- `POST /api/ping/:tvId` — Heartbeat do dispositivo com telemetria completa; retorna comandos pendentes para execução (HTTP polling).
- `POST /api/tv/:id/comando` / `GET /api/tv/:id/comandos` — Enfileira e consulta comandos remotos.
- `POST /api/tv/:tvId/comando/:cmdId/ack` — Confirmação real (`executado`, `nao_suportado`, `erro`).

### Campanhas, Mídias & Playlist
- `GET/POST/PUT/DELETE /api/campanha` — CRUD de campanhas/playlists (prioridade, emergencial, contingência, modo aleatório, agendamento).
- `POST /api/campanha/:id/duplicar` — Duplica campanha e suas mídias.
- `POST/DELETE/GET /api/campanha/:id/tvs` — Distribui para TVs individuais ou grupo inteiro (`grupo_id`).
- `GET /api/midia` — Biblioteca completa de mídias da empresa.
- `POST /api/midia/campanha/:id` — Upload seguro (magic bytes + SHA-256 + fila FFmpeg).
- `POST /api/midia/campanha/:id/conteudo` — Cria slide de texto ou HTML sanitizado.
- `POST /api/midia/campanha/:id/reutilizar` — Reutiliza mídia da biblioteca.
- `PUT /api/midia/ordenar` — Salva ordem via drag-and-drop.
- `GET /api/playlist/:tv` — Manifesto versionado com `ETag`/`304`, agendamento no fuso horário da tela, seleção de perfil FFmpeg e prioridades.

### Widgets, Proof of Play, Dashboard & Configurações
- `GET /api/clima/:tvId` — Clima em cache (OpenWeather com fallback automático Open-Meteo).
- `GET /api/noticias/:tvId` — Notícias RSS em cache com sanitização HTML.
- `POST /api/relatorio` — Registro Proof of Play (unitário ou lote offline com deduplicação `evento_id`).
- `GET /api/relatorio` & `GET /api/relatorio/export/csv` — Consulta filtrada e exportação CSV.
- `GET /api/dashboard` — Indicadores operacionais reais.
- `GET/PUT /api/configuracoes`, `GET /api/configuracoes/auditoria`, `GET /api/configuracoes/backup`.
