import React, { useState, useEffect } from 'react';
import {
  Sparkles,
  Plus,
  Pencil,
  Copy,
  Trash2,
  X,
  Search,
  Upload,
  Maximize2,
  ListPlus,
  BookOpen,
  Power,
  Check,
  Monitor,
  Smartphone,
} from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../api/client';
import { useAuth } from '../contexts/AuthContext';

const TIPOS = [
  { id: 'motivacional', label: 'Motivacional / Frases' },
  { id: 'comunicado', label: 'Comunicado / Avisos' },
  { id: 'aniversariantes', label: 'Aniversariantes' },
  { id: 'promocao', label: 'Produto & Promoção' },
  { id: 'informacoes', label: 'Informações / Relógio / Contagem' },
  { id: 'pagina_externa', label: 'Página Externa (URL)' },
];

const PRESETS_CORES = [
  { nome: 'Studio Sandra (Preto & Pink)', bg_cor: '#050507', bg_cor2: '#1a0613', cor_primaria: '#ec4899', cor_texto: '#ffffff', cor_secundaria: '#fbcfe8' },
  { nome: 'Corporativo Azul', bg_cor: '#0f172a', bg_cor2: '#1e3a8a', cor_primaria: '#3b82f6', cor_texto: '#ffffff', cor_secundaria: '#bfdbfe' },
  { nome: 'Oferta Laranja', bg_cor: '#09090b', bg_cor2: '#27272a', cor_primaria: '#f97316', cor_texto: '#ffffff', cor_secundaria: '#fed7aa' },
  { nome: 'Elegante Esmeralda', bg_cor: '#022c22', bg_cor2: '#064e3b', cor_primaria: '#10b981', cor_texto: '#ffffff', cor_secundaria: '#a7f3d0' },
];

const DEFAULT_VISUAL = {
  logo_url: '',
  logo_posicao: 'topo_centro',
  logo_tamanho: 96,
  bg_cor: '#050507',
  bg_cor2: '#1a0613',
  bg_gradiente: true,
  bg_imagem: '',
  bg_opacidade: 0.25,
  cor_primaria: '#ec4899',
  cor_texto: '#ffffff',
  cor_secundaria: '#fbcfe8',
  fonte: 'Montserrat, Roboto, Arial, sans-serif',
  tamanho_titulo: 42,
  tamanho_texto: 46,
  alinhamento: 'center',
  margem_seguranca: 44,
  elementos_decorativos: 'fitness_glow',
  animacao: 'fade',
  qr_url: '',
  qr_label: '',
};

const DEFAULT_CONTEUDO = {
  motivacional: {
    saudacao_automatica: true,
    saudacao_madrugada: 'Boa madrugada!',
    saudacao_manha: 'Bom dia! Bom treino!',
    saudacao_tarde: 'Boa tarde! Bom treino!',
    saudacao_noite: 'Boa noite! Bom treino!',
    titulo_fixo: 'Bom treino!',
    subtitulo: '',
    categoria_frases_id: 'cat-motivacional-academia-feminina',
    modo_frases: 'por_passagem',
    intervalo_minutos: 60,
    frase_fallback: 'Bom treino! Hoje é mais uma oportunidade de evoluir.',
  },
  comunicado: { badge: 'Comunicado', titulo: 'Aviso Importante', subtitulo: '', mensagem: '', destaque: '' },
  aniversariantes: { titulo: 'Parabéns aos Aniversariantes!', subtitulo: 'Muita saúde e alegrias!', modo: 'mes', lista: [] },
  promocao: { selo: 'OFERTA', produto: '', descricao: '', imagem_url: '', preco_original: '', preco_promocional: '', validade: '' },
  informacoes: { subtipo: 'relogio_calendario', titulo: 'Bem-vindo!', subtitulo: '', data_alvo: '', mensagem: '' },
  pagina_externa: { url_externa: '', fallback_titulo: 'Página Indisponível', fallback_mensagem: 'Não foi possível carregar este endereço.' },
};

const DIAS_OPT = [
  { v: '0', l: 'Dom' }, { v: '1', l: 'Seg' }, { v: '2', l: 'Ter' },
  { v: '3', l: 'Qua' }, { v: '4', l: 'Qui' }, { v: '5', l: 'Sex' }, { v: '6', l: 'Sáb' },
];

/* =========================
   PRÉVIA EM TEMPO REAL (16:9 ou 9:16)
========================= */
function LiveScreenPreview({ screen, sampleQuote, fullscreen = false, onCloseFullscreen }) {
  const v = { ...DEFAULT_VISUAL, ...(screen.visual || {}) };
  const c = screen.conteudo || {};
  const bg = v.bg_gradiente ? `linear-gradient(135deg, ${v.bg_cor} 0%, ${v.bg_cor2} 100%)` : v.bg_cor;
  const isVert = screen.orientacao === 'vertical';

  const getSaudacao = () => {
    if (c.saudacao_automatica === false) return c.titulo_fixo || '';
    const h = new Date().getHours();
    if (h < 5) return c.saudacao_madrugada || 'Boa madrugada!';
    if (h < 12) return c.saudacao_manha || 'Bom dia!';
    if (h < 18) return c.saudacao_tarde || 'Boa tarde!';
    return c.saudacao_noite || 'Boa noite!';
  };

  const renderContent = () => {
    if (screen.tipo === 'motivacional') {
      return (
        <div className="space-y-3 max-w-2xl mx-auto">
          <div style={{ color: v.cor_primaria, fontSize: `${Math.round(v.tamanho_titulo * (fullscreen ? 0.95 : 0.48))}px` }} className="font-extrabold uppercase tracking-wider">
            {getSaudacao()}
          </div>
          <div style={{ background: v.cor_primaria }} className="w-20 h-1 rounded mx-auto" />
          <div style={{ fontSize: `${Math.round(v.tamanho_texto * (fullscreen ? 0.95 : 0.48))}px` }} className="font-bold leading-snug">
            “{sampleQuote || c.frase_fallback || 'Bom treino! Hoje é mais uma oportunidade de evoluir.'}”
          </div>
          {c.subtitulo && <div style={{ color: v.cor_secundaria }} className="text-sm opacity-90 pt-1">{c.subtitulo}</div>}
        </div>
      );
    }

    if (screen.tipo === 'comunicado') {
      return (
        <div className="bg-slate-950/75 rounded-xl p-6 max-w-2xl mx-auto text-left" style={{ borderLeft: `6px solid ${v.cor_primaria}` }}>
          {c.badge && <span style={{ background: v.cor_primaria }} className="inline-block text-xs font-bold uppercase px-3 py-1 rounded-full text-white mb-2">{c.badge}</span>}
          <div className="text-2xl font-extrabold">{c.titulo || 'Comunicado'}</div>
          {c.subtitulo && <div style={{ color: v.cor_secundaria }} className="text-sm mt-1">{c.subtitulo}</div>}
          <div className="text-base mt-3 whitespace-pre-wrap leading-relaxed">{c.mensagem || 'Mensagem do comunicado...'}</div>
          {c.destaque && <div style={{ borderColor: v.cor_primaria, color: v.cor_secundaria }} className="mt-4 px-3 py-2 border rounded-lg text-sm font-bold">{c.destaque}</div>}
        </div>
      );
    }

    if (screen.tipo === 'aniversariantes') {
      const lista = (c.lista || []).slice(0, 4);
      return (
        <div className="space-y-3">
          <div className="text-2xl font-extrabold">🎉 {c.titulo || 'Aniversariantes'}</div>
          {c.subtitulo && <div style={{ color: v.cor_secundaria }} className="text-sm">{c.subtitulo}</div>}
          <div className="flex flex-wrap justify-center gap-3 pt-2">
            {lista.length === 0 ? (
              <div className="text-xs opacity-70">Adicione aniversariantes na aba Conteúdo.</div>
            ) : (
              lista.map((p, idx) => (
                <div key={idx} style={{ borderColor: v.cor_primaria }} className="bg-slate-950/75 border-2 rounded-xl p-3 w-36 text-center">
                  {p.foto_url ? (
                    <img src={p.foto_url} alt="" className="w-12 h-12 rounded-full object-cover mx-auto mb-2" />
                  ) : (
                    <div style={{ background: v.cor_primaria }} className="w-12 h-12 rounded-full flex items-center justify-center font-bold text-lg mx-auto mb-2 text-white">
                      {(p.nome || 'A')[0]}
                    </div>
                  )}
                  <div className="text-sm font-bold truncate">{p.nome}</div>
                  {p.cargo && <div style={{ color: v.cor_secundaria }} className="text-[11px] truncate">{p.cargo}</div>}
                  {p.data && <span style={{ background: v.cor_primaria }} className="inline-block mt-1 text-[10px] font-bold px-2 py-0.5 rounded-full text-white">🎂 {p.data}</span>}
                </div>
              ))
            )}
          </div>
        </div>
      );
    }

    if (screen.tipo === 'promocao') {
      return (
        <div className="flex items-center justify-center gap-6 max-w-2xl mx-auto text-left">
          {c.imagem_url && <img src={c.imagem_url} alt="" className="w-40 h-40 object-cover rounded-xl shadow-lg shrink-0" />}
          <div className="space-y-2">
            {c.selo && <span style={{ background: v.cor_primaria }} className="inline-block text-xs font-bold uppercase px-3 py-1 rounded-full text-white">{c.selo}</span>}
            <div className="text-2xl font-extrabold">{c.produto || 'Produto em Oferta'}</div>
            {c.descricao && <div className="text-sm opacity-90">{c.descricao}</div>}
            <div className="pt-1">
              {c.preco_original && <div className="text-sm line-through text-slate-400">De {c.preco_original}</div>}
              {c.preco_promocional && <div style={{ color: v.cor_primaria }} className="text-4xl font-black">{c.preco_promocional}</div>}
            </div>
            {c.validade && <div style={{ color: v.cor_secundaria }} className="text-xs font-semibold">{c.validade}</div>}
          </div>
        </div>
      );
    }

    if (screen.tipo === 'informacoes') {
      return (
        <div className="space-y-2">
          <div className="text-2xl font-extrabold">{c.titulo || 'Informações'}</div>
          {c.subtitulo && <div style={{ color: v.cor_secundaria }} className="text-sm">{c.subtitulo}</div>}
          <div style={{ color: v.cor_primaria }} className="text-5xl font-black py-2">
            {c.subtipo === 'contagem_regressiva' ? '12d 08h 45m' : c.subtipo === 'clima' ? '31°C ☀️' : new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
          </div>
          {c.mensagem && <div className="text-sm opacity-85">{c.mensagem}</div>}
        </div>
      );
    }

    return (
      <div className="space-y-2">
        <div className="text-xl font-bold">🌐 Página Externa</div>
        <div className="text-xs font-mono opacity-80 break-all">{c.url_externa || 'Informe uma URL https://'}</div>
      </div>
    );
  };

  const inner = (
    <div
      className="relative overflow-hidden flex items-center justify-center select-none rounded-xl border border-slate-700 shadow-2xl"
      style={{
        background: bg,
        color: v.cor_texto,
        fontFamily: v.fonte,
        aspectRatio: isVert ? '9 / 16' : '16 / 9',
        width: fullscreen ? (isVert ? 'auto' : '100%') : '100%',
        height: fullscreen ? (isVert ? '92vh' : 'auto') : 'auto',
        maxHeight: fullscreen ? '92vh' : isVert ? '460px' : '380px',
        padding: `${Math.round((v.margem_seguranca || 44) * (fullscreen ? 0.9 : 0.45))}px`,
        textAlign: v.alinhamento || 'center',
      }}
    >
      {v.bg_imagem && (
        <div
          className="absolute inset-0 bg-cover bg-center pointer-events-none"
          style={{ backgroundImage: `url(${v.bg_imagem})`, opacity: v.bg_opacidade ?? 0.25 }}
        />
      )}
      {v.elementos_decorativos !== 'nenhum' && (
        <div className="absolute top-0 left-0 right-0 h-1.5" style={{ background: v.cor_primaria }} />
      )}
      {v.elementos_decorativos === 'fitness_glow' && (
        <>
          <div className="absolute top-3 left-3 w-8 h-8 border-t-2 border-l-2" style={{ borderColor: v.cor_primaria }} />
          <div className="absolute bottom-3 right-3 w-8 h-8 border-b-2 border-r-2" style={{ borderColor: v.cor_primaria }} />
        </>
      )}
      {v.elementos_decorativos === 'moldura' && (
        <div className="absolute inset-3 border-2 rounded-lg pointer-events-none opacity-60" style={{ borderColor: v.cor_primaria }} />
      )}
      {v.logo_url && (
        <div
          className={`absolute z-10 ${
            v.logo_posicao === 'topo_esquerda'
              ? 'top-3 left-4'
              : v.logo_posicao === 'topo_direita'
              ? 'top-3 right-4'
              : v.logo_posicao === 'rodape_direita'
              ? 'bottom-3 right-4'
              : 'top-3 left-0 right-0 flex justify-center'
          }`}
        >
          <img src={v.logo_url} alt="Logo" style={{ maxHeight: `${Math.round((v.logo_tamanho || 96) * (fullscreen ? 0.95 : 0.48))}px` }} className="object-contain" />
        </div>
      )}
      <div className="relative z-10 w-full mt-6">{renderContent()}</div>
      {v.qr_url && (
        <div className="absolute bottom-3 right-3 z-10 bg-white text-slate-900 text-[9px] font-bold px-2 py-1 rounded shadow">
          QR: {v.qr_label || 'Link'}
        </div>
      )}
    </div>
  );

  if (fullscreen) {
    return (
      <div className="fixed inset-0 bg-black/95 z-[60] flex flex-col items-center justify-center p-4" onClick={onCloseFullscreen}>
        <button onClick={onCloseFullscreen} className="absolute top-4 right-4 bg-slate-800 text-white px-3 py-1.5 rounded-lg text-xs flex items-center gap-1">
          <X size={16} /> Fechar Tela Cheia
        </button>
        <div className="w-full max-w-6xl flex justify-center" onClick={(e) => e.stopPropagation()}>
          {inner}
        </div>
      </div>
    );
  }
  return inner;
}

export default function TelasDinamicas() {
  const { isSuperAdmin, usuario } = useAuth();
  const [mainTab, setMainTab] = useState('telas'); // telas | frases

  // Dados
  const [telas, setTelas] = useState([]);
  const [empresas, setEmpresas] = useState([]);
  const [tvs, setTvs] = useState([]);
  const [campanhas, setCampanhas] = useState([]);
  const [categorias, setCategorias] = useState([]);
  const [frases, setFrases] = useState([]);
  const [loading, setLoading] = useState(true);

  // Filtros Telas
  const [busca, setBusca] = useState('');
  const [filtroTipo, setFiltroTipo] = useState('');
  const [filtroStatus, setFiltroStatus] = useState('');
  const [filtroEmpresa, setFiltroEmpresa] = useState('');

  // Editor Visual
  const [editorOpen, setEditorOpen] = useState(false);
  const [editorTab, setEditorTab] = useState('geral'); // geral | conteudo | visual | agenda
  const [editingId, setEditingId] = useState(null);
  const [fullscreenPreview, setFullscreenPreview] = useState(false);
  const [form, setForm] = useState({
    nome: '',
    descricao: '',
    tipo: 'motivacional',
    categoria: 'Geral',
    empresa_id: '',
    eh_modelo: false,
    compartilhado: false,
    orientacao: 'horizontal',
    duracao: 15,
    ativo: true,
    data_inicio: '',
    data_fim: '',
    hora_inicio: '',
    hora_fim: '',
    dias_semana: '',
    tv_ids: [],
    visual: { ...DEFAULT_VISUAL },
    conteudo: { ...DEFAULT_CONTEUDO.motivacional },
  });

  // Modal Enviar para Campanha & Duplicar para Cliente
  const [sendCampModal, setSendCampModal] = useState(null);
  const [targetCampId, setTargetCampId] = useState('');
  const [cloneModal, setCloneModal] = useState(null);
  const [cloneForm, setCloneForm] = useState({ nome: '', empresa_id: '' });

  // Banco de Frases
  const [selectedCatId, setSelectedCatId] = useState('');
  const [buscaFrase, setBuscaFrase] = useState('');
  const [newCatNome, setNewCatNome] = useState('');
  const [newCatShared, setNewCatShared] = useState(false);
  const [newFrase, setNewFrase] = useState({ texto: '', autor: '', periodo_horario: '', data_especifica: '' });
  const [bulkText, setBulkText] = useState('');
  const [showBulkModal, setShowBulkModal] = useState(false);

  useEffect(() => {
    loadInitial();
  }, [isSuperAdmin]);

  useEffect(() => {
    if (selectedCatId) loadFrases(selectedCatId);
  }, [selectedCatId]);

  const loadInitial = async () => {
    try {
      setLoading(true);
      const reqs = [
        api.get('/telas-dinamicas'),
        api.get('/tv'),
        api.get('/campanha'),
        api.get('/frases/categorias'),
      ];
      if (isSuperAdmin) reqs.push(api.get('/empresa'));
      const [tdRes, tvRes, campRes, catRes, empRes] = await Promise.all(reqs);
      setTelas(tdRes.data || []);
      setTvs(tvRes.data || []);
      setCampanhas(campRes.data || []);
      const cats = catRes.data || [];
      setCategorias(cats);
      if (cats.length > 0 && !selectedCatId) setSelectedCatId(cats[0].id);
      if (empRes) setEmpresas(empRes.data || []);
    } catch {
      toast.error('Erro ao carregar Telas Dinâmicas');
    } finally {
      setLoading(false);
    }
  };

  const loadTelas = async () => {
    const res = await api.get('/telas-dinamicas');
    setTelas(res.data || []);
  };

  const loadFrases = async (catId = selectedCatId) => {
    if (!catId) return;
    const res = await api.get('/frases', { params: { categoria_id: catId, busca: buscaFrase || undefined } });
    setFrases(res.data || []);
  };

  const uploadImageAsset = async (file, onUrl) => {
    if (!file) return;
    const fd = new FormData();
    fd.append('arquivo', file);
    try {
      const res = await api.post('/telas-dinamicas/upload-asset', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      onUrl(res.data.url);
      toast.success('Imagem enviada!');
    } catch (err) {
      toast.error(err.response?.data?.erro || 'Erro no upload da imagem');
    }
  };

  const openNewScreen = (tipo = 'motivacional') => {
    setEditingId(null);
    setEditorTab('geral');
    setForm({
      nome: '',
      descricao: '',
      tipo,
      categoria: 'Geral',
      empresa_id: usuario?.empresa_id || empresas[0]?.id || '',
      eh_modelo: false,
      compartilhado: false,
      orientacao: 'horizontal',
      duracao: 15,
      ativo: true,
      data_inicio: '',
      data_fim: '',
      hora_inicio: '',
      hora_fim: '',
      dias_semana: '',
      tv_ids: [],
      visual: { ...DEFAULT_VISUAL },
      conteudo: { ...(DEFAULT_CONTEUDO[tipo] || DEFAULT_CONTEUDO.motivacional) },
    });
    setEditorOpen(true);
  };

  const openEditScreen = (t) => {
    setEditingId(t.id);
    setEditorTab('geral');
    setForm({
      nome: t.nome || '',
      descricao: t.descricao || '',
      tipo: t.tipo || 'motivacional',
      categoria: t.categoria || 'Geral',
      empresa_id: t.empresa_id || '',
      eh_modelo: Boolean(t.eh_modelo),
      compartilhado: Boolean(t.compartilhado),
      orientacao: t.orientacao || 'horizontal',
      duracao: t.duracao || 15,
      ativo: Boolean(t.ativo),
      data_inicio: t.data_inicio || '',
      data_fim: t.data_fim || '',
      hora_inicio: t.hora_inicio || '',
      hora_fim: t.hora_fim || '',
      dias_semana: t.dias_semana || '',
      tv_ids: (t.tvs || []).map((x) => x.id),
      visual: { ...DEFAULT_VISUAL, ...(t.visual || {}) },
      conteudo: { ...(DEFAULT_CONTEUDO[t.tipo] || {}), ...(t.conteudo || {}) },
    });
    setEditorOpen(true);
  };

  const handleSaveScreen = async (e) => {
    e.preventDefault();
    try {
      if (editingId) {
        await api.put(`/telas-dinamicas/${editingId}`, form);
        toast.success('Tela dinâmica atualizada! As TVs sincronizarão automaticamente.');
      } else {
        await api.post('/telas-dinamicas', form);
        toast.success('Tela dinâmica criada com sucesso!');
      }
      setEditorOpen(false);
      loadTelas();
    } catch (err) {
      toast.error(err.response?.data?.erro || 'Erro ao salvar tela dinâmica');
    }
  };

  const handleToggleAtivo = async (t) => {
    try {
      await api.put(`/telas-dinamicas/${t.id}`, { ativo: !t.ativo });
      toast.success(t.ativo ? 'Tela desativada' : 'Tela ativada');
      loadTelas();
    } catch (err) {
      toast.error(err.response?.data?.erro || 'Não foi possível alterar status');
    }
  };

  const handleDeleteScreen = async (t) => {
    if (!window.confirm(`Excluir "${t.nome}"? As referências em playlists vinculadas também serão removidas com segurança.`)) return;
    try {
      const res = await api.delete(`/telas-dinamicas/${t.id}`);
      toast.success(`Tela excluída (${res.data.referencias_removidas || 0} referência(s) removida(s) de playlists)`);
      loadTelas();
    } catch (err) {
      toast.error(err.response?.data?.erro || 'Erro ao excluir tela');
    }
  };

  const handleCloneSubmit = async (e) => {
    e.preventDefault();
    try {
      await api.post(`/telas-dinamicas/${cloneModal.id}/duplicar`, cloneForm);
      toast.success('Modelo duplicado com sucesso! Agora você pode personalizar sem afetar o original.');
      setCloneModal(null);
      loadTelas();
    } catch (err) {
      toast.error(err.response?.data?.erro || 'Erro ao duplicar');
    }
  };

  const handleSendToCampaign = async (e) => {
    e.preventDefault();
    if (!targetCampId) return toast.error('Selecione uma campanha');
    try {
      await api.post(`/telas-dinamicas/${sendCampModal.id}/campanha/${targetCampId}`, { duracao: sendCampModal.duracao });
      toast.success('Tela dinâmica adicionada à playlist da campanha!');
      setSendCampModal(null);
      loadTelas();
    } catch (err) {
      toast.error(err.response?.data?.erro || 'Erro ao adicionar à campanha');
    }
  };

  // Ações do Banco de Frases
  const handleCreateCategory = async (e) => {
    e.preventDefault();
    if (!newCatNome.trim()) return;
    try {
      const res = await api.post('/frases/categorias', { nome: newCatNome, compartilhada: newCatShared });
      toast.success('Categoria criada!');
      setNewCatNome('');
      const catsRes = await api.get('/frases/categorias');
      setCategorias(catsRes.data || []);
      setSelectedCatId(res.data.id);
    } catch (err) {
      toast.error(err.response?.data?.erro || 'Erro ao criar categoria');
    }
  };

  const handleAddSingleQuote = async (e) => {
    e.preventDefault();
    if (!newFrase.texto.trim()) return;
    try {
      await api.post('/frases', { categoria_id: selectedCatId, ...newFrase });
      toast.success('Frase cadastrada!');
      setNewFrase({ texto: '', autor: '', periodo_horario: '', data_especifica: '' });
      loadFrases();
      api.get('/frases/categorias').then((r) => setCategorias(r.data || []));
    } catch (err) {
      toast.error(err.response?.data?.erro || 'Erro ao salvar frase');
    }
  };

  const handleBulkImport = async (e) => {
    e.preventDefault();
    if (!bulkText.trim()) return;
    try {
      const res = await api.post('/frases', { categoria_id: selectedCatId, texto_lote: bulkText });
      toast.success(`${res.data.inseridas} frase(s) importada(s) com sucesso!`);
      setBulkText('');
      setShowBulkModal(false);
      loadFrases();
      api.get('/frases/categorias').then((r) => setCategorias(r.data || []));
    } catch (err) {
      toast.error(err.response?.data?.erro || 'Erro na importação em massa');
    }
  };

  const handleToggleFrase = async (f) => {
    try {
      await api.put(`/frases/${f.id}`, { ativo: !f.ativo });
      loadFrases();
    } catch (err) {
      toast.error(err.response?.data?.erro || 'Erro ao alterar frase');
    }
  };

  const handleDeleteFrase = async (id) => {
    if (!window.confirm('Excluir esta frase?')) return;
    try {
      await api.delete(`/frases/${id}`);
      loadFrases();
      api.get('/frases/categorias').then((r) => setCategorias(r.data || []));
    } catch (err) {
      toast.error(err.response?.data?.erro || 'Erro ao excluir frase');
    }
  };

  const telasFiltradas = telas.filter((t) => {
    if (busca && !(t.nome || '').toLowerCase().includes(busca.toLowerCase()) && !(t.categoria || '').toLowerCase().includes(busca.toLowerCase())) return false;
    if (filtroTipo && t.tipo !== filtroTipo) return false;
    if (filtroStatus === 'ativo' && !t.ativo) return false;
    if (filtroStatus === 'inativo' && t.ativo) return false;
    if (filtroEmpresa && t.empresa_id !== filtroEmpresa) return false;
    return true;
  });

  const sampleQuote = frases.find((f) => f.ativo)?.texto || 'Bom treino! Hoje é mais uma oportunidade de evoluir.';

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap justify-between items-center gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-100 flex items-center gap-2">
            <Sparkles className="w-7 h-7 text-pink-400" /> Telas Dinâmicas Personalizáveis
          </h1>
          <p className="text-sm text-slate-400">Crie telas interativas por cliente, modelos compartilháveis e banco de frases motivacionais</p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => setMainTab('telas')}
            className={`px-4 py-2 rounded-lg text-sm font-medium border ${mainTab === 'telas' ? 'bg-pink-600 text-white border-pink-500' : 'bg-slate-800 text-slate-300 border-slate-700'}`}
          >
            Telas & Modelos ({telas.length})
          </button>
          <button
            onClick={() => setMainTab('frases')}
            className={`px-4 py-2 rounded-lg text-sm font-medium border flex items-center gap-1.5 ${mainTab === 'frases' ? 'bg-pink-600 text-white border-pink-500' : 'bg-slate-800 text-slate-300 border-slate-700'}`}
          >
            <BookOpen size={16} /> Banco de Frases
          </button>
          {mainTab === 'telas' && (
            <button onClick={() => openNewScreen('motivacional')} className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg text-sm font-medium flex items-center gap-1.5">
              <Plus size={17} /> Nova Tela
            </button>
          )}
        </div>
      </div>

      {/* ABA 1: TELAS & MODELOS */}
      {mainTab === 'telas' && (
        <>
          <div className="flex flex-wrap gap-3">
            <div className="relative flex-1 min-w-[200px] max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Pesquisar por nome ou categoria..." className="w-full bg-slate-800 border border-slate-700 rounded-lg pl-9 pr-3 py-2 text-sm text-slate-100" />
            </div>
            <select value={filtroTipo} onChange={(e) => setFiltroTipo(e.target.value)} className="bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100">
              <option value="">Todos os tipos</option>
              {TIPOS.map((tp) => <option key={tp.id} value={tp.id}>{tp.label}</option>)}
            </select>
            <select value={filtroStatus} onChange={(e) => setFiltroStatus(e.target.value)} className="bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100">
              <option value="">Todos status</option>
              <option value="ativo">Ativas</option>
              <option value="inativo">Inativas</option>
            </select>
            {isSuperAdmin && empresas.length > 0 && (
              <select value={filtroEmpresa} onChange={(e) => setFiltroEmpresa(e.target.value)} className="bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100">
                <option value="">Todos os clientes</option>
                {empresas.map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}
              </select>
            )}
          </div>

          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5 animate-pulse">
              {[1, 2, 3].map((i) => <div key={i} className="h-64 bg-slate-800 rounded-xl border border-slate-700" />)}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
              {telasFiltradas.map((t) => {
                const v = t.visual || DEFAULT_VISUAL;
                const bg = v.bg_gradiente ? `linear-gradient(135deg, ${v.bg_cor || '#050507'}, ${v.bg_cor2 || '#1a0613'})` : v.bg_cor || '#050507';
                return (
                  <div key={t.id} className="bg-slate-800 border border-slate-700 rounded-xl overflow-hidden flex flex-col">
                    {/* Mini preview swatch */}
                    <div
                      onClick={() => openEditScreen(t)}
                      className="h-36 p-4 flex flex-col justify-between cursor-pointer relative overflow-hidden"
                      style={{ background: bg, color: v.cor_texto || '#fff' }}
                    >
                      <div className="absolute top-0 left-0 right-0 h-1" style={{ background: v.cor_primaria || '#ec4899' }} />
                      <div className="flex justify-between items-start z-10">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-black/50 text-white border border-white/15">
                          {t.tipo}
                        </span>
                        <div className="flex gap-1">
                          {t.eh_modelo && <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-pink-600 text-white">Modelo</span>}
                          <span className="px-2 py-0.5 rounded-full text-[10px] bg-black/50 text-slate-200">{t.duracao}s</span>
                        </div>
                      </div>
                      <div className="text-center z-10">
                        {v.logo_url && <img src={v.logo_url} alt="" className="h-8 mx-auto mb-1 object-contain" />}
                        <p className="font-bold text-sm truncate" style={{ color: v.cor_primaria || '#ec4899' }}>{t.nome}</p>
                        <p className="text-[11px] opacity-80 truncate">{t.descricao || t.categoria}</p>
                      </div>
                    </div>

                    <div className="p-4 flex-1 flex flex-col justify-between space-y-3">
                      <div className="flex flex-wrap gap-1.5 text-[11px]">
                        <span className={`px-2 py-0.5 rounded ${t.ativo ? 'bg-emerald-500/15 text-emerald-400' : 'bg-red-500/15 text-red-400'}`}>
                          {t.ativo ? 'Ativa' : 'Inativa'}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-slate-700 text-slate-300">
                          {t.orientacao === 'vertical' ? '9:16 Vertical' : '16:9 Horizontal'}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-slate-700 text-slate-300">
                          {t.empresa_nome || (t.compartilhado ? 'Compartilhado' : 'Global')}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-slate-700 text-slate-300">
                          {t.playlists_count || 0} playlist(s) • {t.tvs_diretas_count || 0} TV(s)
                        </span>
                      </div>

                      <div className="flex justify-between items-center pt-2 border-t border-slate-700">
                        <button
                          onClick={() => { setSendCampModal(t); setTargetCampId(campanhas[0]?.id || ''); }}
                          className="text-xs px-2.5 py-1.5 rounded-lg bg-pink-600/20 border border-pink-500/30 text-pink-300 hover:bg-pink-600/30 flex items-center gap-1"
                        >
                          <ListPlus size={14} /> + Playlist
                        </button>
                        <div className="flex gap-1">
                          <button
                            onClick={() => {
                              setCloneModal(t);
                              setCloneForm({ nome: `${t.nome} (Cópia)`, empresa_id: usuario?.empresa_id || empresas[0]?.id || '' });
                            }}
                            className="p-1.5 text-slate-400 hover:text-emerald-400 rounded hover:bg-slate-700"
                            title="Usar / Duplicar para Cliente"
                          >
                            <Copy size={16} />
                          </button>
                          <button onClick={() => openEditScreen(t)} className="p-1.5 text-slate-400 hover:text-blue-400 rounded hover:bg-slate-700" title="Editar no Editor Visual">
                            <Pencil size={16} />
                          </button>
                          <button onClick={() => handleToggleAtivo(t)} className={`p-1.5 rounded hover:bg-slate-700 ${t.ativo ? 'text-amber-400' : 'text-emerald-400'}`} title={t.ativo ? 'Desativar' : 'Ativar'}>
                            <Power size={16} />
                          </button>
                          <button onClick={() => handleDeleteScreen(t)} className="p-1.5 text-slate-400 hover:text-red-400 rounded hover:bg-slate-700" title="Excluir">
                            <Trash2 size={16} />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* ABA 2: BANCO DE FRASES */}
      {mainTab === 'frases' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Categorias */}
          <div className="bg-slate-800 border border-slate-700 rounded-xl p-4 space-y-4 h-fit">
            <h2 className="text-base font-semibold text-slate-100">Categorias de Frases</h2>
            <form onSubmit={handleCreateCategory} className="space-y-2">
              <input value={newCatNome} onChange={(e) => setNewCatNome(e.target.value)} placeholder="Nova categoria..." className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100" />
              {isSuperAdmin && (
                <label className="flex items-center gap-2 text-xs text-slate-300">
                  <input type="checkbox" checked={newCatShared} onChange={(e) => setNewCatShared(e.target.checked)} /> Biblioteca compartilhada entre clientes
                </label>
              )}
              <button type="submit" className="w-full bg-blue-600 hover:bg-blue-700 text-white py-1.5 rounded-lg text-xs font-medium">Criar Categoria</button>
            </form>
            <div className="space-y-1.5">
              {categorias.map((c) => (
                <button
                  key={c.id}
                  onClick={() => setSelectedCatId(c.id)}
                  className={`w-full text-left px-3 py-2.5 rounded-lg text-sm border transition-colors ${
                    selectedCatId === c.id ? 'bg-pink-600/20 border-pink-500/40 text-pink-200' : 'bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-700/50'
                  }`}
                >
                  <div className="font-medium truncate">{c.nome}</div>
                  <div className="text-[11px] text-slate-400">{c.frases_ativas}/{c.total_frases} ativa(s) {c.compartilhada ? '• Compartilhada' : ''}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Lista e cadastro de frases */}
          <div className="lg:col-span-2 space-y-4">
            <div className="bg-slate-800 border border-slate-700 rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap justify-between items-center gap-2">
                <h2 className="text-base font-semibold text-slate-100">Cadastrar Frases ({frases.length})</h2>
                <button onClick={() => setShowBulkModal(true)} className="bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 rounded-lg text-xs font-medium">
                  + Importação em Massa
                </button>
              </div>
              <form onSubmit={handleAddSingleQuote} className="space-y-2.5 text-sm">
                <input required value={newFrase.texto} onChange={(e) => setNewFrase({ ...newFrase, texto: e.target.value })} placeholder="Digite a frase motivacional ou mensagem..." className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-100" />
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input value={newFrase.autor} onChange={(e) => setNewFrase({ ...newFrase, autor: e.target.value })} placeholder="Autor (opcional)" className="bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-slate-100" />
                  <select value={newFrase.periodo_horario} onChange={(e) => setNewFrase({ ...newFrase, periodo_horario: e.target.value })} className="bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-slate-100">
                    <option value="">Qualquer horário</option>
                    <option value="madrugada">Madrugada (00h–04h59)</option>
                    <option value="manha">Manhã (05h–11h59)</option>
                    <option value="tarde">Tarde (12h–17h59)</option>
                    <option value="noite">Noite (18h–23h59)</option>
                  </select>
                  <input value={newFrase.data_especifica} onChange={(e) => setNewFrase({ ...newFrase, data_especifica: e.target.value })} placeholder="Data fixa (ex: 08/03)" className="bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-slate-100" />
                </div>
                <button type="submit" className="bg-pink-600 hover:bg-pink-700 text-white px-4 py-1.5 rounded-lg text-xs font-medium">Adicionar Frase</button>
              </form>
            </div>

            <div className="bg-slate-800 border border-slate-700 rounded-xl p-4 space-y-3">
              <div className="flex gap-2">
                <input value={buscaFrase} onChange={(e) => setBuscaFrase(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && loadFrases()} placeholder="Filtrar frases..." className="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-slate-100" />
                <button onClick={() => loadFrases()} className="px-3 py-1.5 bg-slate-700 text-xs text-white rounded-lg">Buscar</button>
              </div>
              <div className="space-y-2 max-h-[460px] overflow-y-auto pr-1">
                {frases.map((f, idx) => (
                  <div key={f.id} className="flex items-center justify-between gap-3 bg-slate-900 border border-slate-700/80 rounded-lg px-3 py-2 text-xs">
                    <div className="min-w-0">
                      <p className={`text-slate-100 ${!f.ativo ? 'line-through opacity-50' : ''}`}>
                        <span className="text-slate-500 mr-1.5">#{idx + 1}</span>
                        {f.texto}
                      </p>
                      <div className="flex gap-2 text-[11px] text-slate-400 mt-0.5">
                        {f.autor && <span>— {f.autor}</span>}
                        {f.periodo_horario && <span className="text-blue-400">Período: {f.periodo_horario}</span>}
                        {f.data_especifica && <span className="text-pink-400">Data: {f.data_especifica}</span>}
                      </div>
                    </div>
                    <div className="flex gap-1 shrink-0">
                      <button onClick={() => handleToggleFrase(f)} className={`p-1.5 rounded ${f.ativo ? 'text-emerald-400' : 'text-slate-500'}`} title="Ativar/Desativar"><Power size={14} /></button>
                      <button onClick={() => handleDeleteFrase(f.id)} className="p-1.5 text-slate-400 hover:text-red-400" title="Excluir"><Trash2 size={14} /></button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* EDITOR VISUAL + PRÉVIA EM TEMPO REAL */}
      {editorOpen && (
        <div className="fixed inset-0 bg-black/75 flex items-center justify-center p-3 z-50">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-6xl max-h-[94vh] flex flex-col overflow-hidden">
            <div className="flex justify-between items-center px-5 py-3.5 border-b border-slate-700 bg-slate-800">
              <h2 className="text-lg font-bold text-slate-100 flex items-center gap-2">
                <Sparkles size={18} className="text-pink-400" />
                {editingId ? 'Editor Visual — Editar Tela Dinâmica' : 'Editor Visual — Nova Tela Dinâmica'}
              </h2>
              <button onClick={() => setEditorOpen(false)} className="text-slate-400 hover:text-white"><X size={20} /></button>
            </div>

            <form onSubmit={handleSaveScreen} className="flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-12">
              {/* Controles (Esquerda) */}
              <div className="lg:col-span-6 p-4 border-r border-slate-800 space-y-4 overflow-y-auto">
                <div className="flex gap-1 bg-slate-800 p-1 rounded-lg text-xs">
                  {[['geral', '1. Geral'], ['conteudo', '2. Conteúdo'], ['visual', '3. Visual & Marca'], ['agenda', '4. Agenda & TVs']].map(([k, lbl]) => (
                    <button key={k} type="button" onClick={() => setEditorTab(k)} className={`flex-1 py-1.5 rounded font-medium ${editorTab === k ? 'bg-pink-600 text-white' : 'text-slate-400 hover:text-white'}`}>
                      {lbl}
                    </button>
                  ))}
                </div>

                {editorTab === 'geral' && (
                  <div className="space-y-3 text-sm">
                    <div>
                      <label className="block text-xs text-slate-400 mb-1">Nome da Tela *</label>
                      <input required value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} placeholder="Ex: Tela Motivacional — Studio Sandra" className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100" />
                    </div>
                    <div>
                      <label className="block text-xs text-slate-400 mb-1">Descrição</label>
                      <input value={form.descricao} onChange={(e) => setForm({ ...form, descricao: e.target.value })} className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100" />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs text-slate-400 mb-1">Tipo de Modelo</label>
                        <select
                          value={form.tipo}
                          onChange={(e) => setForm({ ...form, tipo: e.target.value, conteudo: { ...(DEFAULT_CONTEUDO[e.target.value] || {}) } })}
                          className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100"
                        >
                          {TIPOS.map((tp) => <option key={tp.id} value={tp.id}>{tp.label}</option>)}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs text-slate-400 mb-1">Categoria</label>
                        <input value={form.categoria} onChange={(e) => setForm({ ...form, categoria: e.target.value })} className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100" />
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs text-slate-400 mb-1">Orientação</label>
                        <div className="flex gap-2">
                          <button type="button" onClick={() => setForm({ ...form, orientacao: 'horizontal' })} className={`flex-1 py-2 rounded-lg text-xs border flex items-center justify-center gap-1 ${form.orientacao === 'horizontal' ? 'bg-blue-600 text-white border-blue-500' : 'bg-slate-800 text-slate-300 border-slate-700'}`}><Monitor size={14} /> 16:9</button>
                          <button type="button" onClick={() => setForm({ ...form, orientacao: 'vertical' })} className={`flex-1 py-2 rounded-lg text-xs border flex items-center justify-center gap-1 ${form.orientacao === 'vertical' ? 'bg-blue-600 text-white border-blue-500' : 'bg-slate-800 text-slate-300 border-slate-700'}`}><Smartphone size={14} /> 9:16</button>
                        </div>
                      </div>
                      <div>
                        <label className="block text-xs text-slate-400 mb-1">Duração (segundos)</label>
                        <input type="number" min={5} max={300} value={form.duracao} onChange={(e) => setForm({ ...form, duracao: Number(e.target.value) || 15 })} className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100" />
                      </div>
                    </div>
                    {isSuperAdmin && empresas.length > 0 && (
                      <div>
                        <label className="block text-xs text-slate-400 mb-1">Cliente Vinculado</label>
                        <select value={form.empresa_id} onChange={(e) => setForm({ ...form, empresa_id: e.target.value })} className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100">
                          <option value="">Global (Modelo do Sistema)</option>
                          {empresas.map((em) => <option key={em.id} value={em.id}>{em.nome}</option>)}
                        </select>
                      </div>
                    )}
                    <div className="flex flex-wrap gap-4 pt-1">
                      <label className="flex items-center gap-2 text-xs text-slate-200"><input type="checkbox" checked={form.ativo} onChange={(e) => setForm({ ...form, ativo: e.target.checked })} /> Tela Ativa</label>
                      <label className="flex items-center gap-2 text-xs text-slate-200"><input type="checkbox" checked={form.eh_modelo} onChange={(e) => setForm({ ...form, eh_modelo: e.target.checked })} /> Marcar como Modelo Reutilizável</label>
                      {isSuperAdmin && form.eh_modelo && (
                        <label className="flex items-center gap-2 text-xs text-pink-300"><input type="checkbox" checked={form.compartilhado} onChange={(e) => setForm({ ...form, compartilhado: e.target.checked })} /> Compartilhar entre clientes</label>
                      )}
                    </div>
                  </div>
                )}

                {editorTab === 'conteudo' && (
                  <div className="space-y-3 text-sm">
                    {form.tipo === 'motivacional' && (
                      <>
                        <label className="flex items-center gap-2 text-xs text-slate-200">
                          <input type="checkbox" checked={form.conteudo.saudacao_automatica !== false} onChange={(e) => setForm({ ...form, conteudo: { ...form.conteudo, saudacao_automatica: e.target.checked } })} />
                          Saudação automática por horário local (America/Fortaleza)
                        </label>
                        {form.conteudo.saudacao_automatica !== false ? (
                          <div className="grid grid-cols-2 gap-2">
                            <input value={form.conteudo.saudacao_madrugada || ''} onChange={(e) => setForm({ ...form, conteudo: { ...form.conteudo, saudacao_madrugada: e.target.value } })} placeholder="00h-04h59: Boa madrugada!" className="bg-slate-800 border border-slate-700 rounded px-2.5 py-1.5 text-xs text-slate-100" />
                            <input value={form.conteudo.saudacao_manha || ''} onChange={(e) => setForm({ ...form, conteudo: { ...form.conteudo, saudacao_manha: e.target.value } })} placeholder="05h-11h59: Bom dia!" className="bg-slate-800 border border-slate-700 rounded px-2.5 py-1.5 text-xs text-slate-100" />
                            <input value={form.conteudo.saudacao_tarde || ''} onChange={(e) => setForm({ ...form, conteudo: { ...form.conteudo, saudacao_tarde: e.target.value } })} placeholder="12h-17h59: Boa tarde!" className="bg-slate-800 border border-slate-700 rounded px-2.5 py-1.5 text-xs text-slate-100" />
                            <input value={form.conteudo.saudacao_noite || ''} onChange={(e) => setForm({ ...form, conteudo: { ...form.conteudo, saudacao_noite: e.target.value } })} placeholder="18h-23h59: Boa noite!" className="bg-slate-800 border border-slate-700 rounded px-2.5 py-1.5 text-xs text-slate-100" />
                          </div>
                        ) : (
                          <input value={form.conteudo.titulo_fixo || ''} onChange={(e) => setForm({ ...form, conteudo: { ...form.conteudo, titulo_fixo: e.target.value } })} placeholder="Título fixo (ex: Bom treino!)" className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100" />
                        )}
                        <input value={form.conteudo.subtitulo || ''} onChange={(e) => setForm({ ...form, conteudo: { ...form.conteudo, subtitulo: e.target.value } })} placeholder="Subtítulo institucional (opcional)" className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100" />
                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <label className="block text-xs text-slate-400 mb-1">Categoria de Frases</label>
                            <select value={form.conteudo.categoria_frases_id || ''} onChange={(e) => setForm({ ...form, conteudo: { ...form.conteudo, categoria_frases_id: e.target.value } })} className="w-full bg-slate-800 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-slate-100">
                              <option value="">Sem banco (usar fallback)</option>
                              {categorias.map((c) => <option key={c.id} value={c.id}>{c.nome} ({c.frases_ativas})</option>)}
                            </select>
                          </div>
                          <div>
                            <label className="block text-xs text-slate-400 mb-1">Modo de Rotação</label>
                            <select value={form.conteudo.modo_frases || 'por_passagem'} onChange={(e) => setForm({ ...form, conteudo: { ...form.conteudo, modo_frases: e.target.value } })} className="w-full bg-slate-800 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-slate-100">
                              <option value="por_passagem">Nova frase a cada passagem</option>
                              <option value="diaria">1 frase fixa por dia (consistente)</option>
                              <option value="sequencial">Ordem sequencial</option>
                              <option value="aleatoria">Aleatória (sem repetir seguida)</option>
                              <option value="intervalo">Rotação por intervalo (min)</option>
                              <option value="horario">Seleção por período do dia</option>
                            </select>
                          </div>
                        </div>
                        {form.conteudo.modo_frases === 'intervalo' && (
                          <input type="number" min={1} value={form.conteudo.intervalo_minutos || 60} onChange={(e) => setForm({ ...form, conteudo: { ...form.conteudo, intervalo_minutos: Number(e.target.value) || 60 } })} placeholder="Intervalo em minutos" className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100" />
                        )}
                        <input value={form.conteudo.frase_fallback || ''} onChange={(e) => setForm({ ...form, conteudo: { ...form.conteudo, frase_fallback: e.target.value } })} placeholder="Frase padrão de contingência" className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100" />
                      </>
                    )}

                    {form.tipo === 'comunicado' && (
                      <>
                        <input value={form.conteudo.badge || ''} onChange={(e) => setForm({ ...form, conteudo: { ...form.conteudo, badge: e.target.value } })} placeholder="Selo (ex: Aviso Importante)" className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100" />
                        <input value={form.conteudo.titulo || ''} onChange={(e) => setForm({ ...form, conteudo: { ...form.conteudo, titulo: e.target.value } })} placeholder="Título" className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100" />
                        <input value={form.conteudo.subtitulo || ''} onChange={(e) => setForm({ ...form, conteudo: { ...form.conteudo, subtitulo: e.target.value } })} placeholder="Subtítulo" className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100" />
                        <textarea rows={4} value={form.conteudo.mensagem || ''} onChange={(e) => setForm({ ...form, conteudo: { ...form.conteudo, mensagem: e.target.value } })} placeholder="Corpo do comunicado, horários, feriados ou eventos..." className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100" />
                        <input value={form.conteudo.destaque || ''} onChange={(e) => setForm({ ...form, conteudo: { ...form.conteudo, destaque: e.target.value } })} placeholder="Destaque inferior (opcional)" className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100" />
                      </>
                    )}

                    {form.tipo === 'aniversariantes' && (
                      <>
                        <input value={form.conteudo.titulo || ''} onChange={(e) => setForm({ ...form, conteudo: { ...form.conteudo, titulo: e.target.value } })} placeholder="Título" className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100" />
                        <select value={form.conteudo.modo || 'mes'} onChange={(e) => setForm({ ...form, conteudo: { ...form.conteudo, modo: e.target.value } })} className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100">
                          <option value="mes">Filtrar automaticamente aniversariantes do mês</option>
                          <option value="dia">Filtrar automaticamente aniversariantes do dia</option>
                        </select>
                        <div className="space-y-2 max-h-48 overflow-y-auto">
                          {(form.conteudo.lista || []).map((p, idx) => (
                            <div key={idx} className="grid grid-cols-12 gap-1.5 items-center bg-slate-800 p-2 rounded">
                              <input value={p.nome} onChange={(e) => { const nl = [...form.conteudo.lista]; nl[idx].nome = e.target.value; setForm({ ...form, conteudo: { ...form.conteudo, lista: nl } }); }} placeholder="Nome" className="col-span-5 bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs text-slate-100" />
                              <input value={p.data} onChange={(e) => { const nl = [...form.conteudo.lista]; nl[idx].data = e.target.value; setForm({ ...form, conteudo: { ...form.conteudo, lista: nl } }); }} placeholder="DD/MM" className="col-span-3 bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs text-slate-100" />
                              <input value={p.cargo || ''} onChange={(e) => { const nl = [...form.conteudo.lista]; nl[idx].cargo = e.target.value; setForm({ ...form, conteudo: { ...form.conteudo, lista: nl } }); }} placeholder="Cargo" className="col-span-3 bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs text-slate-100" />
                              <button type="button" onClick={() => { const nl = form.conteudo.lista.filter((_, i) => i !== idx); setForm({ ...form, conteudo: { ...form.conteudo, lista: nl } }); }} className="col-span-1 text-red-400"><X size={14} /></button>
                            </div>
                          ))}
                        </div>
                        <button type="button" onClick={() => setForm({ ...form, conteudo: { ...form.conteudo, lista: [...(form.conteudo.lista || []), { nome: '', data: '', foto_url: '', cargo: '' }] } })} className="text-xs px-3 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-blue-400">
                          + Adicionar Aniversariante
                        </button>
                      </>
                    )}

                    {form.tipo === 'promocao' && (
                      <>
                        <div className="grid grid-cols-2 gap-2">
                          <input value={form.conteudo.selo || ''} onChange={(e) => setForm({ ...form, conteudo: { ...form.conteudo, selo: e.target.value } })} placeholder="Selo (ex: OFERTA)" className="bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100" />
                          <input value={form.conteudo.validade || ''} onChange={(e) => setForm({ ...form, conteudo: { ...form.conteudo, validade: e.target.value } })} placeholder="Validade" className="bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100" />
                        </div>
                        <input value={form.conteudo.produto || ''} onChange={(e) => setForm({ ...form, conteudo: { ...form.conteudo, produto: e.target.value } })} placeholder="Nome do produto ou plano" className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100" />
                        <textarea rows={2} value={form.conteudo.descricao || ''} onChange={(e) => setForm({ ...form, conteudo: { ...form.conteudo, descricao: e.target.value } })} placeholder="Descrição" className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100" />
                        <div className="grid grid-cols-2 gap-2">
                          <input value={form.conteudo.preco_original || ''} onChange={(e) => setForm({ ...form, conteudo: { ...form.conteudo, preco_original: e.target.value } })} placeholder="De: R$ 199,00" className="bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100" />
                          <input value={form.conteudo.preco_promocional || ''} onChange={(e) => setForm({ ...form, conteudo: { ...form.conteudo, preco_promocional: e.target.value } })} placeholder="Por: R$ 149,00" className="bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100" />
                        </div>
                        <label className="inline-flex items-center gap-2 text-xs px-3 py-2 rounded-lg bg-slate-800 border border-slate-700 cursor-pointer text-blue-400">
                          <Upload size={14} /> Upload Imagem do Produto
                          <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => uploadImageAsset(e.target.files[0], (url) => setForm((f) => ({ ...f, conteudo: { ...f.conteudo, imagem_url: url } })))} />
                        </label>
                      </>
                    )}

                    {form.tipo === 'informacoes' && (
                      <>
                        <select value={form.conteudo.subtipo || 'relogio_calendario'} onChange={(e) => setForm({ ...form, conteudo: { ...form.conteudo, subtipo: e.target.value } })} className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100">
                          <option value="relogio_calendario">Relógio e Calendário</option>
                          <option value="clima">Previsão do Tempo</option>
                          <option value="contagem_regressiva">Contagem Regressiva</option>
                          <option value="comemorativa">Mensagem Comemorativa</option>
                        </select>
                        <input value={form.conteudo.titulo || ''} onChange={(e) => setForm({ ...form, conteudo: { ...form.conteudo, titulo: e.target.value } })} placeholder="Título" className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100" />
                        <input value={form.conteudo.subtitulo || ''} onChange={(e) => setForm({ ...form, conteudo: { ...form.conteudo, subtitulo: e.target.value } })} placeholder="Subtítulo" className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100" />
                        {form.conteudo.subtipo === 'contagem_regressiva' && (
                          <input type="datetime-local" value={form.conteudo.data_alvo || ''} onChange={(e) => setForm({ ...form, conteudo: { ...form.conteudo, data_alvo: e.target.value } })} className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100" />
                        )}
                        <textarea rows={2} value={form.conteudo.mensagem || ''} onChange={(e) => setForm({ ...form, conteudo: { ...form.conteudo, mensagem: e.target.value } })} placeholder="Mensagem adicional" className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100" />
                      </>
                    )}

                    {form.tipo === 'pagina_externa' && (
                      <>
                        <input value={form.conteudo.url_externa || ''} onChange={(e) => setForm({ ...form, conteudo: { ...form.conteudo, url_externa: e.target.value } })} placeholder="https://exemplo.com/painel" className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100" />
                        <input value={form.conteudo.fallback_titulo || ''} onChange={(e) => setForm({ ...form, conteudo: { ...form.conteudo, fallback_titulo: e.target.value } })} placeholder="Título fallback (caso site bloqueie iframe)" className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100" />
                        <input value={form.conteudo.fallback_mensagem || ''} onChange={(e) => setForm({ ...form, conteudo: { ...form.conteudo, fallback_mensagem: e.target.value } })} placeholder="Mensagem fallback" className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100" />
                      </>
                    )}
                  </div>
                )}

                {editorTab === 'visual' && (
                  <div className="space-y-3 text-xs">
                    <div>
                      <span className="text-slate-400 block mb-1.5">Paletas Prontas:</span>
                      <div className="flex flex-wrap gap-1.5">
                        {PRESETS_CORES.map((p) => (
                          <button
                            key={p.nome}
                            type="button"
                            onClick={() => setForm({ ...form, visual: { ...form.visual, bg_cor: p.bg_cor, bg_cor2: p.bg_cor2, cor_primaria: p.cor_primaria, cor_texto: p.cor_texto, cor_secundaria: p.cor_secundaria } })}
                            className="px-2.5 py-1 rounded-lg bg-slate-800 border border-slate-700 text-slate-200 hover:border-pink-500 flex items-center gap-1.5"
                          >
                            <span className="w-3 h-3 rounded-full" style={{ background: p.cor_primaria }} /> {p.nome}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2 items-center">
                      <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-pink-600/20 border border-pink-500/40 text-pink-300 cursor-pointer">
                        <Upload size={14} /> Upload Logomarca
                        <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => uploadImageAsset(e.target.files[0], (url) => setForm((f) => ({ ...f, visual: { ...f.visual, logo_url: url } })))} />
                      </label>
                      <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-blue-300 cursor-pointer">
                        <Upload size={14} /> Upload Fundo
                        <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => uploadImageAsset(e.target.files[0], (url) => setForm((f) => ({ ...f, visual: { ...f.visual, bg_imagem: url } })))} />
                      </label>
                      {form.visual.bg_imagem && (
                        <button type="button" onClick={() => setForm({ ...form, visual: { ...form.visual, bg_imagem: '' } })} className="text-red-400 underline">Remover Fundo</button>
                      )}
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      <label className="bg-slate-800 p-2 rounded border border-slate-700"><span className="block text-slate-400 mb-1">Fundo 1</span><input type="color" value={form.visual.bg_cor} onChange={(e) => setForm({ ...form, visual: { ...form.visual, bg_cor: e.target.value } })} className="w-full h-7 bg-transparent" /></label>
                      <label className="bg-slate-800 p-2 rounded border border-slate-700"><span className="block text-slate-400 mb-1">Fundo 2</span><input type="color" value={form.visual.bg_cor2} onChange={(e) => setForm({ ...form, visual: { ...form.visual, bg_cor2: e.target.value } })} className="w-full h-7 bg-transparent" /></label>
                      <label className="bg-slate-800 p-2 rounded border border-slate-700"><span className="block text-slate-400 mb-1">Destaque</span><input type="color" value={form.visual.cor_primaria} onChange={(e) => setForm({ ...form, visual: { ...form.visual, cor_primaria: e.target.value } })} className="w-full h-7 bg-transparent" /></label>
                      <label className="bg-slate-800 p-2 rounded border border-slate-700"><span className="block text-slate-400 mb-1">Texto</span><input type="color" value={form.visual.cor_texto} onChange={(e) => setForm({ ...form, visual: { ...form.visual, cor_texto: e.target.value } })} className="w-full h-7 bg-transparent" /></label>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <select value={form.visual.logo_posicao} onChange={(e) => setForm({ ...form, visual: { ...form.visual, logo_posicao: e.target.value } })} className="bg-slate-800 border border-slate-700 rounded px-2.5 py-1.5 text-slate-100">
                        <option value="topo_centro">Logo: Topo Centro</option>
                        <option value="topo_esquerda">Logo: Topo Esquerda</option>
                        <option value="topo_direita">Logo: Topo Direita</option>
                        <option value="rodape_direita">Logo: Rodapé Direita</option>
                      </select>
                      <select value={form.visual.elementos_decorativos} onChange={(e) => setForm({ ...form, visual: { ...form.visual, elementos_decorativos: e.target.value } })} className="bg-slate-800 border border-slate-700 rounded px-2.5 py-1.5 text-slate-100">
                        <option value="fitness_glow">Decoração: Cantos Fitness</option>
                        <option value="linhas">Decoração: Linhas Elegantes</option>
                        <option value="moldura">Decoração: Moldura</option>
                        <option value="confete">Decoração: Festivo</option>
                        <option value="nenhum">Sem decoração</option>
                      </select>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      <div><span className="text-slate-400 block">Tam. Título ({form.visual.tamanho_titulo}px)</span><input type="range" min={22} max={80} value={form.visual.tamanho_titulo} onChange={(e) => setForm({ ...form, visual: { ...form.visual, tamanho_titulo: Number(e.target.value) } })} className="w-full" /></div>
                      <div><span className="text-slate-400 block">Tam. Frase ({form.visual.tamanho_texto}px)</span><input type="range" min={18} max={76} value={form.visual.tamanho_texto} onChange={(e) => setForm({ ...form, visual: { ...form.visual, tamanho_texto: Number(e.target.value) } })} className="w-full" /></div>
                      <div><span className="text-slate-400 block">Margem ({form.visual.margem_seguranca}px)</span><input type="range" min={16} max={96} value={form.visual.margem_seguranca} onChange={(e) => setForm({ ...form, visual: { ...form.visual, margem_seguranca: Number(e.target.value) } })} className="w-full" /></div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <input value={form.visual.qr_url || ''} onChange={(e) => setForm({ ...form, visual: { ...form.visual, qr_url: e.target.value } })} placeholder="URL do QR Code (opcional)" className="bg-slate-800 border border-slate-700 rounded px-2.5 py-1.5 text-slate-100" />
                      <input value={form.visual.qr_label || ''} onChange={(e) => setForm({ ...form, visual: { ...form.visual, qr_label: e.target.value } })} placeholder="Legenda QR (ex: WhatsApp)" className="bg-slate-800 border border-slate-700 rounded px-2.5 py-1.5 text-slate-100" />
                    </div>
                  </div>
                )}

                {editorTab === 'agenda' && (
                  <div className="space-y-3 text-xs">
                    <div className="grid grid-cols-2 gap-2">
                      <div><label className="text-slate-400 block mb-1">Data Início</label><input type="date" value={form.data_inicio} onChange={(e) => setForm({ ...form, data_inicio: e.target.value })} className="w-full bg-slate-800 border border-slate-700 rounded px-2.5 py-1.5 text-slate-100" /></div>
                      <div><label className="text-slate-400 block mb-1">Data Fim</label><input type="date" value={form.data_fim} onChange={(e) => setForm({ ...form, data_fim: e.target.value })} className="w-full bg-slate-800 border border-slate-700 rounded px-2.5 py-1.5 text-slate-100" /></div>
                      <div><label className="text-slate-400 block mb-1">Hora Início</label><input type="time" value={form.hora_inicio} onChange={(e) => setForm({ ...form, hora_inicio: e.target.value })} className="w-full bg-slate-800 border border-slate-700 rounded px-2.5 py-1.5 text-slate-100" /></div>
                      <div><label className="text-slate-400 block mb-1">Hora Fim</label><input type="time" value={form.hora_fim} onChange={(e) => setForm({ ...form, hora_fim: e.target.value })} className="w-full bg-slate-800 border border-slate-700 rounded px-2.5 py-1.5 text-slate-100" /></div>
                    </div>
                    <div>
                      <span className="text-slate-400 block mb-1">Dias da Semana (vazio = todos)</span>
                      <div className="flex flex-wrap gap-1.5">
                        {DIAS_OPT.map((d) => {
                          const arr = form.dias_semana ? form.dias_semana.split(',').filter(Boolean) : [];
                          const active = arr.includes(d.v);
                          return (
                            <button
                              type="button"
                              key={d.v}
                              onClick={() => {
                                const next = active ? arr.filter((x) => x !== d.v) : [...arr, d.v];
                                setForm({ ...form, dias_semana: next.join(',') });
                              }}
                              className={`px-2.5 py-1 rounded border ${active ? 'bg-pink-600 text-white border-pink-500' : 'bg-slate-800 text-slate-400 border-slate-700'}`}
                            >
                              {d.l}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    <div>
                      <span className="text-slate-400 block mb-1">Vincular diretamente a TVs (opcional — além das playlists)</span>
                      <div className="max-h-36 overflow-y-auto space-y-1 bg-slate-800 p-2 rounded-lg border border-slate-700">
                        {tvs.map((tv) => (
                          <label key={tv.id} className="flex items-center gap-2 text-slate-200 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={form.tv_ids.includes(tv.id)}
                              onChange={(e) =>
                                setForm((f) => ({
                                  ...f,
                                  tv_ids: e.target.checked ? [...f.tv_ids, tv.id] : f.tv_ids.filter((x) => x !== tv.id),
                                }))
                              }
                            />
                            {tv.nome}
                          </label>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Prévia em Tempo Real (Direita) */}
              <div className="lg:col-span-6 p-4 bg-slate-950 flex flex-col justify-between space-y-3">
                <div className="flex justify-between items-center">
                  <span className="text-xs font-semibold uppercase text-slate-400">
                    Prévia em Tempo Real ({form.orientacao === 'vertical' ? '1080×1920 — 9:16' : '1920×1080 — 16:9'})
                  </span>
                  <button type="button" onClick={() => setFullscreenPreview(true)} className="text-xs px-2.5 py-1 rounded bg-slate-800 border border-slate-700 text-slate-200 hover:text-white flex items-center gap-1">
                    <Maximize2 size={13} /> Tela Cheia
                  </button>
                </div>
                <div className="flex-1 flex items-center justify-center">
                  <LiveScreenPreview screen={form} sampleQuote={sampleQuote} />
                </div>
                <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
                  <button type="button" onClick={() => setEditorOpen(false)} className="px-4 py-2 text-sm text-slate-300">Cancelar</button>
                  <button type="submit" className="bg-pink-600 hover:bg-pink-700 text-white px-5 py-2 rounded-lg text-sm font-semibold flex items-center gap-1.5">
                    <Check size={16} /> Salvar Tela Dinâmica
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {fullscreenPreview && <LiveScreenPreview screen={form} sampleQuote={sampleQuote} fullscreen onCloseFullscreen={() => setFullscreenPreview(false)} />}

      {/* Modal Duplicar / Clonar para Cliente */}
      {cloneModal && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center p-4 z-50">
          <div className="bg-slate-800 border border-slate-700 rounded-xl w-full max-w-md p-5 space-y-4">
            <h3 className="text-lg font-bold text-slate-100">Duplicar / Usar Modelo</h3>
            <p className="text-xs text-slate-400">Cria uma cópia independente para personalizar sem afetar o modelo original.</p>
            <form onSubmit={handleCloneSubmit} className="space-y-3 text-sm">
              <input required value={cloneForm.nome} onChange={(e) => setCloneForm({ ...cloneForm, nome: e.target.value })} placeholder="Nome da nova tela" className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-100" />
              {isSuperAdmin && empresas.length > 0 && (
                <select required value={cloneForm.empresa_id} onChange={(e) => setCloneForm({ ...cloneForm, empresa_id: e.target.value })} className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-100">
                  <option value="">Selecione o cliente destino</option>
                  {empresas.map((em) => <option key={em.id} value={em.id}>{em.nome}</option>)}
                </select>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setCloneModal(null)} className="px-4 py-2 text-slate-300">Cancelar</button>
                <button type="submit" className="bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 rounded-lg font-medium">Duplicar Agora</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Enviar para Playlist */}
      {sendCampModal && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center p-4 z-50">
          <div className="bg-slate-800 border border-slate-700 rounded-xl w-full max-w-md p-5 space-y-4">
            <h3 className="text-lg font-bold text-slate-100">Adicionar à Playlist</h3>
            <p className="text-xs text-slate-400">Escolha a campanha onde "{sendCampModal.nome}" será intercalada como <code className="text-pink-400">dynamic_screen</code>:</p>
            <form onSubmit={handleSendToCampaign} className="space-y-3 text-sm">
              <select required value={targetCampId} onChange={(e) => setTargetCampId(e.target.value)} className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-100">
                <option value="">Selecione a campanha...</option>
                {campanhas.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
              </select>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setSendCampModal(null)} className="px-4 py-2 text-slate-300">Cancelar</button>
                <button type="submit" className="bg-pink-600 hover:bg-pink-700 text-white px-4 py-2 rounded-lg font-medium">Inserir na Playlist</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Importação em Massa de Frases */}
      {showBulkModal && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center p-4 z-50">
          <div className="bg-slate-800 border border-slate-700 rounded-xl w-full max-w-lg p-5 space-y-4">
            <h3 className="text-lg font-bold text-slate-100">Importação em Massa de Frases</h3>
            <p className="text-xs text-slate-400">Cole uma frase por linha (até 500 frases de uma vez):</p>
            <form onSubmit={handleBulkImport} className="space-y-3">
              <textarea rows={10} required value={bulkText} onChange={(e) => setBulkText(e.target.value)} placeholder={'Bom treino! Hoje é dia de evoluir.\nTreine por você e para você.\n...'} className="w-full bg-slate-900 border border-slate-700 rounded-lg p-3 text-xs text-slate-100" />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setShowBulkModal(false)} className="px-4 py-2 text-sm text-slate-300">Cancelar</button>
                <button type="submit" className="bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 rounded-lg text-sm font-medium">Importar Linhas</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
