# Módulo Telas Dinâmicas Personalizáveis — SAmídia v3.2

## Visão Geral

O módulo **Telas Dinâmicas** permite criar telas comerciais e institucionais diretamente pelo painel administrativo (`/admin/telas-dinamicas`), sem edição manual de imagens ou HTML. Cada tela entra nas playlists como um conteúdo nativo do tipo `dynamic_screen`, podendo ser intercalada livremente com vídeos e imagens.

## Tipos de Telas Suportados (Arquitetura Extensível)

1. **Motivacional / Frases (`motivacional`):** saudação automática por horário (`00h–04h59` Boa madrugada, `05h–11h59` Bom dia, `12h–17h59` Boa tarde, `18h–23h59` Boa noite) ou título fixo + 6 modos de rotação de frases (`diaria` consistente após reinicializações, `sequencial`, `aleatoria` sem repetição seguida, `intervalo`, `horario`, `por_passagem`) + prioridade para datas específicas (`DD/MM`).
2. **Comunicados (`comunicado`):** avisos, horários de funcionamento, feriados, eventos e destaques.
3. **Aniversariantes (`aniversariantes`):** filtragem automática dos aniversariantes do dia ou do mês com foto opcional.
4. **Produtos e Promoções (`promocao`):** foto do produto, selo, preço original/promocional, validade e QR Code offline escaneável (SVG gerado no servidor sem APIs externas).
5. **Informações Gerais (`informacoes`):** relógio + calendário ao vivo, clima, contagem regressiva ou mensagem comemorativa.
6. **Página Externa (`pagina_externa`):** incorporação segura em `iframe` sandboxed com validação anti-SSRF/XSS e tela de fallback caso o site bloqueie incorporação.

Para adicionar novos tipos no futuro sem reescrever o player, basta registrar um novo renderizador com `window.SAmidiaDynamicRenderer.registerType('meu_tipo', fn)` em [public/dynamic-renderer.js](file:///c:/Users/ander/Desktop/sammidia/public/dynamic-renderer.js).

## Modelo Inicial — Studio Sandra Nascimento

Cadastrado automaticamente na migration `004_telas_dinamicas` ([backend/data/studioSandraSeed.js](file:///c:/Users/ander/Desktop/sammidia/backend/data/studioSandraSeed.js)):
- **Nome:** `Tela Motivacional — Studio Sandra Nascimento`
- **Identidade visual:** fundo preto (`#050507` → `#1a0613`), rosa pink (`#ec4899`), textos brancos (`#ffffff`), cantos fitness decorativos, 1920×1080 (16:9), saudação automática por horário (`America/Fortaleza`).
- **Logomarca:** usa inicialmente `/img/studio-sandra-logo.svg` (pode ser substituída em 1 clique pelo botão **Upload Logomarca** no Editor Visual pela arte original PNG/JPG).
- **Banco de Frases:** categoria compartilhada *Motivacional — Academia Feminina* com **105 frases** em português brasileiro, saudáveis, sem repetições e adequadas ao público feminino de academia.

## Como Usar

1. Acesse **Painel Admin → Telas Dinâmicas**.
2. Para personalizar para um cliente sem alterar o modelo global, clique em **Duplicar / Usar Modelo** (ícone de cópia), escolha o cliente e edite no **Editor Visual** (com prévia ao vivo 16:9 / 9:16 e modo Tela Cheia).
3. Clique em **+ Playlist** na tela desejada (ou acesse **Campanhas → Gerenciar Mídias → aba Dinâmica**) para intercalar na playlist junto com vídeos e imagens.
4. Ao editar qualquer tela dinâmica pelo painel, sua versão é incrementada automaticamente, invalidando o `ETag` e sincronizando todas as TVs vinculadas na transição seguinte — sem interrupção.

## Compatibilidade Legada & Offline

- O motor [public/dynamic-renderer.js](file:///c:/Users/ander/Desktop/sammidia/public/dynamic-renderer.js) é **100% ES5 estrito** (validado automaticamente por `npm test`) e utiliza layout `display: table` compatível com Android WebViews antigas e TV Boxes de 1 GB RAM.
- Todas as configurações, frases da categoria e o QR SVG viajam embarcados no manifesto JSON da playlist, e as imagens/logomarcas são armazenadas em Cache Storage (`player-modern.js`), garantindo operação contínua mesmo durante quedas de internet.
