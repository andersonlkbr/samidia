import React, { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Plus,
  Pencil,
  Trash2,
  ExternalLink,
  Settings,
  Copy,
  Tv as TvIcon,
  X,
  Link2,
  Terminal,
  RefreshCw,
  ShieldOff,
  KeyRound,
  Layers,
  Search,
  Activity,
  Camera,
  RotateCw,
  Trash,
  MapPin,
  CloudSun,
  Newspaper,
} from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../api/client';
import { useAuth } from '../contexts/AuthContext';

const ESTADOS_BR = [
  { uf: 'AC', nome: 'Acre' },
  { uf: 'AL', nome: 'Alagoas' },
  { uf: 'AP', nome: 'Amapá' },
  { uf: 'AM', nome: 'Amazonas' },
  { uf: 'BA', nome: 'Bahia' },
  { uf: 'CE', nome: 'Ceará' },
  { uf: 'DF', nome: 'Distrito Federal' },
  { uf: 'ES', nome: 'Espírito Santo' },
  { uf: 'GO', nome: 'Goiás' },
  { uf: 'MA', nome: 'Maranhão' },
  { uf: 'MT', nome: 'Mato Grosso' },
  { uf: 'MS', nome: 'Mato Grosso do Sul' },
  { uf: 'MG', nome: 'Minas Gerais' },
  { uf: 'PA', nome: 'Pará' },
  { uf: 'PB', nome: 'Paraíba' },
  { uf: 'PR', nome: 'Paraná' },
  { uf: 'PE', nome: 'Pernambuco' },
  { uf: 'PI', nome: 'Piauí' },
  { uf: 'RJ', nome: 'Rio de Janeiro' },
  { uf: 'RN', nome: 'Rio Grande do Norte' },
  { uf: 'RS', nome: 'Rio Grande do Sul' },
  { uf: 'RO', nome: 'Rondônia' },
  { uf: 'RR', nome: 'Roraima' },
  { uf: 'SC', nome: 'Santa Catarina' },
  { uf: 'SP', nome: 'São Paulo' },
  { uf: 'SE', nome: 'Sergipe' },
  { uf: 'TO', nome: 'Tocantins' },
];

const ESCOPO_LABELS = {
  auto: 'Automático (Região da TV)',
  estado: 'Estado (G1 da UF)',
  cidade: 'Cidade + Estado (Local)',
  nacional: 'Nacional (Brasil)',
  personalizado: 'RSS Personalizado da TV',
};

const RESOLUCOES_OPCOES = [
  { value: '1280x720', label: '1280 × 720 — HD (Ideal TV 32")' },
  { value: '1366x768', label: '1366 × 768 — HD Wide (TV 32" / 39")' },
  { value: '1600x900', label: '1600 × 900 — HD+ (Mais margem)' },
  { value: '1920x1080', label: '1920 × 1080 — Full HD (TV 43"+)' },
  { value: '1080x1920', label: '1080 × 1920 — Vertical Full HD' },
  { value: '720x1280', label: '720 × 1280 — Vertical HD' },
  { value: 'auto', label: 'Automático (Ajuste proporcional)' },
];

const STATUS_BADGE = {
  reproduzindo: { label: 'Reproduzindo', cls: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30' },
  online: { label: 'Online', cls: 'bg-green-500/15 text-green-400 border-green-500/30' },
  sincronizando: { label: 'Sincronizando', cls: 'bg-cyan-500/15 text-cyan-400 border-cyan-500/30' },
  erro: { label: 'Com Erro', cls: 'bg-amber-500/15 text-amber-400 border-amber-500/30' },
  desatualizado: { label: 'Desatualizado', cls: 'bg-yellow-500/15 text-yellow-400 border-yellow-500/30' },
  aguardando: { label: 'Aguardando Config.', cls: 'bg-slate-600/30 text-slate-300 border-slate-500/30' },
  offline: { label: 'Offline', cls: 'bg-red-500/15 text-red-400 border-red-500/30' },
};

function formatBytes(b) {
  if (!b && b !== 0) return '-';
  const u = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(u.length - 1, Math.floor(Math.log(Math.max(1, b)) / Math.log(1024)));
  return `${(b / Math.pow(1024, i)).toFixed(1)} ${u[i]}`;
}

export default function TVs() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [tvs, setTvs] = useState([]);
  const [empresas, setEmpresas] = useState([]);
  const [campanhas, setCampanhas] = useState([]);
  const [grupos, setGrupos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busca, setBusca] = useState('');
  const [filtroStatus, setFiltroStatus] = useState('todos');
  const { isSuperAdmin, isAdmin, usuario } = useAuth();

  // Modais
  const [showFormModal, setShowFormModal] = useState(false);
  const [showConfigModal, setShowConfigModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [showPairModal, setShowPairModal] = useState(false);
  const [showMonitorModal, setShowMonitorModal] = useState(false);
  const [showGruposModal, setShowGruposModal] = useState(false);

  const [selectedTv, setSelectedTv] = useState(null);
  const [comandos, setComandos] = useState([]);
  const [sendingCmd, setSendingCmd] = useState(false);

  // Forms
  const [formData, setFormData] = useState({ nome: '', cidade: '', estado: 'CE', regiao: '', noticias_escopo: 'auto', empresa_id: '', orientacao: 'horizontal', resolucao: '1920x1080' });
  const [configData, setConfigData] = useState({});
  const [regionPreview, setRegionPreview] = useState({ loading: false, clima: null, noticias: [], error: null });
  const [pairData, setPairData] = useState({ code: '', mode: 'nova', tv_id: '', nome: '', cidade: '', estado: 'CE', regiao: '', empresa_id: '', campanha_id: '' });
  const [grupoForm, setGrupoForm] = useState({ nome: '', descricao: '', tv_ids: [] });

  useEffect(() => {
    fetchAll();
    const interval = setInterval(fetchTvsSilent, 10000);
    return () => clearInterval(interval);
  }, [isSuperAdmin, isAdmin]);

  useEffect(() => {
    const codeParam = searchParams.get('parear');
    if (codeParam) {
      setPairData((prev) => ({ ...prev, code: codeParam }));
      setShowPairModal(true);
      setSearchParams({});
    }
  }, [searchParams]);

  const fetchAll = async () => {
    try {
      setLoading(true);
      const reqs = [api.get('/tv'), api.get('/campanha'), api.get('/tv/grupos/listar')];
      if (isSuperAdmin || isAdmin) reqs.push(api.get('/empresa'));
      const [tvRes, campRes, grpRes, empRes] = await Promise.all(reqs);
      setTvs(tvRes.data || []);
      setCampanhas(campRes.data || []);
      setGrupos(grpRes.data || []);
      if (empRes) setEmpresas(empRes.data || []);
    } catch {
      toast.error('Erro ao carregar dados das telas');
    } finally {
      setLoading(false);
    }
  };

  const fetchTvsSilent = async () => {
    try {
      const res = await api.get('/tv');
      setTvs(res.data || []);
    } catch {}
  };

  const errMsg = (err, fallback) => err.response?.data?.erro || err.response?.data?.error || err.response?.data?.message || fallback;

  const handleSaveTv = async (e) => {
    e.preventDefault();
    try {
      const payload = { ...formData, empresa_id: formData.empresa_id || usuario?.empresa_id };
      if (selectedTv) {
        await api.put(`/tv/${selectedTv.id}`, payload);
        toast.success('Tela atualizada com sucesso');
      } else {
        await api.post('/tv', payload);
        toast.success('Tela criada com sucesso');
      }
      setShowFormModal(false);
      fetchTvsSilent();
    } catch (err) {
      toast.error(errMsg(err, 'Erro ao salvar tela'));
    }
  };

  const handleSaveConfig = async (e) => {
    e.preventDefault();
    try {
      await api.put(`/tv/${selectedTv.id}/config`, configData);
      toast.success('Configurações da tela salvas!');
      setShowConfigModal(false);
      fetchTvsSilent();
    } catch (err) {
      toast.error(errMsg(err, 'Erro ao salvar configurações'));
    }
  };

  const handleDelete = async () => {
    try {
      await api.delete(`/tv/${selectedTv.id}`);
      toast.success('Tela excluída com sucesso');
      setShowDeleteModal(false);
      fetchTvsSilent();
    } catch (err) {
      toast.error(errMsg(err, 'Erro ao excluir tela'));
    }
  };

  const handlePairSubmit = async (e) => {
    e.preventDefault();
    try {
      const payload =
        pairData.mode === 'existente'
          ? { code: pairData.code, tv_id: pairData.tv_id, campanha_id: pairData.campanha_id || undefined }
          : {
              code: pairData.code,
              nome: pairData.nome,
              cidade: pairData.cidade,
              estado: pairData.estado,
              regiao: pairData.regiao,
              empresa_id: pairData.empresa_id || usuario?.empresa_id,
              campanha_id: pairData.campanha_id || undefined,
            };
      const res = await api.post('/pairing/claim', payload);
      toast.success(res.data?.mensagem || 'Tela pareada com sucesso!');
      setShowPairModal(false);
      setPairData({ code: '', mode: 'nova', tv_id: '', nome: '', cidade: '', estado: 'CE', regiao: '', empresa_id: '', campanha_id: '' });
      fetchTvsSilent();
    } catch (err) {
      toast.error(errMsg(err, 'Erro ao vincular código'));
    }
  };

  const openMonitor = async (tv) => {
    setSelectedTv(tv);
    setShowMonitorModal(true);
    try {
      const res = await api.get(`/tv/${tv.id}/comandos`);
      setComandos(res.data || []);
    } catch {
      setComandos([]);
    }
  };

  const sendRemoteCommand = async (tipo, payload = null) => {
    if (!selectedTv) return;
    setSendingCmd(true);
    try {
      await api.post(`/tv/${selectedTv.id}/comando`, { tipo, payload });
      toast.success(`Comando "${tipo}" enviado para a tela!`);
      const res = await api.get(`/tv/${selectedTv.id}/comandos`);
      setComandos(res.data || []);
    } catch (err) {
      toast.error(errMsg(err, 'Erro ao enviar comando'));
    } finally {
      setSendingCmd(false);
    }
  };

  const handleRevokeToken = async () => {
    if (!selectedTv || !window.confirm('Revogar o token desconectará imediatamente a tela. Continuar?')) return;
    try {
      await api.post(`/tv/${selectedTv.id}/revogar-token`);
      toast.success('Token revogado!');
      fetchTvsSilent();
    } catch (err) {
      toast.error(errMsg(err, 'Erro ao revogar token'));
    }
  };

  const handleRegenerateToken = async () => {
    if (!selectedTv) return;
    try {
      const res = await api.post(`/tv/${selectedTv.id}/regenerar-token`);
      toast.success(`Novo PIN gerado: ${res.data.pin}`);
      fetchTvsSilent();
      setSelectedTv((prev) => ({ ...prev, pin: res.data.pin, device_token: res.data.device_token, token_revogado: 0 }));
    } catch (err) {
      toast.error(errMsg(err, 'Erro ao regenerar token'));
    }
  };

  const handleCreateGrupo = async (e) => {
    e.preventDefault();
    try {
      await api.post('/tv/grupos', grupoForm);
      toast.success('Grupo de telas criado!');
      setGrupoForm({ nome: '', descricao: '', tv_ids: [] });
      const res = await api.get('/tv/grupos/listar');
      setGrupos(res.data || []);
    } catch (err) {
      toast.error(errMsg(err, 'Erro ao criar grupo'));
    }
  };

  const handleDeleteGrupo = async (id) => {
    if (!window.confirm('Excluir este grupo de telas?')) return;
    try {
      await api.delete(`/tv/grupos/${id}`);
      toast.success('Grupo excluído');
      setGrupos((prev) => prev.filter((g) => g.id !== id));
    } catch {
      toast.error('Erro ao excluir grupo');
    }
  };

  const openConfigTv = (tv) => {
    setSelectedTv(tv);
    setRegionPreview({ loading: false, clima: null, noticias: [], error: null });
    setConfigData({
      cidade: tv.cidade || '',
      estado: tv.estado || '',
      regiao: tv.regiao || '',
      noticias_escopo: tv.noticias_escopo || 'auto',
      noticias_feeds: tv.noticias_feeds || '',
      orientacao: tv.orientacao || 'horizontal',
      resolucao: tv.resolucao || '1280x720',
      escala_tela: Number(tv.escala_tela) || 100,
      margem_overscan: Number(tv.margem_overscan) || 0,
      modo_exibicao: tv.modo_exibicao || 'cover',
      rotacao: Number(tv.rotacao) || 0,
      timezone: tv.timezone || 'America/Fortaleza',
      perfil_video: tv.perfil_video || 'padrao',
      heartbeat_interval: Number(tv.heartbeat_interval) || 30,
      sync_interval: Number(tv.sync_interval) || 120,
      noticias_frequencia: tv.noticias_frequencia ?? 2,
      clima_frequencia: tv.clima_frequencia ?? 4,
      noticias_duracao: tv.noticias_duracao ?? 10,
      clima_duracao: tv.clima_duracao ?? 9,
      exibir_noticias: tv.exibir_noticias !== 0,
      exibir_clima: tv.exibir_clima !== 0,
      exibir_relogio: tv.exibir_relogio !== 0,
      ticker_texto: tv.ticker_texto || '',
      tela_contingencia_texto: tv.tela_contingencia_texto || '',
      logo: tv.logo || '',
      volume: Number(tv.volume) || 0,
    });
    setShowConfigModal(true);
  };

  const handleTestRegion = async () => {
    setRegionPreview({ loading: true, clima: null, noticias: [], error: null });
    try {
      const qs = new URLSearchParams({
        cidade: configData.cidade || '',
        estado: configData.estado || '',
        regiao: configData.regiao || '',
        escopo: configData.noticias_escopo || 'auto',
        feeds: configData.noticias_feeds || '',
        timezone: configData.timezone || '',
        refresh: '1',
      }).toString();
      const [cRes, nRes] = await Promise.all([
        api.get(`/clima/preview/local?${qs}`).catch(() => ({ data: null })),
        api.get(`/noticias/preview/local?${qs}`).catch(() => ({ data: [] })),
      ]);
      setRegionPreview({
        loading: false,
        clima: cRes.data || null,
        noticias: Array.isArray(nRes.data) ? nRes.data.slice(0, 3) : [],
        error: !cRes.data && (!nRes.data || !nRes.data.length) ? 'Não foi possível consultar clima/notícias agora.' : null,
      });
    } catch {
      setRegionPreview({ loading: false, clima: null, noticias: [], error: 'Erro ao testar região' });
    }
  };

  const tvsFiltradas = tvs.filter((tv) => {
    const matchBusca =
      !busca ||
      (tv.nome || '').toLowerCase().includes(busca.toLowerCase()) ||
      (tv.cidade || '').toLowerCase().includes(busca.toLowerCase()) ||
      (tv.estado || '').toLowerCase().includes(busca.toLowerCase()) ||
      (tv.regiao || '').toLowerCase().includes(busca.toLowerCase()) ||
      (tv.pin || '').includes(busca);
    if (!matchBusca) return false;
    if (filtroStatus === 'todos') return true;
    if (filtroStatus === 'online') return tv.online;
    if (filtroStatus === 'offline') return !tv.online;
    return tv.status_computado === filtroStatus;
  });

  if (loading) {
    return (
      <div className="space-y-4 animate-pulse">
        <div className="h-9 w-56 bg-slate-800 rounded" />
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => <div key={i} className="h-56 bg-slate-800 rounded-xl border border-slate-700" />)}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap justify-between items-center gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-100 flex items-center gap-2">
            <TvIcon className="w-7 h-7 text-blue-500" /> Telas & Dispositivos
          </h1>
          <p className="text-sm text-slate-400">Pareamento inteligente, monitoramento em tempo real e controle remoto</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setShowGruposModal(true)}
            className="bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 rounded-lg px-3.5 py-2 text-sm flex items-center gap-2"
          >
            <Layers size={16} /> Grupos ({grupos.length})
          </button>
          <button
            onClick={() => setShowPairModal(true)}
            className="bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg px-3.5 py-2 text-sm flex items-center gap-2 font-medium"
          >
            <Link2 size={16} /> Parear por Código
          </button>
          <button
            onClick={() => {
              setSelectedTv(null);
              setFormData({ nome: '', cidade: '', estado: 'CE', regiao: '', noticias_escopo: 'auto', empresa_id: empresas[0]?.id || usuario?.empresa_id || '', orientacao: 'horizontal', resolucao: '1920x1080' });
              setShowFormModal(true);
            }}
            className="bg-blue-600 hover:bg-blue-700 text-white rounded-lg px-3.5 py-2 text-sm flex items-center gap-2 font-medium"
          >
            <Plus size={16} /> Nova Tela
          </button>
        </div>
      </div>

      {/* Filtros */}
      <div className="flex flex-wrap gap-3 items-center">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar por nome, cidade ou PIN..."
            className="w-full bg-slate-800 border border-slate-700 rounded-lg pl-9 pr-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-blue-500"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {[
            ['todos', 'Todas'],
            ['online', 'Online'],
            ['offline', 'Offline'],
            ['erro', 'Com Erro'],
            ['aguardando', 'Aguardando'],
          ].map(([k, lbl]) => (
            <button
              key={k}
              onClick={() => setFiltroStatus(k)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                filtroStatus === k
                  ? 'bg-blue-600 text-white border-blue-500'
                  : 'bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700'
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>
      </div>

      {/* Grid de TVs */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
        {tvsFiltradas.map((tv) => {
          const st = STATUS_BADGE[tv.status_computado] || (tv.online ? STATUS_BADGE.online : STATUS_BADGE.offline);
          const playerUrl = `/player.html?tv=${encodeURIComponent(tv.id)}${tv.device_token ? `&token=${encodeURIComponent(tv.device_token)}` : ''}`;
          return (
            <div key={tv.id} className="bg-slate-800 border border-slate-700 rounded-xl p-5 flex flex-col justify-between">
              <div>
                <div className="flex justify-between items-start gap-2 mb-3">
                  <div className="min-w-0">
                    <h3 className="text-base font-semibold text-slate-100 truncate">{tv.nome}</h3>
                    <p className="text-xs text-slate-400">
                      {tv.cidade || 'Sem cidade'}{tv.estado ? `/${tv.estado}` : ''}{tv.regiao ? ` (${tv.regiao})` : ''} • {tv.resolucao || '1920x1080'} • {tv.rotacao ? `${tv.rotacao}°` : tv.orientacao}
                    </p>
                  </div>
                  <span className={`shrink-0 inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${st.cls}`}>
                    {st.label}
                  </span>
                </div>

                <div className="space-y-2 mb-4 text-xs">
                  <div className="flex justify-between items-center bg-slate-900 rounded-lg px-3 py-2">
                    <span className="text-slate-400">PIN / Pareamento</span>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-blue-400 text-sm">{tv.pin || 'N/A'}</span>
                      {tv.pin && (
                        <button
                          onClick={() => { navigator.clipboard.writeText(tv.pin); toast.success('PIN copiado!'); }}
                          className="text-slate-400 hover:text-blue-400"
                          title="Copiar PIN"
                        >
                          <Copy size={14} />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-slate-400">
                    <div className="bg-slate-900/60 rounded px-2.5 py-1.5 truncate" title={tv.midia_atual || ''}>
                      Mídia: <span className="text-slate-200">{tv.midia_atual || '-'}</span>
                    </div>
                    <div className="bg-slate-900/60 rounded px-2.5 py-1.5 truncate">
                      Player: <span className="text-slate-200">{tv.versao_player || '-'}</span>
                    </div>
                  </div>

                  {tv.ultimo_erro && (
                    <div className="bg-red-500/10 border border-red-500/30 text-red-300 rounded px-2.5 py-1.5 truncate" title={tv.ultimo_erro}>
                      Erro: {tv.ultimo_erro}
                    </div>
                  )}

                  <div className="flex flex-wrap gap-1.5 pt-1">
                    <span className="px-2 py-0.5 rounded bg-slate-700/70 text-slate-300">
                      {tv.campanhas_count || 0} campanha(s)
                    </span>
                    <span className="px-2 py-0.5 rounded bg-slate-700/70 text-slate-300">
                      Perfil: {tv.perfil_video || 'padrao'}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-cyan-500/15 text-cyan-300 inline-flex items-center gap-1" title="Clima e notícias configurados pela região desta TV">
                      <MapPin size={11} /> {ESCOPO_LABELS[tv.noticias_escopo || 'auto'] || 'Região da TV'}
                    </span>
                    {tv.empresa_nome && (
                      <span className="px-2 py-0.5 rounded bg-blue-500/15 text-blue-300 truncate max-w-[140px]">
                        {tv.empresa_nome}
                      </span>
                    )}
                    {tv.token_revogado === 1 && (
                      <span className="px-2 py-0.5 rounded bg-red-500/20 text-red-400 font-semibold">
                        Token Revogado
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex justify-between items-center border-t border-slate-700 pt-3">
                <button
                  onClick={() => openMonitor(tv)}
                  className="text-xs px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-blue-400 hover:bg-slate-700 flex items-center gap-1.5"
                >
                  <Terminal size={14} /> Controle & Telemetria
                </button>
                <div className="flex gap-1">
                  <button onClick={() => openConfigTv(tv)} className="p-2 text-slate-400 hover:text-amber-400 rounded-lg hover:bg-slate-700" title="Configurações da Tela">
                    <Settings size={17} />
                  </button>
                  <button onClick={() => window.open(playerUrl, '_blank')} className="p-2 text-slate-400 hover:text-emerald-400 rounded-lg hover:bg-slate-700" title="Abrir Player Web">
                    <ExternalLink size={17} />
                  </button>
                  <button
                    onClick={() => {
                      setSelectedTv(tv);
                      setFormData({
                        nome: tv.nome,
                        cidade: tv.cidade || '',
                        estado: tv.estado || '',
                        regiao: tv.regiao || '',
                        noticias_escopo: tv.noticias_escopo || 'auto',
                        empresa_id: tv.empresa_id || '',
                        orientacao: tv.orientacao || 'horizontal',
                        resolucao: tv.resolucao || '1920x1080',
                      });
                      setShowFormModal(true);
                    }}
                    className="p-2 text-slate-400 hover:text-blue-400 rounded-lg hover:bg-slate-700"
                    title="Editar"
                  >
                    <Pencil size={17} />
                  </button>
                  <button
                    onClick={() => { setSelectedTv(tv); setShowDeleteModal(true); }}
                    className="p-2 text-slate-400 hover:text-red-400 rounded-lg hover:bg-slate-700"
                    title="Excluir"
                  >
                    <Trash2 size={17} />
                  </button>
                </div>
              </div>
            </div>
          );
        })}

        {tvsFiltradas.length === 0 && (
          <div className="col-span-full text-center py-12 bg-slate-800 border border-slate-700 rounded-xl">
            <TvIcon className="w-10 h-10 text-slate-500 mx-auto mb-3" />
            <p className="text-slate-300 font-medium">Nenhuma tela encontrada.</p>
            <p className="text-xs text-slate-400 mt-1">Cadastre uma nova tela ou use o pareamento inteligente por código de 6 dígitos.</p>
          </div>
        )}
      </div>

      {/* Modal Pareamento Inteligente */}
      {showPairModal && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center p-4 z-50">
          <div className="bg-slate-800 rounded-xl w-full max-w-md border border-slate-700 shadow-xl">
            <div className="flex justify-between items-center p-4 border-b border-slate-700">
              <h3 className="text-lg font-semibold text-slate-100 flex items-center gap-2">
                <Link2 size={18} className="text-emerald-400" /> Parear Tela por Código
              </h3>
              <button onClick={() => setShowPairModal(false)} className="text-slate-400 hover:text-white"><X size={20} /></button>
            </div>
            <form onSubmit={handlePairSubmit} className="p-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">Código exibido na TV (6 dígitos)</label>
                <input
                  required
                  maxLength={6}
                  value={pairData.code}
                  onChange={(e) => setPairData({ ...pairData, code: e.target.value.replace(/\D/g, '') })}
                  placeholder="000000"
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2.5 text-center font-mono text-2xl tracking-widest text-blue-400"
                />
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setPairData({ ...pairData, mode: 'nova' })}
                  className={`flex-1 py-2 text-xs font-medium rounded-lg border ${pairData.mode === 'nova' ? 'bg-blue-600 text-white border-blue-500' : 'bg-slate-900 text-slate-300 border-slate-700'}`}
                >
                  Criar Nova Tela
                </button>
                <button
                  type="button"
                  onClick={() => setPairData({ ...pairData, mode: 'existente' })}
                  className={`flex-1 py-2 text-xs font-medium rounded-lg border ${pairData.mode === 'existente' ? 'bg-blue-600 text-white border-blue-500' : 'bg-slate-900 text-slate-300 border-slate-700'}`}
                >
                  Vincular a Tela Existente
                </button>
              </div>
              {pairData.mode === 'existente' ? (
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">Selecionar Tela</label>
                  <select
                    required
                    value={pairData.tv_id}
                    onChange={(e) => setPairData({ ...pairData, tv_id: e.target.value })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100"
                  >
                    <option value="">Escolha...</option>
                    {tvs.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
                  </select>
                </div>
              ) : (
                <>
                  <div>
                    <label className="block text-xs font-medium text-slate-400 mb-1">Nome da Tela</label>
                    <input required value={pairData.nome} onChange={(e) => setPairData({ ...pairData, nome: e.target.value })} placeholder="Ex: TV Recepção Principal" className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100" />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <input value={pairData.cidade} onChange={(e) => setPairData({ ...pairData, cidade: e.target.value })} placeholder="Cidade (ex: Fortaleza)" className="bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100" />
                    <select value={pairData.estado} onChange={(e) => setPairData({ ...pairData, estado: e.target.value })} className="bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100">
                      <option value="">UF / Estado</option>
                      {ESTADOS_BR.map((uf) => <option key={uf.uf} value={uf.uf}>{uf.uf} — {uf.nome}</option>)}
                    </select>
                  </div>
                  <input value={pairData.regiao} onChange={(e) => setPairData({ ...pairData, regiao: e.target.value })} placeholder="Região / Bairro (opcional — ex: Cariri, Centro)" className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100" />
                </>
              )}
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">Campanha / Playlist Inicial (opcional)</label>
                <select value={pairData.campanha_id} onChange={(e) => setPairData({ ...pairData, campanha_id: e.target.value })} className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100">
                  <option value="">Nenhuma (configurar depois)</option>
                  {campanhas.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowPairModal(false)} className="px-4 py-2 text-sm text-slate-300">Cancelar</button>
                <button type="submit" className="bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg px-4 py-2 text-sm font-medium">Vincular Agora</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Telemetria & Comandos Remotos */}
      {showMonitorModal && selectedTv && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center p-4 z-50">
          <div className="bg-slate-800 rounded-xl w-full max-w-2xl border border-slate-700 shadow-xl max-h-[90vh] flex flex-col">
            <div className="flex justify-between items-center p-4 border-b border-slate-700">
              <div>
                <h3 className="text-lg font-semibold text-slate-100">{selectedTv.nome} — Controle Remoto & Telemetria</h3>
                <p className="text-xs text-slate-400">IP: {selectedTv.ip_observado || '-'} • Último ping: {selectedTv.ultimo_ping ? new Date(selectedTv.ultimo_ping).toLocaleString('pt-BR') : 'Nunca'}</p>
              </div>
              <button onClick={() => setShowMonitorModal(false)} className="text-slate-400 hover:text-white"><X size={20} /></button>
            </div>
            <div className="p-4 overflow-y-auto space-y-5">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                <div className="bg-slate-900 p-3 rounded-lg"><span className="text-slate-400 block">SO / Android</span><span className="text-slate-100 font-medium">{selectedTv.versao_android || '-'}</span></div>
                <div className="bg-slate-900 p-3 rounded-lg"><span className="text-slate-400 block">Versão Player</span><span className="text-slate-100 font-medium">{selectedTv.versao_player || '-'}</span></div>
                <div className="bg-slate-900 p-3 rounded-lg">
                  <span className="text-slate-400 block">Resolução / Orientação</span>
                  <span className="text-slate-100 font-medium">{selectedTv.resolucao} ({selectedTv.orientacao})</span>
                  {selectedTv.resolucao_detectada && (
                    <span className="text-[11px] text-slate-400 block mt-0.5">Detectada: {selectedTv.resolucao_detectada}</span>
                  )}
                </div>
                <div className="bg-slate-900 p-3 rounded-lg"><span className="text-slate-400 block">Armazenamento Livre</span><span className="text-slate-100 font-medium">{formatBytes(selectedTv.armazenamento_livre)} / {formatBytes(selectedTv.armazenamento_total)}</span></div>
                <div className="bg-slate-900 p-3 rounded-lg"><span className="text-slate-400 block">Sync / Playlist</span><span className="text-slate-100 font-medium">{selectedTv.progresso_sync ?? 100}% ({selectedTv.playlist_ativa || '-'})</span></div>
                <div className="bg-slate-900 p-3 rounded-lg"><span className="text-slate-400 block">Uptime</span><span className="text-slate-100 font-medium">{selectedTv.uptime_segundos ? `${Math.floor(selectedTv.uptime_segundos / 60)} min` : '-'}</span></div>
              </div>

              <div>
                <h4 className="text-xs font-semibold uppercase text-slate-400 mb-2">Ações Remotas (Polling HTTP)</h4>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  <button disabled={sendingCmd} onClick={() => sendRemoteCommand('atualizar_playlist')} className="px-3 py-2 rounded-lg bg-blue-600/20 border border-blue-500/30 text-blue-300 hover:bg-blue-600/30 text-xs flex items-center gap-1.5"><RefreshCw size={14} /> Atualizar Playlist</button>
                  <button disabled={sendingCmd} onClick={() => sendRemoteCommand('reiniciar_reproducao')} className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-slate-200 hover:bg-slate-700 text-xs flex items-center gap-1.5"><RotateCw size={14} /> Reiniciar Loop</button>
                  <button disabled={sendingCmd} onClick={() => sendRemoteCommand('recarregar_player')} className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-slate-200 hover:bg-slate-700 text-xs flex items-center gap-1.5"><RefreshCw size={14} /> Recarregar Player</button>
                  <button disabled={sendingCmd} onClick={() => sendRemoteCommand('limpar_cache')} className="px-3 py-2 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-300 hover:bg-amber-500/25 text-xs flex items-center gap-1.5"><Trash size={14} /> Limpar Cache</button>
                  <button disabled={sendingCmd} onClick={() => sendRemoteCommand('diagnostico')} className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-slate-200 hover:bg-slate-700 text-xs flex items-center gap-1.5"><Activity size={14} /> Pedir Diagnóstico</button>
                  <button disabled={sendingCmd} onClick={() => sendRemoteCommand('capturar_previa')} className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-slate-200 hover:bg-slate-700 text-xs flex items-center gap-1.5"><Camera size={14} /> Capturar Prévia</button>
                </div>
              </div>

              <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-700">
                <button onClick={handleRegenerateToken} className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-emerald-400 hover:bg-slate-700 flex items-center gap-1.5">
                  <KeyRound size={14} /> Regenerar Token & PIN
                </button>
                <button onClick={handleRevokeToken} className="px-3 py-1.5 rounded-lg bg-red-500/15 border border-red-500/30 text-xs text-red-400 hover:bg-red-500/25 flex items-center gap-1.5">
                  <ShieldOff size={14} /> Revogar Dispositivo
                </button>
              </div>

              <div>
                <h4 className="text-xs font-semibold uppercase text-slate-400 mb-2">Histórico de Comandos</h4>
                {comandos.length === 0 ? (
                  <p className="text-xs text-slate-400">Nenhum comando enviado para esta tela ainda.</p>
                ) : (
                  <div className="space-y-2 max-h-48 overflow-y-auto">
                    {comandos.map((c) => (
                      <div key={c.id} className="bg-slate-900 border border-slate-700 rounded-lg p-2.5 text-xs">
                        <div className="flex justify-between">
                          <span className="font-semibold text-slate-200">{c.tipo}</span>
                          <span className={`px-2 py-0.5 rounded ${c.status === 'executado' ? 'bg-emerald-500/20 text-emerald-400' : c.status === 'nao_suportado' ? 'bg-amber-500/20 text-amber-400' : 'bg-blue-500/20 text-blue-300'}`}>
                            {c.status}
                          </span>
                        </div>
                        <div className="text-slate-400 mt-1">{new Date(c.criado_em).toLocaleString('pt-BR')}</div>
                        {c.resultado?.preview_data_url && (
                          <img src={c.resultado.preview_data_url} alt="Prévia da tela" className="mt-2 rounded border border-slate-700 max-h-36" />
                        )}
                        {c.resultado?.motivo && <p className="text-amber-300 mt-1">{c.resultado.motivo}</p>}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Criar / Editar TV */}
      {showFormModal && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center p-4 z-50">
          <div className="bg-slate-800 rounded-xl w-full max-w-md border border-slate-700 shadow-xl">
            <div className="flex justify-between items-center p-4 border-b border-slate-700">
              <h3 className="text-lg font-semibold text-slate-100">{selectedTv ? 'Editar Tela' : 'Nova Tela'}</h3>
              <button onClick={() => setShowFormModal(false)} className="text-slate-400 hover:text-white"><X size={20} /></button>
            </div>
            <form onSubmit={handleSaveTv} className="p-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">Nome da Tela</label>
                <input required value={formData.nome} onChange={(e) => setFormData({ ...formData, nome: e.target.value })} className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100" placeholder="Ex: Recepção" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">Cidade (Clima & Notícias)</label>
                  <input value={formData.cidade} onChange={(e) => setFormData({ ...formData, cidade: e.target.value })} placeholder="Ex: Porteiras" className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">Estado (UF)</label>
                  <select value={formData.estado} onChange={(e) => setFormData({ ...formData, estado: e.target.value })} className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100">
                    <option value="">Selecione o estado...</option>
                    {ESTADOS_BR.map((uf) => <option key={uf.uf} value={uf.uf}>{uf.uf} — {uf.nome}</option>)}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">Região / Bairro (opcional)</label>
                  <input value={formData.regiao || ''} onChange={(e) => setFormData({ ...formData, regiao: e.target.value })} placeholder="Ex: Cariri, Centro" className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">Notícias da Região</label>
                  <select value={formData.noticias_escopo || 'auto'} onChange={(e) => setFormData({ ...formData, noticias_escopo: e.target.value })} className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100">
                    <option value="auto">Automático (UF + Cidade)</option>
                    <option value="estado">Estado (G1 da UF)</option>
                    <option value="cidade">Cidade + Estado (Local)</option>
                    <option value="nacional">Nacional (Brasil)</option>
                    <option value="personalizado">RSS Personalizado</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">Resolução da Tela</label>
                  <select value={formData.resolucao} onChange={(e) => setFormData({ ...formData, resolucao: e.target.value })} className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100">
                    {RESOLUCOES_OPCOES.map((r) => (
                      <option key={r.value} value={r.value}>{r.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">Orientação</label>
                  <select value={formData.orientacao} onChange={(e) => setFormData({ ...formData, orientacao: e.target.value })} className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100">
                    <option value="horizontal">Horizontal</option>
                    <option value="vertical">Vertical</option>
                  </select>
                </div>
              </div>
              {isSuperAdmin && empresas.length > 0 && (
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">Cliente / Empresa</label>
                  <select required value={formData.empresa_id} onChange={(e) => setFormData({ ...formData, empresa_id: e.target.value })} className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100">
                    <option value="">Selecione...</option>
                    {empresas.map((emp) => <option key={emp.id} value={emp.id}>{emp.nome}</option>)}
                  </select>
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowFormModal(false)} className="px-4 py-2 text-sm text-slate-300">Cancelar</button>
                <button type="submit" className="bg-blue-600 hover:bg-blue-700 text-white rounded-lg px-4 py-2 text-sm font-medium">Salvar</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Configurações Avançadas da Tela */}
      {showConfigModal && selectedTv && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center p-4 z-50">
          <div className="bg-slate-800 rounded-xl w-full max-w-xl border border-slate-700 shadow-xl max-h-[90vh] flex flex-col">
            <div className="flex justify-between items-center p-4 border-b border-slate-700">
              <h3 className="text-lg font-semibold text-slate-100">Configurações — {selectedTv.nome}</h3>
              <button onClick={() => setShowConfigModal(false)} className="text-slate-400 hover:text-white"><X size={20} /></button>
            </div>
            <form onSubmit={handleSaveConfig} className="p-4 overflow-y-auto space-y-4 text-sm">
              {/* Resolução, Escala e Margem (TVs 32", HD, Full HD) */}
              <div className="bg-slate-900/70 border border-blue-500/30 rounded-xl p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-xs font-semibold uppercase tracking-wide text-blue-400">
                    Resolução & Enquadramento da Tela
                  </h4>
                  {selectedTv.resolucao_detectada && (
                    <span className="text-[11px] text-slate-400">
                      Tela detectada: <b className="text-slate-200">{selectedTv.resolucao_detectada}</b>
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Resolução Virtual</label>
                    <select
                      value={configData.resolucao || '1280x720'}
                      onChange={(e) => setConfigData({ ...configData, resolucao: e.target.value })}
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-slate-100"
                    >
                      {RESOLUCOES_OPCOES.map((r) => (
                        <option key={r.value} value={r.value}>{r.label}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">
                      Zoom / Escala ({configData.escala_tela || 100}%)
                    </label>
                    <input
                      type="range"
                      min={70}
                      max={115}
                      step={1}
                      value={configData.escala_tela || 100}
                      onChange={(e) => setConfigData({ ...configData, escala_tela: Number(e.target.value) })}
                      className="w-full mt-2"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">
                      Margem de Segurança / Overscan ({configData.margem_overscan || 0}%)
                    </label>
                    <input
                      type="range"
                      min={0}
                      max={8}
                      step={1}
                      value={configData.margem_overscan || 0}
                      onChange={(e) => setConfigData({ ...configData, margem_overscan: Number(e.target.value) })}
                      className="w-full mt-2"
                    />
                  </div>
                </div>
                <p className="text-[11px] text-slate-400">
                  Para TVs de 32&quot;, recomendamos <b>1280 × 720</b> ou <b>1366 × 768</b> com margem de segurança de <b>2%</b> para evitar cortes nas bordas em Clima, Aniversariantes e Comunicados.
                </p>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Orientação</label>
                  <select value={configData.orientacao} onChange={(e) => setConfigData({ ...configData, orientacao: e.target.value })} className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-slate-100">
                    <option value="horizontal">Horizontal</option>
                    <option value="vertical">Vertical</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Rotação (Software)</label>
                  <select value={configData.rotacao} onChange={(e) => setConfigData({ ...configData, rotacao: Number(e.target.value) })} className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-slate-100">
                    <option value={0}>0° (Normal)</option>
                    <option value={90}>90° (Retrato)</option>
                    <option value={180}>180° (Invertido)</option>
                    <option value={270}>270° (Retrato Inv.)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Ajuste de Tela</label>
                  <select value={configData.modo_exibicao} onChange={(e) => setConfigData({ ...configData, modo_exibicao: e.target.value })} className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-slate-100">
                    <option value="cover">Recortar Proporcional (Cover)</option>
                    <option value="contain">Ajustar Proporcional (Contain)</option>
                    <option value="fill">Preencher Tela (Fill)</option>
                    <option value="center">Centralizar</option>
                  </select>
                </div>
              </div>

              {/* Resolução, Escala e Margem (TVs 32", HD, Full HD) */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Perfil de Vídeo</label>
                  <select value={configData.perfil_video} onChange={(e) => setConfigData({ ...configData, perfil_video: e.target.value })} className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-slate-100">
                    <option value="economico">Econômico (480p / 1GB RAM)</option>
                    <option value="legado">Legado (720p H.264 Baseline)</option>
                    <option value="padrao">Padrão (1080p)</option>
                    <option value="alta">Alta Qualidade (Original)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Fuso Horário</label>
                  <select value={configData.timezone} onChange={(e) => setConfigData({ ...configData, timezone: e.target.value })} className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-slate-100">
                    <option value="America/Fortaleza">Fortaleza / Nordeste (-03:00)</option>
                    <option value="America/Sao_Paulo">Brasília / Sudeste / Sul (-03:00)</option>
                    <option value="America/Manaus">Manaus / Amazonas (-04:00)</option>
                    <option value="America/Cuiaba">Cuiabá / Mato Grosso (-04:00)</option>
                    <option value="America/Rio_Branco">Rio Branco / Acre (-05:00)</option>
                    <option value="America/Noronha">Fernando de Noronha (-02:00)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Volume ({configData.volume}%)</label>
                  <input type="range" min={0} max={100} value={configData.volume} onChange={(e) => setConfigData({ ...configData, volume: Number(e.target.value) })} className="w-full mt-2" />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Heartbeat (s)</label>
                  <input type="number" min={10} value={configData.heartbeat_interval} onChange={(e) => setConfigData({ ...configData, heartbeat_interval: Number(e.target.value) || 30 })} className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100" />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Sync (s)</label>
                  <input type="number" min={30} value={configData.sync_interval} onChange={(e) => setConfigData({ ...configData, sync_interval: Number(e.target.value) || 120 })} className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100" />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Freq. Notícias</label>
                  <input type="number" min={0} value={configData.noticias_frequencia} onChange={(e) => setConfigData({ ...configData, noticias_frequencia: Number(e.target.value) || 0 })} className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100" />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Freq. Clima</label>
                  <input type="number" min={0} value={configData.clima_frequencia} onChange={(e) => setConfigData({ ...configData, clima_frequencia: Number(e.target.value) || 0 })} className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100" />
                </div>
              </div>

              {/* Localização, Clima & Notícias por Região */}
              <div className="bg-slate-900/70 border border-cyan-500/30 rounded-xl p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-xs font-semibold uppercase tracking-wide text-cyan-400 flex items-center gap-1.5">
                    <MapPin size={14} /> Clima & Notícias pela Região desta TV
                  </h4>
                  <button
                    type="button"
                    onClick={handleTestRegion}
                    disabled={regionPreview.loading}
                    className="text-xs px-2.5 py-1 rounded-lg bg-cyan-600/20 border border-cyan-500/40 text-cyan-300 hover:bg-cyan-600/30 disabled:opacity-50"
                  >
                    {regionPreview.loading ? 'Consultando...' : 'Testar Clima & Notícias'}
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Cidade</label>
                    <input
                      value={configData.cidade || ''}
                      onChange={(e) => setConfigData({ ...configData, cidade: e.target.value })}
                      placeholder="Ex: Porteiras"
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Estado (UF)</label>
                    <select
                      value={configData.estado || ''}
                      onChange={(e) => setConfigData({ ...configData, estado: e.target.value })}
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100"
                    >
                      <option value="">Padrão do sistema</option>
                      {ESTADOS_BR.map((uf) => (
                        <option key={uf.uf} value={uf.uf}>{uf.uf} — {uf.nome}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Região / Bairro (opc.)</label>
                    <input
                      value={configData.regiao || ''}
                      onChange={(e) => setConfigData({ ...configData, regiao: e.target.value })}
                      placeholder="Ex: Cariri, Zona Sul"
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Escopo das Notícias</label>
                    <select
                      value={configData.noticias_escopo || 'auto'}
                      onChange={(e) => setConfigData({ ...configData, noticias_escopo: e.target.value })}
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100"
                    >
                      <option value="auto">Automático (G1 do Estado + destaque da Cidade)</option>
                      <option value="estado">Apenas Estado (G1 oficial da UF)</option>
                      <option value="cidade">Cidade + Estado (Notícias locais + G1)</option>
                      <option value="nacional">Nacional (G1 Brasil)</option>
                      <option value="personalizado">Feeds RSS personalizados desta TV</option>
                    </select>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-xs text-slate-400 mb-1">Duração Notícia (s)</label>
                      <input type="number" min={5} value={configData.noticias_duracao ?? 10} onChange={(e) => setConfigData({ ...configData, noticias_duracao: Number(e.target.value) || 10 })} className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100" />
                    </div>
                    <div>
                      <label className="block text-xs text-slate-400 mb-1">Duração Clima (s)</label>
                      <input type="number" min={5} value={configData.clima_duracao ?? 9} onChange={(e) => setConfigData({ ...configData, clima_duracao: Number(e.target.value) || 9 })} className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100" />
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-xs text-slate-400 mb-1">
                    Feeds RSS Locais desta TV (opcional — 1 URL por linha; têm prioridade sobre o feed padrão)
                  </label>
                  <textarea
                    rows={2}
                    value={configData.noticias_feeds || ''}
                    onChange={(e) => setConfigData({ ...configData, noticias_feeds: e.target.value })}
                    placeholder="https://portal-local.com.br/rss"
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-mono text-slate-100"
                  />
                </div>

                {(regionPreview.clima || regionPreview.noticias.length > 0 || regionPreview.error) && (
                  <div className="bg-slate-950/80 border border-slate-700 rounded-lg p-3 space-y-2 text-xs">
                    {regionPreview.error && <p className="text-amber-400">{regionPreview.error}</p>}
                    {regionPreview.clima && (
                      <div className="flex items-center gap-2 text-emerald-300">
                        <CloudSun size={15} />
                        <span>
                          <b>{regionPreview.clima.cidade}{regionPreview.clima.estado ? `/${regionPreview.clima.estado}` : ''}</b>: {regionPreview.clima.temperatura}°C ({regionPreview.clima.descricao})
                          {regionPreview.clima.umidade !== null ? ` • Umidade ${regionPreview.clima.umidade}%` : ''}
                          {regionPreview.clima.regiao ? ` • ${regionPreview.clima.regiao}` : ''}
                        </span>
                      </div>
                    )}
                    {regionPreview.noticias.length > 0 && (
                      <div className="space-y-1 pt-1 border-t border-slate-800">
                        <div className="text-slate-400 flex items-center gap-1.5 font-medium">
                          <Newspaper size={13} /> Prévia das notícias desta região:
                        </div>
                        {regionPreview.noticias.map((n, idx) => (
                          <div key={idx} className="text-slate-200 truncate">
                            • <span className="text-cyan-400">[{n.fonte}]</span> {n.titulo}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap gap-4">
                <label className="flex items-center gap-2 text-xs text-slate-300">
                  <input type="checkbox" checked={configData.exibir_relogio} onChange={(e) => setConfigData({ ...configData, exibir_relogio: e.target.checked })} /> Exibir Relógio/Data
                </label>
                <label className="flex items-center gap-2 text-xs text-slate-300">
                  <input type="checkbox" checked={configData.exibir_clima} onChange={(e) => setConfigData({ ...configData, exibir_clima: e.target.checked })} /> Exibir Clima
                </label>
                <label className="flex items-center gap-2 text-xs text-slate-300">
                  <input type="checkbox" checked={configData.exibir_noticias} onChange={(e) => setConfigData({ ...configData, exibir_noticias: e.target.checked })} /> Exibir Notícias RSS
                </label>
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">Faixa de Informações / Ticker (opcional)</label>
                <input value={configData.ticker_texto} onChange={(e) => setConfigData({ ...configData, ticker_texto: e.target.value })} placeholder="Ex: Bem-vindo! Wi-Fi grátis disponível na recepção." className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-100" />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">URL da Logo Personalizada</label>
                  <input value={configData.logo} onChange={(e) => setConfigData({ ...configData, logo: e.target.value })} placeholder="https://... ou /uploads/..." className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-100" />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Texto de Contingência</label>
                  <input value={configData.tela_contingencia_texto} onChange={(e) => setConfigData({ ...configData, tela_contingencia_texto: e.target.value })} placeholder="Texto se playlist falhar" className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-100" />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-700">
                <button type="button" onClick={() => setShowConfigModal(false)} className="px-4 py-2 text-slate-300">Cancelar</button>
                <button type="submit" className="bg-blue-600 hover:bg-blue-700 text-white rounded-lg px-4 py-2 font-medium">Salvar Configurações</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Grupos de Telas */}
      {showGruposModal && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center p-4 z-50">
          <div className="bg-slate-800 rounded-xl w-full max-w-lg border border-slate-700 shadow-xl max-h-[85vh] flex flex-col">
            <div className="flex justify-between items-center p-4 border-b border-slate-700">
              <h3 className="text-lg font-semibold text-slate-100">Grupos de Telas</h3>
              <button onClick={() => setShowGruposModal(false)} className="text-slate-400 hover:text-white"><X size={20} /></button>
            </div>
            <div className="p-4 overflow-y-auto space-y-4">
              <form onSubmit={handleCreateGrupo} className="space-y-3 bg-slate-900/60 p-3 rounded-lg border border-slate-700">
                <input required value={grupoForm.nome} onChange={(e) => setGrupoForm({ ...grupoForm, nome: e.target.value })} placeholder="Nome do grupo (ex: Lojas Centro)" className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100" />
                <div className="max-h-32 overflow-y-auto space-y-1">
                  {tvs.map((t) => (
                    <label key={t.id} className="flex items-center gap-2 text-xs text-slate-300">
                      <input
                        type="checkbox"
                        checked={grupoForm.tv_ids.includes(t.id)}
                        onChange={(e) =>
                          setGrupoForm((prev) => ({
                            ...prev,
                            tv_ids: e.target.checked ? [...prev.tv_ids, t.id] : prev.tv_ids.filter((id) => id !== t.id),
                          }))
                        }
                      />
                      {t.nome}
                    </label>
                  ))}
                </div>
                <button type="submit" className="bg-blue-600 hover:bg-blue-700 text-white px-3 py-1.5 rounded-lg text-xs font-medium">Criar Grupo</button>
              </form>
              <div className="space-y-2">
                {grupos.map((g) => (
                  <div key={g.id} className="flex justify-between items-center bg-slate-900 p-3 rounded-lg border border-slate-700">
                    <div>
                      <p className="text-sm font-medium text-slate-100">{g.nome}</p>
                      <p className="text-xs text-slate-400">{g.total_tvs || 0} tela(s)</p>
                    </div>
                    <button onClick={() => handleDeleteGrupo(g.id)} className="p-1.5 text-slate-400 hover:text-red-400"><Trash2 size={16} /></button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Excluir TV */}
      {showDeleteModal && selectedTv && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center p-4 z-50">
          <div className="bg-slate-800 rounded-xl w-full max-w-sm border border-slate-700 p-6 text-center">
            <Trash2 className="w-10 h-10 text-red-500 mx-auto mb-3" />
            <h3 className="text-lg font-bold text-slate-100 mb-2">Excluir Tela?</h3>
            <p className="text-sm text-slate-400 mb-5">Deseja realmente excluir "{selectedTv.nome}"? Esta ação não pode ser desfeita.</p>
            <div className="flex justify-center gap-3">
              <button onClick={() => setShowDeleteModal(false)} className="px-4 py-2 text-sm text-slate-300">Cancelar</button>
              <button onClick={handleDelete} className="bg-red-600 hover:bg-red-700 text-white rounded-lg px-4 py-2 text-sm font-medium">Excluir</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
