/**
 * Mapeamento completo dos 27 estados brasileiros (UFs) para
 * Clima (geocodificação sem ambiguidade + fuso horário) e
 * Notícias Regionais (feeds oficiais G1 por estado).
 */

const ESTADOS_BRASIL = {
  AC: { uf: 'AC', nome: 'Acre', capital: 'Rio Branco', regiao: 'Norte', timezone: 'America/Rio_Branco', g1_rss: 'https://g1.globo.com/rss/g1/ac/acre/' },
  AL: { uf: 'AL', nome: 'Alagoas', capital: 'Maceió', regiao: 'Nordeste', timezone: 'America/Maceio', g1_rss: 'https://g1.globo.com/rss/g1/al/alagoas/' },
  AP: { uf: 'AP', nome: 'Amapá', capital: 'Macapá', regiao: 'Norte', timezone: 'America/Belem', g1_rss: 'https://g1.globo.com/rss/g1/ap/amapa/' },
  AM: { uf: 'AM', nome: 'Amazonas', capital: 'Manaus', regiao: 'Norte', timezone: 'America/Manaus', g1_rss: 'https://g1.globo.com/rss/g1/am/amazonas/' },
  BA: { uf: 'BA', nome: 'Bahia', capital: 'Salvador', regiao: 'Nordeste', timezone: 'America/Bahia', g1_rss: 'https://g1.globo.com/rss/g1/ba/bahia/' },
  CE: { uf: 'CE', nome: 'Ceará', capital: 'Fortaleza', regiao: 'Nordeste', timezone: 'America/Fortaleza', g1_rss: 'https://g1.globo.com/rss/g1/ce/ceara/' },
  DF: { uf: 'DF', nome: 'Distrito Federal', capital: 'Brasília', regiao: 'Centro-Oeste', timezone: 'America/Sao_Paulo', g1_rss: 'https://g1.globo.com/rss/g1/df/distrito-federal/' },
  ES: { uf: 'ES', nome: 'Espírito Santo', capital: 'Vitória', regiao: 'Sudeste', timezone: 'America/Sao_Paulo', g1_rss: 'https://g1.globo.com/rss/g1/es/espirito-santo/' },
  GO: { uf: 'GO', nome: 'Goiás', capital: 'Goiânia', regiao: 'Centro-Oeste', timezone: 'America/Sao_Paulo', g1_rss: 'https://g1.globo.com/rss/g1/go/goias/' },
  MA: { uf: 'MA', nome: 'Maranhão', capital: 'São Luís', regiao: 'Nordeste', timezone: 'America/Fortaleza', g1_rss: 'https://g1.globo.com/rss/g1/ma/maranhao/' },
  MT: { uf: 'MT', nome: 'Mato Grosso', capital: 'Cuiabá', regiao: 'Centro-Oeste', timezone: 'America/Cuiaba', g1_rss: 'https://g1.globo.com/rss/g1/mt/mato-grosso/' },
  MS: { uf: 'MS', nome: 'Mato Grosso do Sul', capital: 'Campo Grande', regiao: 'Centro-Oeste', timezone: 'America/Campo_Grande', g1_rss: 'https://g1.globo.com/rss/g1/ms/mato-grosso-do-sul/' },
  MG: { uf: 'MG', nome: 'Minas Gerais', capital: 'Belo Horizonte', regiao: 'Sudeste', timezone: 'America/Sao_Paulo', g1_rss: 'https://g1.globo.com/rss/g1/mg/minas-gerais/' },
  PA: { uf: 'PA', nome: 'Pará', capital: 'Belém', regiao: 'Norte', timezone: 'America/Belem', g1_rss: 'https://g1.globo.com/rss/g1/pa/para/' },
  PB: { uf: 'PB', nome: 'Paraíba', capital: 'João Pessoa', regiao: 'Nordeste', timezone: 'America/Fortaleza', g1_rss: 'https://g1.globo.com/rss/g1/pb/paraiba/' },
  PR: { uf: 'PR', nome: 'Paraná', capital: 'Curitiba', regiao: 'Sul', timezone: 'America/Sao_Paulo', g1_rss: 'https://g1.globo.com/rss/g1/pr/parana/' },
  PE: { uf: 'PE', nome: 'Pernambuco', capital: 'Recife', regiao: 'Nordeste', timezone: 'America/Recife', g1_rss: 'https://g1.globo.com/rss/g1/pe/pernambuco/' },
  PI: { uf: 'PI', nome: 'Piauí', capital: 'Teresina', regiao: 'Nordeste', timezone: 'America/Fortaleza', g1_rss: 'https://g1.globo.com/rss/g1/pi/piaui/' },
  RJ: { uf: 'RJ', nome: 'Rio de Janeiro', capital: 'Rio de Janeiro', regiao: 'Sudeste', timezone: 'America/Sao_Paulo', g1_rss: 'https://g1.globo.com/rss/g1/rj/rio-de-janeiro/' },
  RN: { uf: 'RN', nome: 'Rio Grande do Norte', capital: 'Natal', regiao: 'Nordeste', timezone: 'America/Fortaleza', g1_rss: 'https://g1.globo.com/rss/g1/rn/rio-grande-do-norte/' },
  RS: { uf: 'RS', nome: 'Rio Grande do Sul', capital: 'Porto Alegre', regiao: 'Sul', timezone: 'America/Sao_Paulo', g1_rss: 'https://g1.globo.com/rss/g1/rs/rio-grande-do-sul/' },
  RO: { uf: 'RO', nome: 'Rondônia', capital: 'Porto Velho', regiao: 'Norte', timezone: 'America/Porto_Velho', g1_rss: 'https://g1.globo.com/rss/g1/ro/rondonia/' },
  RR: { uf: 'RR', nome: 'Roraima', capital: 'Boa Vista', regiao: 'Norte', timezone: 'America/Boa_Vista', g1_rss: 'https://g1.globo.com/rss/g1/rr/roraima/' },
  SC: { uf: 'SC', nome: 'Santa Catarina', capital: 'Florianópolis', regiao: 'Sul', timezone: 'America/Sao_Paulo', g1_rss: 'https://g1.globo.com/rss/g1/sc/santa-catarina/' },
  SP: { uf: 'SP', nome: 'São Paulo', capital: 'São Paulo', regiao: 'Sudeste', timezone: 'America/Sao_Paulo', g1_rss: 'https://g1.globo.com/rss/g1/sp/sao-paulo/' },
  SE: { uf: 'SE', nome: 'Sergipe', capital: 'Aracaju', regiao: 'Nordeste', timezone: 'America/Maceio', g1_rss: 'https://g1.globo.com/rss/g1/se/sergipe/' },
  TO: { uf: 'TO', nome: 'Tocantins', capital: 'Palmas', regiao: 'Norte', timezone: 'America/Araguaina', g1_rss: 'https://g1.globo.com/rss/g1/to/tocantins/' },
};

const G1_NACIONAL_RSS = 'https://g1.globo.com/rss/g1/';
const UOL_BRASIL_RSS = 'https://rss.home.uol.com.br/index.xml';
const TERRA_BRASIL_RSS = 'https://www.terra.com.br/noticias/rss.xml';

function normalizeText(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function getEstadoInfo(ufOrName) {
  if (!ufOrName) return null;
  const raw = String(ufOrName).trim();
  const upper = raw.toUpperCase();
  if (ESTADOS_BRASIL[upper]) return ESTADOS_BRASIL[upper];

  const norm = normalizeText(raw);
  for (const uf of Object.keys(ESTADOS_BRASIL)) {
    if (normalizeText(ESTADOS_BRASIL[uf].nome) === norm) {
      return ESTADOS_BRASIL[uf];
    }
  }
  return null;
}

function getDefaultTimezoneForUf(uf) {
  const info = getEstadoInfo(uf);
  return info ? info.timezone : 'America/Fortaleza';
}

function listarEstados() {
  return Object.values(ESTADOS_BRASIL).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}

module.exports = {
  ESTADOS_BRASIL,
  G1_NACIONAL_RSS,
  UOL_BRASIL_RSS,
  TERRA_BRASIL_RSS,
  normalizeText,
  getEstadoInfo,
  getDefaultTimezoneForUf,
  listarEstados,
};
