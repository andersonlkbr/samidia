# Relatório de Testes Executados — SAmídia v3.0

**Data da execução:** 2026-12-01  
**Ambiente:** Windows 11 • Node.js v22.15.0 • Vite 8.3.0 • JDK 17.0.17 • Gradle 8.2 (AGP 8.1.1)

---

## 1. Suíte Automatizada (`npm test` / `node --test tests/run-all.js`)

**Resultado:** ✅ **9 de 9 testes aprovados (0 falhas, 0 pulados)** em 10,8s usando banco SQLite temporário isolado.

| # | Cenário Validado | Resultado | Duração |
|---|---|---|---|
| 1 | `player-legacy.js` 100% ES5 estrito (zero `const`/`let`/`=>`/`async`/`await`/`fetch`/`Promise`/`?.`/`??`) | ✅ PASSOU | 1350 ms |
| 2 | Bundle legado (`player.html` + `player.css` + `player-legacy.js`) < 150 KB gzip (**medido: 12,5 KB gzip**) | ✅ PASSOU | 10 ms |
| 3 | `/api/health`, `/api/diagnostico/speedtest` (64 KB) e headers de segurança (`nosniff`, `SAMEORIGIN`, sem `X-Powered-By`) | ✅ PASSOU | 381 ms |
| 4 | Bloqueio de acesso anônimo (`401`) em `/api/tv`, `/api/campanha`, `/api/midia`, `/api/dashboard`, `/api/relatorio`, `/api/configuracoes` | ✅ PASSOU | 210 ms |
| 5 | Login (válido/inválido), `GET /api/auth/eu`, `PUT /api/auth/senha` e re-login com nova senha | ✅ PASSOU | 485 ms |
| 6 | Pareamento inteligente 6 dígitos (init → pending → claim → token `sdt_...` → uso único `410`) + isolamento IDOR multi-tenant (`403`) | ✅ PASSOU | 260 ms |
| 7 | Upload seguro com Magic Bytes (rejeita `.jpg` com `<script>` e `.php` com `400`; aceita PNG e MP4 válidos com SHA-256) + sanitização `<script>` em slide HTML | ✅ PASSOU | 403 ms |
| 8 | Playlist autenticada por token, `ETag`/`If-None-Match` (`304 Not Modified`), filtragem de campanha expirada, prioridade emergencial e duplicação de campanha | ✅ PASSOU | 553 ms |
| 9 | Comandos remotos via polling HTTP (`ping` → entrega → `ack`), Proof-of-Play em lote offline com deduplicação `evento_id`, exportação CSV, Dashboard real e revogação imediata de token (`401 revogado: true`) | ✅ PASSOU | 167 ms |

---

## 2. Compilações Executadas e Verificadas

### Painel Administrativo (React + Vite)
- **Comando:** `cd frontend && npm run build`
- **Resultado:** ✅ **SUCESSO (1,42s)** — gerou `public/admin/index.html`, `index-BrLuTyco.js` (150 KB gzip) e `index-CPBNwS6L.css` (7,68 KB gzip).

### Aplicativo Android Nativo (`SAmidiaPlayer`)
- **Comando:** `.\gradlew.bat assembleLegacyDebug assembleModernDebug` (JDK 17)
- **Resultado:** ✅ **BUILD SUCCESSFUL (1m 56s, 66 tasks)**
- **Artefatos verificados:**
  - `SAmidiaPlayer/app/build/outputs/apk/legacy/debug/app-legacy-debug.apk` — **5,67 MB** (`minSdk 21`)
  - `SAmidiaPlayer/app/build/outputs/apk/modern/debug/app-modern-debug.apk` — **5,54 MB** (`minSdk 24`)

---

## 3. Limitações Técnicas Conhecidas e Testes Pendentes em Hardware Físico

Em conformidade com a política de transparência técnica, **os itens abaixo NÃO foram declarados como testados em hardware físico neste ambiente de desenvolvimento** e devem ser validados em campo antes de larga escala comercial:

1. **Transcodificação real com FFmpeg:** o binário `ffmpeg` não está instalado nesta máquina Windows local; o código da fila assíncrona (`backend/services/mediaQueue.js`) foi validado quanto à detecção graciosa e fallback sem bloqueio. Para testar a conversão real de vídeos, instale `apt install -y ffmpeg` na VPS Linux e envie um vídeo MP4/HEVC.
2. **Estabilidade prolongada (24h / 48h / 72h):** testes de longa duração (soak test) em TV Boxes físicas de 1 GB RAM com Android 5.1 / 6 / 7 / 9 / Android TV devem ser executados monitorando `adb shell dumpsys meminfo com.samidia.player.legacy` e o heap do navegador.
3. **Reinicialização física (`BOOT_COMPLETED`) em Android 10+:** fabricantes de TV Boxes genéricas e Android 10+ aplicam restrições de background launch; valide em cada modelo alvo se é necessário conceder permissão "Exibir sobre outros apps" ou configurar modo Kiosk.
4. **Certificados HTTPS em Android 5.0–7.0 físico:** aparelhos antigos sem atualização de CAs raiz podem não confiar no certificado Let's Encrypt ISRG Root X1; valide no dispositivo físico antes de implantar em massa.
5. **Interrupção física de energia / Wi-Fi / armazenamento cheio em dispositivo real:** a lógica de ativação atômica, limpeza de órfãos, fila Proof of Play offline e proteção de 50 MB livres foi implementada e revisada em código, devendo ser validada desconectando fisicamente o cabo de rede/Wi-Fi na TV Box alvo.
