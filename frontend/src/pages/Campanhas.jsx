import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Edit, Trash2, Eye, Copy, AlertOctagon, ShieldAlert, Shuffle, ListOrdered, Search, Megaphone, X } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../api/client';
import { useAuth } from '../contexts/AuthContext';

const INITIAL_FORM = {
  nome: '',
  descricao: '',
  anunciante: '',
  empresa_id: '',
  ativo: true,
  prioridade: 10,
  emergencial: false,
  contingencia: false,
  modo_reproducao: 'sequencial',
  data_inicio: '',
  data_fim: '',
  hora_inicio: '',
  hora_fim: '',
  dias_semana: '',
};

export default function Campanhas() {
  const [campanhas, setCampanhas] = useState([]);
  const [loading, setLoading] = useState(true);
  const [empresas, setEmpresas] = useState([]);
  const [busca, setBusca] = useState('');

  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState(null);
  const [formData, setFormData] = useState(INITIAL_FORM);

  const navigate = useNavigate();
  const { isSuperAdmin, usuario } = useAuth();

  useEffect(() => {
    fetchCampanhas();
    if (isSuperAdmin) api.get('/empresa').then((r) => setEmpresas(r.data || [])).catch(() => {});
  }, [isSuperAdmin]);

  const fetchCampanhas = async () => {
    try {
      setLoading(true);
      const res = await api.get('/campanha');
      setCampanhas(res.data || []);
    } catch {
      toast.error('Erro ao carregar campanhas');
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    try {
      const payload = { ...formData, empresa_id: formData.empresa_id || usuario?.empresa_id };
      if (editing) {
        await api.put(`/campanha/${editing.id}`, payload);
        toast.success('Campanha atualizada!');
      } else {
        await api.post('/campanha', payload);
        toast.success('Campanha criada!');
      }
      setShowModal(false);
      fetchCampanhas();
    } catch (err) {
      toast.error(err.response?.data?.erro || 'Erro ao salvar campanha');
    }
  };

  const handleDuplicate = async (camp) => {
    try {
      await api.post(`/campanha/${camp.id}/duplicar`, { nome: `${camp.nome} (Cópia)` });
      toast.success('Campanha duplicada com suas mídias!');
      fetchCampanhas();
    } catch {
      toast.error('Erro ao duplicar campanha');
    }
  };

  const handleDelete = async (camp) => {
    if (!window.confirm(`Excluir a campanha "${camp.nome}" e suas mídias vinculadas?`)) return;
    try {
      await api.delete(`/campanha/${camp.id}`);
      toast.success('Campanha excluída');
      fetchCampanhas();
    } catch {
      toast.error('Erro ao excluir campanha');
    }
  };

  const openNew = () => {
    setEditing(null);
    setFormData({ ...INITIAL_FORM, empresa_id: empresas[0]?.id || usuario?.empresa_id || '' });
    setShowModal(true);
  };

  const openEdit = (c) => {
    setEditing(c);
    setFormData({
      nome: c.nome || '',
      descricao: c.descricao || '',
      anunciante: c.anunciante || '',
      empresa_id: c.empresa_id || '',
      ativo: Boolean(c.ativo),
      prioridade: c.prioridade ?? 10,
      emergencial: Boolean(c.emergencial),
      contingencia: Boolean(c.contingencia),
      modo_reproducao: c.modo_reproducao || 'sequencial',
      data_inicio: c.data_inicio || '',
      data_fim: c.data_fim || '',
      hora_inicio: c.hora_inicio || '',
      hora_fim: c.hora_fim || '',
      dias_semana: c.dias_semana || '',
    });
    setShowModal(true);
  };

  const filtradas = campanhas.filter(
    (c) =>
      !busca ||
      (c.nome || '').toLowerCase().includes(busca.toLowerCase()) ||
      (c.anunciante || '').toLowerCase().includes(busca.toLowerCase())
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap justify-between items-center gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-100 flex items-center gap-2">
            <Megaphone className="w-7 h-7 text-orange-400" /> Campanhas & Playlists
          </h1>
          <p className="text-sm text-slate-400">Gerencie prioridades, agendamentos, campanhas emergenciais e contingência</p>
        </div>
        <button onClick={openNew} className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg text-sm font-medium">
          <Plus size={18} /> Nova Campanha
        </button>
      </div>

      <div className="relative max-w-md">
        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          placeholder="Buscar por nome ou anunciante..."
          className="w-full bg-slate-800 border border-slate-700 rounded-lg pl-9 pr-3 py-2 text-sm text-slate-100"
        />
      </div>

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 animate-pulse">
          {[1, 2, 3].map((i) => <div key={i} className="h-48 bg-slate-800 rounded-xl border border-slate-700" />)}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {filtradas.map((c) => (
            <div key={c.id} className="bg-slate-800 border border-slate-700 rounded-xl p-5 flex flex-col">
              <div className="flex justify-between items-start gap-2 mb-2">
                <div className="min-w-0">
                  <h3 className="text-base font-semibold text-slate-100 truncate">{c.nome}</h3>
                  {c.anunciante && <p className="text-xs text-blue-400">Anunciante: {c.anunciante}</p>}
                </div>
                <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${c.ativo ? 'bg-emerald-500/15 text-emerald-400' : 'bg-red-500/15 text-red-400'}`}>
                  {c.ativo ? 'Ativa' : 'Inativa'}
                </span>
              </div>

              <div className="flex flex-wrap gap-1.5 mb-3 text-[11px]">
                {c.emergencial === 1 && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-500/20 text-red-300 font-semibold">
                    <AlertOctagon size={12} /> Emergencial
                  </span>
                )}
                {c.contingencia === 1 && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/20 text-amber-300">
                    <ShieldAlert size={12} /> Contingência
                  </span>
                )}
                <span className="px-2 py-0.5 rounded bg-slate-700 text-slate-300">Prioridade {c.prioridade ?? 10}</span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-700 text-slate-300">
                  {c.modo_reproducao === 'aleatorio' ? <><Shuffle size={11} /> Aleatório</> : <><ListOrdered size={11} /> Sequencial</>}
                </span>
                <span className="px-2 py-0.5 rounded bg-slate-700 text-slate-300">{c.midias_count || 0} mídia(s)</span>
                <span className="px-2 py-0.5 rounded bg-slate-700 text-slate-300">{c.tvs_count || 0} tela(s)</span>
              </div>

              <p className="text-slate-400 text-xs mb-3 line-clamp-2 flex-grow">{c.descricao || 'Sem descrição.'}</p>

              {(c.data_inicio || c.data_fim || c.hora_inicio || c.hora_fim) && (() => {
                const now = new Date();
                const hoje = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
                const horaAtual = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
                let foraHorario = false;
                if (c.data_inicio && c.data_inicio > hoje) foraHorario = true;
                if (c.data_fim && c.data_fim < hoje) foraHorario = true;
                if (c.hora_inicio && c.hora_fim) {
                  if (c.hora_inicio <= c.hora_fim) {
                    if (horaAtual < c.hora_inicio || horaAtual > c.hora_fim) foraHorario = true;
                  } else if (horaAtual < c.hora_inicio && horaAtual > c.hora_fim) {
                    foraHorario = true;
                  }
                } else if (c.hora_inicio && horaAtual < c.hora_inicio) {
                  foraHorario = true;
                } else if (c.hora_fim && horaAtual > c.hora_fim) {
                  foraHorario = true;
                }
                return (
                  <p className={`text-[11px] mb-3 rounded px-2.5 py-1.5 ${foraHorario && c.ativo ? 'bg-amber-500/15 border border-amber-500/40 text-amber-300 font-medium' : 'bg-slate-900/60 text-slate-400'}`}>
                    {foraHorario && c.ativo ? '⚠ Fora do horário agora — ' : ''}
                    Agenda: {c.data_inicio || '∞'} → {c.data_fim || '∞'} {(c.hora_inicio || c.hora_fim) ? `(${c.hora_inicio || '00:00'}-${c.hora_fim || '23:59'})` : '(24h)'}
                  </p>
                );
              })()}

              <div className="flex justify-between items-center mt-auto pt-3 border-t border-slate-700">
                <button
                  onClick={() => navigate(`/campanhas/${c.id}`)}
                  className="flex items-center gap-1.5 text-sm font-medium text-blue-400 hover:text-blue-300"
                >
                  <Eye size={16} /> Gerenciar Mídias
                </button>
                <div className="flex gap-1">
                  <button onClick={() => handleDuplicate(c)} className="p-2 text-slate-400 hover:text-emerald-400 rounded-lg hover:bg-slate-700" title="Duplicar Campanha">
                    <Copy size={16} />
                  </button>
                  <button onClick={() => openEdit(c)} className="p-2 text-slate-400 hover:text-blue-400 rounded-lg hover:bg-slate-700" title="Editar">
                    <Edit size={16} />
                  </button>
                  <button onClick={() => handleDelete(c)} className="p-2 text-slate-400 hover:text-red-400 rounded-lg hover:bg-slate-700" title="Excluir">
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
            </div>
          ))}

          {filtradas.length === 0 && (
            <div className="col-span-full text-center py-12 bg-slate-800 border border-slate-700 rounded-xl">
              <p className="text-slate-300 font-medium">Nenhuma campanha cadastrada.</p>
              <p className="text-xs text-slate-400 mt-1">Crie sua primeira campanha para subir vídeos, imagens e comunicados.</p>
            </div>
          )}
        </div>
      )}

      {/* Modal Criar / Editar Campanha */}
      {showModal && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center p-4 z-50">
          <div className="bg-slate-800 border border-slate-700 rounded-xl w-full max-w-lg max-h-[90vh] flex flex-col">
            <div className="flex justify-between items-center p-4 border-b border-slate-700">
              <h2 className="text-lg font-bold text-slate-100">{editing ? 'Editar Campanha' : 'Nova Campanha'}</h2>
              <button onClick={() => setShowModal(false)} className="text-slate-400 hover:text-white"><X size={20} /></button>
            </div>
            <form onSubmit={handleSave} className="p-4 overflow-y-auto space-y-3.5 text-sm">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Nome *</label>
                  <input required value={formData.nome} onChange={(e) => setFormData({ ...formData, nome: e.target.value })} className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-100" />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Anunciante (opcional)</label>
                  <input value={formData.anunciante} onChange={(e) => setFormData({ ...formData, anunciante: e.target.value })} className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-100" />
                </div>
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Descrição</label>
                <textarea rows={2} value={formData.descricao} onChange={(e) => setFormData({ ...formData, descricao: e.target.value })} className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-100" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Prioridade (maior = primeiro)</label>
                  <input type="number" min={1} max={100} value={formData.prioridade} onChange={(e) => setFormData({ ...formData, prioridade: Number(e.target.value) || 10 })} className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-100" />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Modo de Reprodução</label>
                  <select value={formData.modo_reproducao} onChange={(e) => setFormData({ ...formData, modo_reproducao: e.target.value })} className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-100">
                    <option value="sequencial">Sequencial</option>
                    <option value="aleatorio">Aleatório</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Data Início</label>
                  <input type="date" value={formData.data_inicio} onChange={(e) => setFormData({ ...formData, data_inicio: e.target.value })} className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-100" />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Data Fim</label>
                  <input type="date" value={formData.data_fim} onChange={(e) => setFormData({ ...formData, data_fim: e.target.value })} className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-100" />
                </div>
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-slate-400">Janela de Horário (opcional — deixe em branco para exibir 24h)</span>
                  {(formData.hora_inicio || formData.hora_fim) && (
                    <button
                      type="button"
                      onClick={() => setFormData({ ...formData, hora_inicio: '', hora_fim: '' })}
                      className="text-[11px] text-blue-400 hover:text-blue-300 underline"
                    >
                      Exibir 24h (limpar)
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Hora Início</label>
                    <input type="time" value={formData.hora_inicio} onChange={(e) => setFormData({ ...formData, hora_inicio: e.target.value })} className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-100" />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Hora Fim</label>
                    <input type="time" value={formData.hora_fim} onChange={(e) => setFormData({ ...formData, hora_fim: e.target.value })} className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-100" />
                  </div>
                </div>
              </div>
              {isSuperAdmin && empresas.length > 0 && !editing && (
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Cliente / Empresa</label>
                  <select required value={formData.empresa_id} onChange={(e) => setFormData({ ...formData, empresa_id: e.target.value })} className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-100">
                    <option value="">Selecione...</option>
                    {empresas.map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}
                  </select>
                </div>
              )}
              <div className="flex flex-wrap gap-4 pt-1">
                <label className="flex items-center gap-2 text-xs text-slate-200">
                  <input type="checkbox" checked={formData.ativo} onChange={(e) => setFormData({ ...formData, ativo: e.target.checked })} /> Campanha Ativa
                </label>
                <label className="flex items-center gap-2 text-xs text-red-300">
                  <input type="checkbox" checked={formData.emergencial} onChange={(e) => setFormData({ ...formData, emergencial: e.target.checked })} /> Emergencial (interrompe demais)
                </label>
                <label className="flex items-center gap-2 text-xs text-amber-300">
                  <input type="checkbox" checked={formData.contingencia} onChange={(e) => setFormData({ ...formData, contingencia: e.target.checked })} /> Playlist de Contingência
                </label>
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-700">
                <button type="button" onClick={() => setShowModal(false)} className="px-4 py-2 text-slate-300">Cancelar</button>
                <button type="submit" className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg font-medium">Salvar</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
