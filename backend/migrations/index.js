/**
 * Sistema de Migrations Versionadas — SAmídia
 * Idempotente e seguro para bancos existentes em produção.
 */

async function safeAlter(db, sql) {
  try {
    await db.runAsync(sql);
  } catch (err) {
    if (!err.message || !err.message.includes('duplicate column')) {
      throw err;
    }
  }
}

const migrations = [
  {
    version: 1,
    name: '001_base_schema',
    up: async (db) => {
      await db.runAsync(`
        CREATE TABLE IF NOT EXISTS empresas (
          id TEXT PRIMARY KEY,
          nome TEXT NOT NULL,
          logo TEXT,
          criado_em INTEGER
        )
      `);

      await db.runAsync(`
        CREATE TABLE IF NOT EXISTS usuarios (
          id TEXT PRIMARY KEY,
          empresa_id TEXT REFERENCES empresas(id),
          nome TEXT NOT NULL,
          email TEXT UNIQUE NOT NULL,
          senha_hash TEXT NOT NULL,
          role TEXT DEFAULT 'admin',
          ativo INTEGER DEFAULT 1,
          criado_em INTEGER
        )
      `);

      await db.runAsync(`
        CREATE TABLE IF NOT EXISTS tvs (
          id TEXT PRIMARY KEY,
          empresa_id TEXT REFERENCES empresas(id),
          nome TEXT,
          cidade TEXT,
          estado TEXT,
          pin TEXT,
          orientacao TEXT DEFAULT 'horizontal',
          ultimo_ping INTEGER,
          tema_cor TEXT,
          tema_texto TEXT,
          logo TEXT,
          noticias_frequencia INTEGER DEFAULT 2,
          clima_frequencia INTEGER DEFAULT 4,
          noticias_duracao INTEGER DEFAULT 10,
          clima_duracao INTEGER DEFAULT 9
        )
      `);

      await db.runAsync(`
        CREATE TABLE IF NOT EXISTS campanhas (
          id TEXT PRIMARY KEY,
          empresa_id TEXT REFERENCES empresas(id),
          nome TEXT NOT NULL,
          descricao TEXT,
          ativo INTEGER DEFAULT 1,
          criado_em INTEGER
        )
      `);

      await db.runAsync(`
        CREATE TABLE IF NOT EXISTS campanha_tvs (
          campanha_id TEXT REFERENCES campanhas(id) ON DELETE CASCADE,
          tv_id TEXT REFERENCES tvs(id) ON DELETE CASCADE,
          PRIMARY KEY (campanha_id, tv_id)
        )
      `);

      await db.runAsync(`
        CREATE TABLE IF NOT EXISTS midias (
          id TEXT PRIMARY KEY,
          campanha_id TEXT REFERENCES campanhas(id) ON DELETE CASCADE,
          tv_id TEXT,
          tipo TEXT,
          url TEXT,
          duracao INTEGER DEFAULT 10,
          regiao TEXT DEFAULT 'Todas',
          ativo INTEGER DEFAULT 1,
          ordem INTEGER DEFAULT 0,
          data_inicio TEXT,
          data_fim TEXT,
          hora_inicio TEXT,
          hora_fim TEXT,
          dias_semana TEXT
        )
      `);

      await db.runAsync(`
        CREATE TABLE IF NOT EXISTS relatorios (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          tv_id TEXT,
          midia_id TEXT,
          tipo TEXT,
          inicio INTEGER,
          duracao INTEGER
        )
      `);

      await db.runAsync(`
        CREATE TABLE IF NOT EXISTS playlist (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          tv_id TEXT,
          tipo TEXT,
          url TEXT,
          conteudo TEXT,
          duracao INTEGER DEFAULT 8,
          ordem INTEGER DEFAULT 0
        )
      `);
    },
  },
  {
    version: 2,
    name: '002_v2_legacy_columns',
    up: async (db) => {
      const alters = [
        'ALTER TABLE tvs ADD COLUMN empresa_id TEXT',
        'ALTER TABLE tvs ADD COLUMN pin TEXT',
        "ALTER TABLE tvs ADD COLUMN orientacao TEXT DEFAULT 'horizontal'",
        'ALTER TABLE tvs ADD COLUMN tema_cor TEXT',
        'ALTER TABLE tvs ADD COLUMN tema_texto TEXT',
        'ALTER TABLE tvs ADD COLUMN logo TEXT',
        'ALTER TABLE tvs ADD COLUMN noticias_frequencia INTEGER DEFAULT 2',
        'ALTER TABLE tvs ADD COLUMN clima_frequencia INTEGER DEFAULT 4',
        'ALTER TABLE tvs ADD COLUMN noticias_duracao INTEGER DEFAULT 10',
        'ALTER TABLE tvs ADD COLUMN clima_duracao INTEGER DEFAULT 9',
        'ALTER TABLE midias ADD COLUMN campanha_id TEXT',
        'ALTER TABLE midias ADD COLUMN data_inicio TEXT',
        'ALTER TABLE midias ADD COLUMN data_fim TEXT',
        'ALTER TABLE midias ADD COLUMN hora_inicio TEXT',
        'ALTER TABLE midias ADD COLUMN hora_fim TEXT',
        'ALTER TABLE midias ADD COLUMN dias_semana TEXT',
        'ALTER TABLE empresas ADD COLUMN logo TEXT',
        'ALTER TABLE empresas ADD COLUMN criado_em INTEGER',
      ];
      for (const sql of alters) {
        await safeAlter(db, sql);
      }
    },
  },
  {
    version: 3,
    name: '003_v3_digital_signage_pro',
    up: async (db) => {
      // Novas colunas nas TVs (telemetria, token individual, resolução, rotação, widgets, sync)
      const tvsCols = [
        'ALTER TABLE tvs ADD COLUMN device_token TEXT',
        'ALTER TABLE tvs ADD COLUMN token_revogado INTEGER DEFAULT 0',
        "ALTER TABLE tvs ADD COLUMN resolucao TEXT DEFAULT '1920x1080'",
        "ALTER TABLE tvs ADD COLUMN modo_exibicao TEXT DEFAULT 'cover'",
        'ALTER TABLE tvs ADD COLUMN rotacao INTEGER DEFAULT 0',
        "ALTER TABLE tvs ADD COLUMN timezone TEXT DEFAULT 'America/Sao_Paulo'",
        'ALTER TABLE tvs ADD COLUMN heartbeat_interval INTEGER DEFAULT 30',
        'ALTER TABLE tvs ADD COLUMN sync_interval INTEGER DEFAULT 120',
        "ALTER TABLE tvs ADD COLUMN perfil_video TEXT DEFAULT 'padrao'",
        "ALTER TABLE tvs ADD COLUMN status_player TEXT DEFAULT 'aguardando'",
        'ALTER TABLE tvs ADD COLUMN ip_observado TEXT',
        'ALTER TABLE tvs ADD COLUMN versao_android TEXT',
        'ALTER TABLE tvs ADD COLUMN versao_player TEXT',
        'ALTER TABLE tvs ADD COLUMN navegador TEXT',
        'ALTER TABLE tvs ADD COLUMN armazenamento_livre INTEGER',
        'ALTER TABLE tvs ADD COLUMN armazenamento_total INTEGER',
        'ALTER TABLE tvs ADD COLUMN playlist_ativa TEXT',
        'ALTER TABLE tvs ADD COLUMN midia_atual TEXT',
        'ALTER TABLE tvs ADD COLUMN progresso_sync INTEGER DEFAULT 100',
        'ALTER TABLE tvs ADD COLUMN ultimo_erro TEXT',
        'ALTER TABLE tvs ADD COLUMN uptime_segundos INTEGER DEFAULT 0',
        'ALTER TABLE tvs ADD COLUMN diagnostico_json TEXT',
        'ALTER TABLE tvs ADD COLUMN exibir_noticias INTEGER DEFAULT 1',
        'ALTER TABLE tvs ADD COLUMN exibir_clima INTEGER DEFAULT 1',
        'ALTER TABLE tvs ADD COLUMN exibir_relogio INTEGER DEFAULT 1',
        'ALTER TABLE tvs ADD COLUMN ticker_texto TEXT',
        'ALTER TABLE tvs ADD COLUMN tela_contingencia_texto TEXT',
        'ALTER TABLE tvs ADD COLUMN playlist_versao TEXT',
        'ALTER TABLE tvs ADD COLUMN volume INTEGER DEFAULT 0',
      ];
      for (const sql of tvsCols) await safeAlter(db, sql);

      // Novas colunas em Campanhas (prioridade, emergencial, contingência, agendamento, shuffle, anunciante)
      const campCols = [
        'ALTER TABLE campanhas ADD COLUMN prioridade INTEGER DEFAULT 10',
        'ALTER TABLE campanhas ADD COLUMN emergencial INTEGER DEFAULT 0',
        'ALTER TABLE campanhas ADD COLUMN contingencia INTEGER DEFAULT 0',
        "ALTER TABLE campanhas ADD COLUMN modo_reproducao TEXT DEFAULT 'sequencial'",
        'ALTER TABLE campanhas ADD COLUMN data_inicio TEXT',
        'ALTER TABLE campanhas ADD COLUMN data_fim TEXT',
        'ALTER TABLE campanhas ADD COLUMN hora_inicio TEXT',
        'ALTER TABLE campanhas ADD COLUMN hora_fim TEXT',
        'ALTER TABLE campanhas ADD COLUMN dias_semana TEXT',
        'ALTER TABLE campanhas ADD COLUMN anunciante TEXT',
      ];
      for (const sql of campCols) await safeAlter(db, sql);

      // Novas colunas em Mídias (metadados, hash, thumbnail, variantes FFmpeg, textos/HTML)
      const midiaCols = [
        'ALTER TABLE midias ADD COLUMN nome TEXT',
        'ALTER TABLE midias ADD COLUMN conteudo_texto TEXT',
        'ALTER TABLE midias ADD COLUMN tamanho_bytes INTEGER DEFAULT 0',
        'ALTER TABLE midias ADD COLUMN sha256 TEXT',
        'ALTER TABLE midias ADD COLUMN thumbnail_url TEXT',
        'ALTER TABLE midias ADD COLUMN mime_type TEXT',
        'ALTER TABLE midias ADD COLUMN largura INTEGER',
        'ALTER TABLE midias ADD COLUMN altura INTEGER',
        'ALTER TABLE midias ADD COLUMN codec_video TEXT',
        "ALTER TABLE midias ADD COLUMN status_processamento TEXT DEFAULT 'pronto'",
        'ALTER TABLE midias ADD COLUMN variantes_json TEXT',
        'ALTER TABLE midias ADD COLUMN criado_em INTEGER',
        'ALTER TABLE midias ADD COLUMN empresa_id TEXT',
      ];
      for (const sql of midiaCols) await safeAlter(db, sql);

      // Novas colunas em Relatórios (Proof-of-Play completo com deduplicação offline)
      const relCols = [
        'ALTER TABLE relatorios ADD COLUMN evento_id TEXT',
        'ALTER TABLE relatorios ADD COLUMN campanha_id TEXT',
        'ALTER TABLE relatorios ADD COLUMN empresa_id TEXT',
        'ALTER TABLE relatorios ADD COLUMN fim INTEGER',
        'ALTER TABLE relatorios ADD COLUMN concluida INTEGER DEFAULT 1',
        'ALTER TABLE relatorios ADD COLUMN erro TEXT',
      ];
      for (const sql of relCols) await safeAlter(db, sql);

      // Grupos de TVs
      await db.runAsync(`
        CREATE TABLE IF NOT EXISTS grupos_tv (
          id TEXT PRIMARY KEY,
          empresa_id TEXT REFERENCES empresas(id) ON DELETE CASCADE,
          nome TEXT NOT NULL,
          descricao TEXT,
          criado_em INTEGER
        )
      `);

      await db.runAsync(`
        CREATE TABLE IF NOT EXISTS grupo_tvs (
          grupo_id TEXT REFERENCES grupos_tv(id) ON DELETE CASCADE,
          tv_id TEXT REFERENCES tvs(id) ON DELETE CASCADE,
          PRIMARY KEY (grupo_id, tv_id)
        )
      `);

      // Pareamento inteligente (códigos temporários de 6 dígitos de uso único)
      await db.runAsync(`
        CREATE TABLE IF NOT EXISTS pairing_codes (
          code TEXT PRIMARY KEY,
          device_fingerprint TEXT,
          info_json TEXT,
          status TEXT DEFAULT 'pendente',
          tv_id TEXT,
          device_token TEXT,
          expires_at INTEGER NOT NULL,
          created_at INTEGER NOT NULL,
          claimed_at INTEGER,
          attempts INTEGER DEFAULT 0
        )
      `);

      // Comandos remotos para telas (com polling HTTP obrigatório)
      await db.runAsync(`
        CREATE TABLE IF NOT EXISTS comandos_tv (
          id TEXT PRIMARY KEY,
          tv_id TEXT NOT NULL REFERENCES tvs(id) ON DELETE CASCADE,
          tipo TEXT NOT NULL,
          payload_json TEXT,
          status TEXT DEFAULT 'pendente',
          resultado_json TEXT,
          criado_por TEXT,
          criado_em INTEGER NOT NULL,
          entregue_em INTEGER,
          concluido_em INTEGER
        )
      `);

      // Logs de auditoria
      await db.runAsync(`
        CREATE TABLE IF NOT EXISTS audit_logs (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          usuario_id TEXT,
          empresa_id TEXT,
          acao TEXT NOT NULL,
          entidade TEXT,
          entidade_id TEXT,
          detalhes_json TEXT,
          ip TEXT,
          criado_em INTEGER NOT NULL
        )
      `);

      // Configurações globais do sistema (RSS, clima, contingência, intervalos)
      await db.runAsync(`
        CREATE TABLE IF NOT EXISTS configuracoes_sistema (
          chave TEXT PRIMARY KEY,
          valor_json TEXT NOT NULL,
          atualizado_em INTEGER NOT NULL
        )
      `);

      // Fila de transcodificação FFmpeg
      await db.runAsync(`
        CREATE TABLE IF NOT EXISTS transcode_jobs (
          id TEXT PRIMARY KEY,
          midia_id TEXT NOT NULL,
          status TEXT DEFAULT 'pendente',
          perfil TEXT DEFAULT 'legado',
          progresso INTEGER DEFAULT 0,
          erro TEXT,
          criado_em INTEGER NOT NULL,
          atualizado_em INTEGER NOT NULL
        )
      `);

      // Índices de performance
      const indexes = [
        'CREATE INDEX IF NOT EXISTS idx_tvs_empresa ON tvs(empresa_id)',
        'CREATE INDEX IF NOT EXISTS idx_tvs_pin ON tvs(pin)',
        'CREATE INDEX IF NOT EXISTS idx_tvs_token ON tvs(device_token)',
        'CREATE INDEX IF NOT EXISTS idx_campanhas_empresa ON campanhas(empresa_id)',
        'CREATE INDEX IF NOT EXISTS idx_midias_campanha_ordem ON midias(campanha_id, ordem)',
        'CREATE INDEX IF NOT EXISTS idx_relatorios_tv_inicio ON relatorios(tv_id, inicio)',
        'CREATE INDEX IF NOT EXISTS idx_relatorios_campanha ON relatorios(campanha_id)',
        'CREATE INDEX IF NOT EXISTS idx_relatorios_empresa ON relatorios(empresa_id)',
        'CREATE UNIQUE INDEX IF NOT EXISTS idx_relatorios_evento ON relatorios(evento_id) WHERE evento_id IS NOT NULL',
        'CREATE INDEX IF NOT EXISTS idx_comandos_tv_status ON comandos_tv(tv_id, status)',
        'CREATE INDEX IF NOT EXISTS idx_audit_criado ON audit_logs(criado_em DESC)',
        'CREATE INDEX IF NOT EXISTS idx_pairing_expires ON pairing_codes(expires_at)',
      ];
      for (const idx of indexes) {
        await db.runAsync(idx);
      }

      // Seed de configurações padrão do sistema
      const defaultConfig = {
        rss_feeds: [
          'https://g1.globo.com/rss/g1/ce/ceara/',
          'https://g1.globo.com/rss/g1/',
        ],
        clima_cidade_padrao: 'Porteiras',
        clima_estado_padrao: 'CE',
        contingencia_titulo: 'SAmídia Digital Signage',
        contingencia_subtitulo: 'Conectando sua marca ao público',
        heartbeat_padrao: 30,
        sync_padrao: 120,
        versao_player_atual: '3.0.0',
      };
      await db.runAsync(
        `INSERT OR IGNORE INTO configuracoes_sistema (chave, valor_json, atualizado_em) VALUES ('geral', ?, ?)`,
        [JSON.stringify(defaultConfig), Date.now()]
      );
    },
  },
  {
    version: 4,
    name: '004_telas_dinamicas',
    up: async (db) => {
      await db.runAsync(`
        CREATE TABLE IF NOT EXISTS telas_dinamicas (
          id TEXT PRIMARY KEY,
          empresa_id TEXT REFERENCES empresas(id) ON DELETE CASCADE,
          nome TEXT NOT NULL,
          descricao TEXT,
          tipo TEXT NOT NULL,
          categoria TEXT DEFAULT 'Geral',
          eh_modelo INTEGER DEFAULT 0,
          compartilhado INTEGER DEFAULT 0,
          orientacao TEXT DEFAULT 'horizontal',
          duracao INTEGER DEFAULT 15,
          ativo INTEGER DEFAULT 1,
          data_inicio TEXT,
          data_fim TEXT,
          hora_inicio TEXT,
          hora_fim TEXT,
          dias_semana TEXT,
          visual_json TEXT NOT NULL,
          conteudo_json TEXT NOT NULL,
          versao INTEGER DEFAULT 1,
          criado_em INTEGER NOT NULL,
          atualizado_em INTEGER NOT NULL
        )
      `);

      await db.runAsync(`
        CREATE TABLE IF NOT EXISTS tela_dinamica_tvs (
          tela_id TEXT NOT NULL REFERENCES telas_dinamicas(id) ON DELETE CASCADE,
          tv_id TEXT NOT NULL REFERENCES tvs(id) ON DELETE CASCADE,
          PRIMARY KEY (tela_id, tv_id)
        )
      `);

      await db.runAsync(`
        CREATE TABLE IF NOT EXISTS frases_categorias (
          id TEXT PRIMARY KEY,
          empresa_id TEXT REFERENCES empresas(id) ON DELETE CASCADE,
          nome TEXT NOT NULL,
          descricao TEXT,
          compartilhada INTEGER DEFAULT 0,
          criado_em INTEGER NOT NULL
        )
      `);

      await db.runAsync(`
        CREATE TABLE IF NOT EXISTS frases (
          id TEXT PRIMARY KEY,
          categoria_id TEXT NOT NULL REFERENCES frases_categorias(id) ON DELETE CASCADE,
          empresa_id TEXT REFERENCES empresas(id) ON DELETE CASCADE,
          texto TEXT NOT NULL,
          autor TEXT,
          periodo_horario TEXT,
          data_especifica TEXT,
          compartilhada INTEGER DEFAULT 0,
          ativo INTEGER DEFAULT 1,
          ordem INTEGER DEFAULT 0,
          criado_em INTEGER NOT NULL
        )
      `);

      // Referência na tabela midias para o tipo 'dynamic_screen'
      await safeAlter(db, 'ALTER TABLE midias ADD COLUMN tela_dinamica_id TEXT');

      const indexes = [
        'CREATE INDEX IF NOT EXISTS idx_telas_din_empresa ON telas_dinamicas(empresa_id)',
        'CREATE INDEX IF NOT EXISTS idx_telas_din_tipo ON telas_dinamicas(tipo)',
        'CREATE INDEX IF NOT EXISTS idx_frases_cat ON frases(categoria_id, ativo, ordem)',
        'CREATE INDEX IF NOT EXISTS idx_frases_empresa ON frases(empresa_id)',
        'CREATE INDEX IF NOT EXISTS idx_midias_tela_din ON midias(tela_dinamica_id)',
      ];
      for (const idx of indexes) {
        await db.runAsync(idx);
      }

      // Seed inicial idempotente (Studio Sandra Nascimento + 105 frases + modelos prontos)
      const { seedDynamicScreensData } = require('../data/studioSandraSeed');
      await seedDynamicScreensData(db);
    },
  },
  {
    version: 5,
    name: '005_tv_regiao_noticias',
    up: async (db) => {
      await safeAlter(db, 'ALTER TABLE tvs ADD COLUMN regiao TEXT');
      await safeAlter(db, "ALTER TABLE tvs ADD COLUMN noticias_escopo TEXT DEFAULT 'auto'");
      await safeAlter(db, 'ALTER TABLE tvs ADD COLUMN noticias_feeds TEXT');
    },
  },
  {
    version: 6,
    name: '006_tv_escala_resolucao',
    up: async (db) => {
      await safeAlter(db, 'ALTER TABLE tvs ADD COLUMN resolucao_detectada TEXT');
      await safeAlter(db, 'ALTER TABLE tvs ADD COLUMN escala_tela INTEGER DEFAULT 100');
      await safeAlter(db, 'ALTER TABLE tvs ADD COLUMN margem_overscan INTEGER DEFAULT 0');
    },
  },
];

async function runMigrations(db) {
  await db.runAsync(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at INTEGER NOT NULL
    )
  `);

  const appliedRows = await db.allAsync('SELECT version FROM schema_migrations');
  const applied = new Set(appliedRows.map((r) => r.version));

  for (const m of migrations) {
    if (!applied.has(m.version)) {
      await m.up(db);
      await db.runAsync(
        'INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)',
        [m.version, m.name, Date.now()]
      );
      if (process.env.NODE_ENV !== 'test') {
        console.log(`📦 Migration aplicada: ${m.name}`);
      }
    }
  }
}

module.exports = { runMigrations };
