/**
 * Seed inicial do módulo Telas Dinâmicas:
 * - Biblioteca com 105 frases motivacionais femininas (academia/saúde/bem-estar)
 * - Modelo inicial "Tela Motivacional — Studio Sandra Nascimento" (reutilizável)
 * - Modelos prontos de Comunicado, Aniversariantes, Promoção e Informações Gerais
 */

const STUDIO_SANDRA_QUOTES = [
  'Bom treino! Hoje é mais uma oportunidade de evoluir.',
  'Treine por você e para você.',
  'Cada treino é um passo para sua melhor versão.',
  'Respeite seu ritmo, mas não desista.',
  'Sua evolução começa com uma atitude.',
  'Mais força, mais saúde, mais autoestima.',
  'O importante não é ser perfeita, é ser constante.',
  'Cuide do seu corpo e valorize sua saúde.',
  'Você já venceu só por ter escolhido estar aqui hoje.',
  'A constância transforma esforço em resultado real.',
  'Respire fundo, ajuste a postura e dê o seu melhor.',
  'Movimento é autocuidado em forma de energia.',
  'Pequenos avanços todos os dias constroem grandes conquistas.',
  'Sua força vai muito além do que você imagina.',
  'Celebre cada série concluída com foco e presença.',
  'O treino de hoje é o bem-estar do seu amanhã.',
  'Confie no seu processo e honre sua caminhada.',
  'Disciplina é lembrar do que você merece sentir todos os dias.',
  'Forte no corpo, leve na mente, confiante na vida.',
  'Não compare sua jornada com a de ninguém; ela é única.',
  'Comece de onde você está e avance no seu tempo.',
  'Seu compromisso com sua saúde é o seu melhor investimento.',
  'A energia que você coloca no treino volta em disposição.',
  'Faça deste momento o seu tempo sagrado de cuidado.',
  'Cada gota de suor carrega coragem e dedicação.',
  'Acredite na mulher incrível que você está fortalecendo.',
  'Treinar é celebrar tudo o que o seu corpo é capaz de fazer.',
  'Quando a mente foca, o corpo responde.',
  'Hoje você está mais forte do que quando começou.',
  'Constância vence a pressa em qualquer jornada.',
  'Orgulhe-se de cada escolha saudável que você faz.',
  'Seu corpo merece movimento, descanso e respeito.',
  'A motivação inicia, o hábito sustenta.',
  'Dê um passo firme hoje e agradeça a si mesma depois.',
  'Saúde é liberdade para viver seus sonhos com vigor.',
  'Você é capaz de superar os desafios deste treino.',
  'Transforme cansaço em foco e dúvida em determinação.',
  'Um treino feito vale mais do que mil planos adiados.',
  'Cuide de você com o mesmo carinho que dedica a quem ama.',
  'Sua postura muda quando você reconhece a própria força.',
  'O segredo está em aparecer, mesmo nos dias difíceis.',
  'Alegria também se constrói em movimento.',
  'Fortaleça seus músculos, sua mente e sua confiança.',
  'Cada repetição bem feita conta para o seu progresso.',
  'Valorize cada conquista, por menor que ela pareça.',
  'Hidrate-se, concentre-se e aproveite seu treino.',
  'O melhor projeto da sua vida é cuidar de você.',
  'Você merece sentir orgulho ao olhar para sua rotina.',
  'Com paciência e persistência, o resultado floresce.',
  'A verdadeira beleza nasce da saúde e da vitalidade.',
  'Seja gentil com você e firme com seus objetivos.',
  'Cada dia de treino renova sua disposição e seu humor.',
  'O seu ritmo é perfeito quando ele te mantém em movimento.',
  'Desafie-se com consciência e celebre sua evolução.',
  'Treinar juntas torna a jornada ainda mais inspiradora.',
  'A energia positiva deste espaço também é construída por você.',
  'Foco na execução, carinho com seus limites.',
  'Você não precisa fazer tudo de uma vez, apenas continuar.',
  'A força que você treina aqui te acompanha lá fora.',
  'Mais energia para trabalhar, sorrir e aproveitar a vida.',
  'Movimente-se hoje para agradecer seu corpo no futuro.',
  'Coragem é recomeçar quantas vezes forem necessárias.',
  'O hábito de se cuidar muda a forma como você vê o dia.',
  'Mantenha a mente presente em cada exercício.',
  'Sua saúde merece prioridade na sua agenda.',
  'Cada semana consistente constrói uma nova versão de você.',
  'Acredite no poder de uma rotina feita com propósito.',
  'Você chegou até aqui porque não desistiu de si mesma.',
  'Treino bom é treino feito com segurança e dedicação.',
  'Respire, concentre-se e sinta o seu corpo ganhar força.',
  'Permita-se evoluir sem cobranças exageradas.',
  'A disposição que você procura começa no primeiro passo.',
  'Autoestima cresce quando você cumpre o que promete a si mesma.',
  'Deixe as preocupações lá fora e aproveite esta hora para você.',
  'Força feminina é equilíbrio, resistência e autenticidade.',
  'Escute seu corpo e avance com inteligência.',
  'Cada novo treino é uma página em branco para fazer bonito.',
  'O bem-estar é construído nas escolhas simples do dia a dia.',
  'Mantenha o foco no progresso, não na perfeição.',
  'A sua determinação inspira quem está ao seu redor.',
  'Cuidar da saúde é um ato diário de amor-próprio.',
  'Sorria! Você está cuidando do seu bem mais precioso.',
  'Persistir com leveza é o caminho mais sustentável.',
  'Hoje é um ótimo dia para superar seus próprios limites com saúde.',
  'Sua melhor companhia no treino é a sua própria determinação.',
  'Concentre-se em sentir-se bem, forte e disposta.',
  'O tempo passa de qualquer forma: use-o a favor da sua saúde.',
  'A evolução silenciosa de cada dia traz resultados duradouros.',
  'Reconheça o quanto você já avançou desde o primeiro dia.',
  'Mais vitalidade para seus dias, mais qualidade para sua vida.',
  'Seu corpo agradece cada minuto dedicado ao movimento.',
  'A confiança nasce quando você percebe do que é capaz.',
  'Seja constante nos dias comuns e surpreenda-se com o resultado.',
  'Aqui você treina o corpo e fortalece a mente.',
  'Cada passo firme te aproxima de uma vida mais ativa e feliz.',
  'Respeite o descanso, valorize o treino e celebre a saúde.',
  'Você tem força, foco e tudo o que precisa para brilhar hoje.',
  'Fazer por você muda toda a sua semana.',
  'Sua jornada de bem-estar é motivo de orgulho.',
  'Continue firme: os melhores frutos vêm da constância.',
  'Sinta o prazer de estar em movimento e cuidar de si.',
  'Um corpo ativo sustenta sonhos grandes.',
  'Dedicação hoje, saúde e disposição todos os dias.',
  'Você está construindo um estilo de vida que te faz bem.',
  'Excelente treino! Que a energia de hoje acompanhe todo o seu dia.',
];

async function seedDynamicScreensData(db) {
  const now = Date.now();
  const catId = 'cat-motivacional-academia-feminina';

  // 1. Categoria compartilhada de frases
  await db.runAsync(
    `INSERT OR IGNORE INTO frases_categorias (id, empresa_id, nome, descricao, compartilhada, criado_em)
     VALUES (?, NULL, ?, ?, 1, ?)`,
    [
      catId,
      'Motivacional — Academia Feminina',
      'Biblioteca com mais de 100 frases motivacionais saudáveis para público feminino e fitness.',
      now,
    ]
  );

  // 2. Inserir 105 frases (idempotente por ID fixo)
  for (let i = 0; i < STUDIO_SANDRA_QUOTES.length; i++) {
    const fid = `frase-sn-${String(i + 1).padStart(3, '0')}`;
    await db.runAsync(
      `INSERT OR IGNORE INTO frases (id, categoria_id, empresa_id, texto, autor, periodo_horario, data_especifica, compartilhada, ativo, ordem, criado_em)
       VALUES (?, ?, NULL, ?, '', NULL, NULL, 1, 1, ?, ?)`,
      [fid, catId, STUDIO_SANDRA_QUOTES[i], i + 1, now]
    );
  }

  // 3. Modelo Principal: Tela Motivacional — Studio Sandra Nascimento
  const studioVisual = {
    logo_url: '/img/studio-sandra-logo.svg',
    logo_posicao: 'topo_centro',
    logo_tamanho: 110,
    bg_cor: '#050507',
    bg_cor2: '#1a0613',
    bg_gradiente: true,
    bg_imagem: '',
    bg_opacidade: 0.25,
    cor_primaria: '#ec4899',
    cor_texto: '#ffffff',
    cor_secundaria: '#fbcfe8',
    fonte: 'Montserrat, Roboto, Arial, sans-serif',
    tamanho_titulo: 44,
    tamanho_texto: 52,
    alinhamento: 'center',
    margem_seguranca: 48,
    elementos_decorativos: 'fitness_glow',
    animacao: 'fade',
    qr_url: '',
    qr_label: '',
  };

  const studioConteudo = {
    saudacao_automatica: true,
    saudacao_madrugada: 'Boa madrugada!',
    saudacao_manha: 'Bom dia! Bom treino!',
    saudacao_tarde: 'Boa tarde! Bom treino!',
    saudacao_noite: 'Boa noite! Bom treino!',
    titulo_fixo: 'Bom treino!',
    subtitulo: 'Studio Sandra Nascimento • Saúde, Força & Autoestima',
    categoria_frases_id: catId,
    modo_frases: 'por_passagem',
    intervalo_minutos: 60,
    frase_fallback: 'Bom treino! Hoje é mais uma oportunidade de evoluir.',
  };

  await db.runAsync(
    `INSERT OR IGNORE INTO telas_dinamicas (
      id, empresa_id, nome, descricao, tipo, categoria, eh_modelo, compartilhado,
      orientacao, duracao, ativo, visual_json, conteudo_json, versao, criado_em, atualizado_em
    ) VALUES (?, NULL, ?, ?, 'motivacional', 'Academia Feminina', 1, 1, 'horizontal', 15, 1, ?, ?, 1, ?, ?)`,
    [
      'modelo-studio-sandra-motivacional',
      'Tela Motivacional — Studio Sandra Nascimento',
      'Modelo oficial feminino fitness (preto, rosa pink e branco) com saudação automática por horário e rotação de 105 frases motivacionais.',
      JSON.stringify(studioVisual),
      JSON.stringify(studioConteudo),
      now,
      now,
    ]
  );

  // 4. Modelos prontos adicionais (Comunicado, Aniversariantes, Promoção, Informações Gerais)
  const extraTemplates = [
    {
      id: 'modelo-comunicado-horarios',
      nome: 'Comunicado — Avisos e Horários',
      descricao: 'Modelo elegante para avisos importantes, feriados, eventos e horário de funcionamento.',
      tipo: 'comunicado',
      categoria: 'Comunicados',
      visual: {
        logo_url: '',
        bg_cor: '#0f172a',
        bg_cor2: '#1e3a8a',
        bg_gradiente: true,
        bg_imagem: '',
        bg_opacidade: 0.2,
        cor_primaria: '#3b82f6',
        cor_texto: '#ffffff',
        cor_secundaria: '#bfdbfe',
        fonte: 'Roboto, Arial, sans-serif',
        tamanho_titulo: 48,
        tamanho_texto: 30,
        alinhamento: 'left',
        margem_seguranca: 48,
        elementos_decorativos: 'linhas',
        animacao: 'fade',
        qr_url: '',
        qr_label: '',
      },
      conteudo: {
        badge: 'Comunicado Importante',
        titulo: 'Horário de Funcionamento',
        subtitulo: 'Confira nossos horários atualizados de atendimento',
        mensagem: 'Segunda a Sexta: 06h00 às 21h00\nSábados: 08h00 às 13h00\nDomingos e Feriados: Fechado',
        destaque: 'Dúvidas? Procure nossa recepção!',
      },
    },
    {
      id: 'modelo-aniversariantes-mes',
      nome: 'Aniversariantes do Dia / Mês',
      descricao: 'Exibe automaticamente os aniversariantes cadastrados do dia ou mês atual.',
      tipo: 'aniversariantes',
      categoria: 'Comemorativo',
      visual: {
        logo_url: '',
        bg_cor: '#1e1b4b',
        bg_cor2: '#4c1d95',
        bg_gradiente: true,
        bg_imagem: '',
        bg_opacidade: 0.2,
        cor_primaria: '#f472b6',
        cor_texto: '#ffffff',
        cor_secundaria: '#fbcfe8',
        fonte: 'Roboto, Arial, sans-serif',
        tamanho_titulo: 46,
        tamanho_texto: 28,
        alinhamento: 'center',
        margem_seguranca: 44,
        elementos_decorativos: 'confete',
        animacao: 'fade',
        qr_url: '',
        qr_label: '',
      },
      conteudo: {
        titulo: 'Parabéns aos Aniversariantes!',
        subtitulo: 'Desejamos muita saúde, alegria e conquistas!',
        modo: 'mes',
        lista: [
          { nome: 'Maria Clara', data: '05/12', foto_url: '', cargo: 'Aluna' },
          { nome: 'Ana Beatriz', data: '12/12', foto_url: '', cargo: 'Aluna' },
          { nome: 'Juliana Costa', data: '19/12', foto_url: '', cargo: 'Equipe' },
        ],
      },
    },
    {
      id: 'modelo-promocao-destaque',
      nome: 'Produto & Promoção com QR Code',
      descricao: 'Destaque comercial com preço De/Por, selo de oferta, validade e QR Code escaneável.',
      tipo: 'promocao',
      categoria: 'Promoções',
      visual: {
        logo_url: '',
        bg_cor: '#09090b',
        bg_cor2: '#1e293b',
        bg_gradiente: true,
        bg_imagem: '',
        bg_opacidade: 0.2,
        cor_primaria: '#f97316',
        cor_texto: '#ffffff',
        cor_secundaria: '#fed7aa',
        fonte: 'Roboto, Arial, sans-serif',
        tamanho_titulo: 46,
        tamanho_texto: 26,
        alinhamento: 'left',
        margem_seguranca: 44,
        elementos_decorativos: 'fitness_glow',
        animacao: 'fade',
        qr_url: 'https://samidia.studiosn.com.br',
        qr_label: 'Aponte a câmera e aproveite!',
      },
      conteudo: {
        selo: 'OFERTA ESPECIAL',
        produto: 'Plano Trimestral Completo',
        descricao: 'Acesso ilimitado + avaliação física + acompanhamento personalizado.',
        imagem_url: '',
        preco_original: 'R$ 390,00',
        preco_promocional: 'R$ 299,00',
        validade: 'Válido até o final do mês',
      },
    },
    {
      id: 'modelo-informacoes-gerais',
      nome: 'Informações Gerais — Relógio, Calendário & Contagem',
      descricao: 'Tela institucional com hora ao vivo, calendário, clima e contagem regressiva opcional.',
      tipo: 'informacoes',
      categoria: 'Informações',
      visual: {
        logo_url: '',
        bg_cor: '#020617',
        bg_cor2: '#0f172a',
        bg_gradiente: true,
        bg_imagem: '',
        bg_opacidade: 0.2,
        cor_primaria: '#06b6d4',
        cor_texto: '#ffffff',
        cor_secundaria: '#a5f3fc',
        fonte: 'Roboto, Arial, sans-serif',
        tamanho_titulo: 44,
        tamanho_texto: 28,
        alinhamento: 'center',
        margem_seguranca: 44,
        elementos_decorativos: 'linhas',
        animacao: 'fade',
        qr_url: '',
        qr_label: '',
      },
      conteudo: {
        subtipo: 'relogio_calendario',
        titulo: 'Bem-vindo!',
        subtitulo: 'Tenha um excelente dia conosco',
        data_alvo: '',
        mensagem: 'Acompanhe nossas novidades e promoções na recepção.',
      },
    },
  ];

  for (const tpl of extraTemplates) {
    await db.runAsync(
      `INSERT OR IGNORE INTO telas_dinamicas (
        id, empresa_id, nome, descricao, tipo, categoria, eh_modelo, compartilhado,
        orientacao, duracao, ativo, visual_json, conteudo_json, versao, criado_em, atualizado_em
      ) VALUES (?, NULL, ?, ?, ?, ?, 1, 1, 'horizontal', 15, 1, ?, ?, 1, ?, ?)`,
      [
        tpl.id,
        tpl.nome,
        tpl.descricao,
        tpl.tipo,
        tpl.categoria,
        JSON.stringify(tpl.visual),
        JSON.stringify(tpl.conteudo),
        now,
        now,
      ]
    );
  }
}

module.exports = { STUDIO_SANDRA_QUOTES, seedDynamicScreensData };
