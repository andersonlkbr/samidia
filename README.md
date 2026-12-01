# SAmídia — Plataforma Profissional de Digital Signage (v3.0)

Plataforma completa de gestão e reprodução de mídia indoor (Digital Signage) projetada para operar com máxima estabilidade em TVs, Android TV, Google TV e TV Boxes genéricas (incluindo hardware legado com 1 GB de RAM).

## Principais Recursos

- **Player Web Dual-Build (Moderno Offline-First + Legado ES5):**
  - Bootstrap ES5 com detecção real de capacidades (não apenas User-Agent).
  - Bundle legado compactado abaixo de **15 KB gzip** (meta: `< 150 KB`).
  - Modo offline-first com Cache Storage, verificação de integridade SHA-256, ativação atômica de playlists e limpeza inteligente de mídias órfãs.
  - Liberação rigorosa de memória (`<video>`, `Object URL`, timers e DOM) para operação contínua 24/7.
  - Suporte a rotação por software (`0°`, `90°`, `180°`, `270°`), modos de ajuste (`cover`, `contain`, `fill`, `center`), ticker, logo, clima, notícias RSS e slides de texto/HTML sandboxed.
- **Aplicativo Android Nativo (`SAmidiaPlayer`):**
  - Duas variantes oficiais via Gradle Product Flavors: `legacy` (`minSdk 21`) e `modern` (`minSdk 24`).
  - Reprodução nativa de vídeos (`VideoView`/aceleração por hardware) e imagens (`BitmapFactory` com downsampling seguro), sem depender exclusivamente de WebView.
  - Cache persistente em disco, inicialização automática pós-boot (`BootReceiver`), `FLAG_KEEP_SCREEN_ON`, controle remoto D-Pad / Android TV Leanback e pareamento inteligente.
- **Painel Administrativo Moderno (`/admin`):**
  - Interface responsiva (desktop, tablet e celular), sidebar recolhível, tema Claro/Escuro, Skeleton loading e confirmações destrutivas.
  - Dashboard com métricas reais (telas online/offline/erro/sincronizando, armazenamento real, gráfico de 7 dias de Proof of Play, últimas atividades).
  - Pareamento inteligente por código temporário de 6 dígitos (uso único, validade de 10 min) + token individual revogável por tela.
  - Central de comandos remotos via polling HTTP (`atualizar_playlist`, `reiniciar_reproducao`, `recarregar_player`, `limpar_cache`, `alterar_orientacao`, `alterar_volume`, `diagnostico`, `capturar_previa`).
  - Campanhas com prioridade, modo emergencial, playlist de contingência, reprodução sequencial/aleatória, duplicação, grupos de telas e agendamento com fuso horário por tela.
  - Proof of Play com fila offline deduplicada (`evento_id`), filtros avançados e exportação em CSV e impressão/PDF.
- **Backend Seguro e Otimizado:**
  - Node.js + Express 5 + SQLite em modo **WAL** com `busy_timeout`, `foreign_keys = ON`, índices e migrations versionadas.
  - Fila assíncrona de transcodificação **FFmpeg** (perfis 480p econômico, 720p legado H.264 Baseline YUV420P AAC-LC faststart, 1080p padrão + geração de thumbnails).
  - Segurança reforçada: JWT, isolamento multi-tenant anti-IDOR, validação binária de uploads (magic bytes), headers de segurança, rate limiting, logs de auditoria e backup SQLite.
  - Economia de banda: `ETag`/`If-None-Match` (`304 Not Modified`), compressão Gzip, HTTP Range para vídeos e backoff exponencial com jitter.

## Instalação Rápida

```bash
git clone https://github.com/andersonlkbr/samidia.git
cd samidia
cp .env.example .env
npm install
node backend/scripts/migrate-v2.js
node backend/scripts/seed-admin.js --email admin@samidia.com --senha SUA_SENHA_FORTE --nome "Administrador"
npm start
```

### Build do Painel Admin (React + Vite)
```bash
cd frontend
npm install
npm run build
```

### Executar Testes Automatizados
```bash
npm test
```

## Documentação Detalhada

- [Arquitetura e APIs](docs/ARCHITECTURE.md)
- [Player Web (Moderno, ES5 Legado, Offline e Diagnóstico)](docs/PLAYER.md)
- [Compatibilidade Android e Compilação dos APKs](docs/ANDROID_COMPATIBILITY.md)
- [Deploy em Produção, FFmpeg e Backup](docs/DEPLOYMENT.md)
- [Relatório de Testes Executados](docs/TEST_REPORT.md)
- [Histórico de Alterações (CHANGELOG)](CHANGELOG.md)
