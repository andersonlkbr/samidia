# SAmídia Web Player — Arquitetura, Otimização e Modo Legado

## Filosofia de Construção

O player web (`/player.html`) é **100% independente** do painel React (`/admin`). Não utiliza React, frameworks CSS ou fontes externas (`@import` removido), garantindo inicialização instantânea e consumo mínimo de RAM.

### Tamanhos Medidos dos Bundles
| Arquivo | Bruto | Compactado (Gzip) |
|---|---|---|
| `public/player.html` | 4,2 KB | 1,6 KB |
| `public/player.css` | 8,3 KB | 2,2 KB |
| `public/player-legacy.js` (ES5) | 33,5 KB | 8,7 KB |
| **Total Modo Legado** | **46,0 KB** | **12,5 KB** (Meta: `< 150 KB`) |
| `public/player-modern.js` | 35,3 KB | 9,6 KB |
| `public/diagnostico.html` | 11,5 KB | 3,8 KB |

## Detecção de Capacidades (Bootstrap ES5)

Ao abrir `/player.html`, um script ES5 estrito testa recursos reais do navegador:
- Sintaxe ES6+ / `async`/`await` / `??` (via `new Function` dentro de `try/catch`).
- `window.fetch` e `window.Promise`.
- `CacheStorage` (`window.caches`) e `IndexedDB`.
- `navigator.deviceMemory` (se `<= 1 GB`, seleciona automaticamente o modo legado econômico).

É possível forçar qualquer modo pela URL para testes:
- `/player.html?mode=legacy`
- `/player.html?mode=modern`

## Modo Legado (`player-legacy.js`)

Projetado para WebViews antigas (Android 4.4 / 5.1 / 6+ / Chromium 30+) e TV Boxes com 1 GB de RAM:
- **100% ES5 estrito:** apenas `var`, `function`, `XMLHttpRequest` e CSS sem `inset`, `clamp()`, `backdrop-filter` ou CSS Grid.
- **Troca direta sem transições pesadas:** elimina engasgos de GPU em chipsets ARM antigos.
- **Perfil de vídeo automático:** solicita `?perfil=economico` (480p H.264 Constrained Baseline YUV420P AAC-LC faststart).
- **Prevenção de vazamento de memória:** a cada troca executa `video.pause()`, `video.removeAttribute('src')`, `video.load()`, remove nós do DOM, revoga Object URLs e cancela todos os timers.
- **Armazenamento seguro:** salva apenas o manifesto JSON pequeno e a fila Proof of Play em `localStorage` (nunca grava arquivos de vídeo em `localStorage` ou Base64).

## Modo Moderno Offline-First (`player-modern.js`)

Para navegadores e WebViews modernas com Cache Storage:
- **Sincronização incremental:** usa `ETag`/`If-None-Match` (`304 Not Modified`) e compara `sha256` antes de baixar qualquer mídia.
- **Ativação atômica:** a playlist atual continua exibindo normalmente enquanto a nova playlist é baixada em background. Se todos os downloads falharem, a playlist funcional anterior é mantida.
- **Limpeza inteligente:** após ativar a nova playlist, arquivos órfãos não referenciados são removidos do cache, protegendo todas as mídias ativas.
- **Proof of Play offline:** eventos são enfileirados localmente com `evento_id` único e sincronizados em lote assim que a internet retornar.

## Central de Diagnóstico (`/diagnostico.html`)

Acessível diretamente em `/diagnostico.html`, pelo topo do painel admin, por **5 toques no canto superior direito** do player ou pelo atalho **Ctrl + Shift + D**.

Classifica o ambiente em:
1. **Compatibilidade completa** (Moderno + Offline-First + H.264)
2. **Compatibilidade parcial** (H.264 sem cache persistente — recomenda App Android)
3. **Modo legado** (ES5 otimizado para 1 GB RAM / 480p-720p)
4. **Ambiente incompatível** (sem decodificador H.264 no navegador — requer App Android Nativo)

## Limitações Conhecidas em Dispositivos Muito Antigos

- **Android 4.4 (KitKat) / WebView Chromium 30–33:** não possui Cache Storage nem Service Worker confiável para blobs grandes de vídeo, e certificados Let's Encrypt modernos (ISRG Root X1) não estão no trust store padrão do Android < 7.1.1 sem atualização do sistema. Para esses aparelhos, recomenda-se uso do App Android ou rede local/proxy corporativo com CA confiável instalada no sistema.
- **Autoplay com áudio:** navegadores Chromium modernos bloqueiam autoplay com som sem interação prévia; o player inicia automaticamente mutado quando `volume = 0` e aplica fallback silencioso se o navegador bloquear áudio.
