import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Upload,
  Trash2,
  X,
  GripVertical,
  Image as ImageIcon,
  Video,
  FileText,
  Code,
  Power,
  Plus,
  Eye,
  Clock,
  FolderOpen,
  Sparkles,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { DndContext, closestCenter, KeyboardSensor, PointerSensor, useSensor, useSensors } from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy, useSortable, arrayMove } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import api from '../api/client';

function SortableMediaItem({ midia, onToggle, onDelete, onPreview, onDurationChange }) {
  const { attributes, listeners, setNodeRef, transform, transition } = useSortable({ id: midia.id });
  const style = { transform: CSS.Transform.toString(transform), transition };

  const renderThumb = () => {
    if (midia.tipo === 'imagem' && midia.url) {
      return <img src={midia.thumbnail_url || midia.url} alt="" className="w-full h-full object-cover" />;
    }
    if (midia.tipo === 'video') {
      return midia.thumbnail_url ? (
        <img src={midia.thumbnail_url} alt="" className="w-full h-full object-cover" />
      ) : (
        <Video className="text-purple-400" size={22} />
      );
    }
    if (midia.tipo === 'html') return <Code className="text-amber-400" size={22} />;
    if (midia.tipo === 'dynamic_screen') return <Sparkles className="text-pink-400" size={22} />;
    return <FileText className="text-emerald-400" size={22} />;
  };

  return (
    <div ref={setNodeRef} style={style} className="bg-slate-800 border border-slate-700 rounded-xl p-3.5 flex items-center gap-3">
      <div {...attributes} {...listeners} className="cursor-grab p-1.5 text-slate-500 hover:text-slate-300" title="Arrastar para reordenar">
        <GripVertical size={18} />
      </div>

      <button onClick={() => onPreview(midia)} className="w-16 h-12 rounded-lg bg-slate-900 flex items-center justify-center shrink-0 overflow-hidden border border-slate-700">
        {renderThumb()}
      </button>

      <div className="flex-grow min-w-0">
        <div className="flex flex-wrap items-center gap-1.5 mb-1">
          <span className="text-sm text-slate-100 font-medium truncate max-w-[220px]">{midia.nome || 'Mídia'}</span>
          <span className="px-2 py-0.5 rounded text-[11px] bg-blue-500/15 text-blue-300 uppercase">{midia.tipo}</span>
          <span className={`px-2 py-0.5 rounded text-[11px] ${midia.ativo ? 'bg-emerald-500/15 text-emerald-400' : 'bg-red-500/15 text-red-400'}`}>
            {midia.ativo ? 'Ativo' : 'Inativo'}
          </span>
          {midia.status_processamento === 'processando' && (
            <span className="px-2 py-0.5 rounded text-[11px] bg-amber-500/20 text-amber-300">Convertendo FFmpeg...</span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-400">
          <label className="inline-flex items-center gap-1">
            <Clock size={12} />
            <input
              type="number"
              min={3}
              max={600}
              defaultValue={midia.duracao || 10}
              onBlur={(e) => {
                const v = Number(e.target.value);
                if (v && v !== midia.duracao) onDurationChange(midia, v);
              }}
              className="w-14 bg-slate-900 border border-slate-700 rounded px-1.5 py-0.5 text-xs text-slate-200"
            />
            s
          </label>
          {(midia.data_inicio || midia.hora_inicio) && (
            <span>
              Agenda: {midia.data_inicio || '∞'}→{midia.data_fim || '∞'} {midia.hora_inicio ? `(${midia.hora_inicio}-${midia.hora_fim})` : ''}
            </span>
          )}
        </div>
      </div>

      <div className="flex items-center gap-1 shrink-0">
        <button onClick={() => onPreview(midia)} className="p-2 rounded-lg text-slate-400 hover:text-blue-400 hover:bg-slate-700" title="Pré-visualizar">
          <Eye size={16} />
        </button>
        <button onClick={() => onToggle(midia)} className={`p-2 rounded-lg hover:bg-slate-700 ${midia.ativo ? 'text-amber-400' : 'text-emerald-400'}`} title={midia.ativo ? 'Desativar' : 'Ativar'}>
          <Power size={16} />
        </button>
        <button onClick={() => onDelete(midia.id)} className="p-2 rounded-lg text-slate-400 hover:text-red-400 hover:bg-slate-700" title="Excluir">
          <Trash2 size={16} />
        </button>
      </div>
    </div>
  );
}

export default function CampanhaDetalhes() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [campanha, setCampanha] = useState(null);
  const [midias, setMidias] = useState([]);
  const [tvsVinculadas, setTvsVinculadas] = useState([]);
  const [todasTvs, setTodasTvs] = useState([]);
  const [grupos, setGrupos] = useState([]);
  const [biblioteca, setBiblioteca] = useState([]);
  const [telasDinamicas, setTelasDinamicas] = useState([]);

  const [tab, setTab] = useState('arquivo'); // arquivo | dinamica | texto | biblioteca
  const [isTvModalOpen, setIsTvModalOpen] = useState(false);
  const [selectedTvs, setSelectedTvs] = useState([]);
  const [selectedGrupo, setSelectedGrupo] = useState('');
  const [previewMidia, setPreviewMidia] = useState(null);

  const [isUploading, setIsUploading] = useState(false);
  const [uploadData, setUploadData] = useState({
    file: null,
    nome: '',
    duracao: 15,
    data_inicio: '',
    data_fim: '',
    hora_inicio: '',
    hora_fim: '',
    dias_semana: [],
  });

  const [slideData, setSlideData] = useState({ tipo: 'texto', nome: '', conteudo_texto: '', duracao: 12 });

  const diasOptions = [
    { value: '0', label: 'Dom' }, { value: '1', label: 'Seg' }, { value: '2', label: 'Ter' },
    { value: '3', label: 'Qua' }, { value: '4', label: 'Qui' }, { value: '5', label: 'Sex' }, { value: '6', label: 'Sáb' },
  ];

  const sensors = useSensors(useSensor(PointerSensor), useSensor(KeyboardSensor));

  useEffect(() => {
    loadAll();
  }, [id]);

  const loadAll = async () => {
    try {
      const [cRes, mRes, tvRes] = await Promise.all([
        api.get(`/campanha/${id}`),
        api.get(`/midia/campanha/${id}`),
        api.get(`/campanha/${id}/tvs`),
      ]);
      setCampanha(cRes.data);
      setMidias(mRes.data || []);
      setTvsVinculadas(tvRes.data || []);
    } catch {
      toast.error('Erro ao carregar campanha');
    }
  };

  const handleUpload = async (e) => {
    e.preventDefault();
    if (!uploadData.file) return toast.error('Selecione um arquivo');
    const fd = new FormData();
    fd.append('arquivo', uploadData.file);
    if (uploadData.nome) fd.append('nome', uploadData.nome);
    fd.append('duracao', uploadData.duracao);
    if (uploadData.data_inicio) fd.append('data_inicio', uploadData.data_inicio);
    if (uploadData.data_fim) fd.append('data_fim', uploadData.data_fim);
    if (uploadData.hora_inicio) fd.append('hora_inicio', uploadData.hora_inicio);
    if (uploadData.hora_fim) fd.append('hora_fim', uploadData.hora_fim);
    if (uploadData.dias_semana.length) fd.append('dias_semana', uploadData.dias_semana.join(','));

    try {
      setIsUploading(true);
      await api.post(`/midia/campanha/${id}`, fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      toast.success('Mídia enviada com sucesso!');
      setUploadData({ file: null, nome: '', duracao: 15, data_inicio: '', data_fim: '', hora_inicio: '', hora_fim: '', dias_semana: [] });
      const fileInput = document.getElementById('file-upload-input');
      if (fileInput) fileInput.value = '';
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.erro || 'Erro no upload');
    } finally {
      setIsUploading(false);
    }
  };

  const handleCreateSlide = async (e) => {
    e.preventDefault();
    try {
      await api.post(`/midia/campanha/${id}/conteudo`, slideData);
      toast.success('Slide adicionado à playlist!');
      setSlideData({ tipo: 'texto', nome: '', conteudo_texto: '', duracao: 12 });
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.erro || 'Erro ao adicionar slide');
    }
  };

  const handleReuseMedia = async (midiaId) => {
    try {
      await api.post(`/midia/campanha/${id}/reutilizar`, { midia_id: midiaId });
      toast.success('Mídia adicionada à campanha!');
      loadAll();
    } catch {
      toast.error('Erro ao reutilizar mídia');
    }
  };

  const handleAddDynamicScreen = async (tela) => {
    try {
      await api.post(`/telas-dinamicas/${tela.id}/campanha/${id}`, { duracao: tela.duracao || 15 });
      toast.success(`Tela dinâmica "${tela.nome}" adicionada à playlist!`);
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.erro || 'Erro ao adicionar tela dinâmica');
    }
  };

  const handleDragEnd = async (event) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = midias.findIndex((m) => m.id === active.id);
    const newIndex = midias.findIndex((m) => m.id === over.id);
    const ordered = arrayMove(midias, oldIndex, newIndex);
    setMidias(ordered);
    try {
      await api.put('/midia/ordenar', { ids: ordered.map((m) => m.id) });
      toast.success('Ordem salva!');
    } catch {
      toast.error('Erro ao salvar ordem');
      loadAll();
    }
  };

  const handleToggle = async (m) => {
    try {
      await api.put(`/midia/${m.id}`, { ativo: !m.ativo });
      loadAll();
    } catch {
      toast.error('Erro ao atualizar mídia');
    }
  };

  const handleDurationChange = async (m, duracao) => {
    try {
      await api.put(`/midia/${m.id}`, { duracao });
      toast.success('Duração atualizada');
      loadAll();
    } catch {
      toast.error('Erro ao atualizar duração');
    }
  };

  const handleDeleteMidia = async (midiaId) => {
    if (!window.confirm('Remover esta mídia da playlist?')) return;
    try {
      await api.delete(`/midia/${midiaId}`);
      toast.success('Mídia removida');
      loadAll();
    } catch {
      toast.error('Erro ao excluir mídia');
    }
  };

  const openTvModal = async () => {
    const [tvRes, grpRes] = await Promise.all([api.get('/tv'), api.get('/tv/grupos/listar')]);
    setTodasTvs(tvRes.data || []);
    setGrupos(grpRes.data || []);
    setSelectedTvs([]);
    setSelectedGrupo('');
    setIsTvModalOpen(true);
  };

  const handleLinkTvs = async () => {
    try {
      await api.post(`/campanha/${id}/tvs`, { tv_ids: selectedTvs, grupo_id: selectedGrupo || undefined });
      toast.success('Telas vinculadas!');
      setIsTvModalOpen(false);
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.erro || 'Erro ao vincular telas');
    }
  };

  const handleUnlinkTv = async (tvId) => {
    try {
      await api.delete(`/campanha/${id}/tvs/${tvId}`);
      toast.success('Tela desvinculada');
      loadAll();
    } catch {
      toast.error('Erro ao desvincular');
    }
  };

  if (!campanha) return <div className="p-6 text-slate-400">Carregando campanha...</div>;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <button onClick={() => navigate('/campanhas')} className="p-2 rounded-lg bg-slate-800 border border-slate-700 text-slate-300 hover:text-white">
          <ArrowLeft size={18} />
        </button>
        <div>
          <h1 className="text-2xl font-bold text-slate-100">{campanha.nome}</h1>
          <p className="text-xs text-slate-400">{campanha.descricao || 'Editor de playlist e distribuição para telas'}</p>
        </div>
      </div>

      {/* Telas Vinculadas */}
      <div className="bg-slate-800 border border-slate-700 rounded-xl p-5">
        <div className="flex justify-between items-center mb-3">
          <h2 className="text-base font-semibold text-slate-100">Telas Vinculadas ({tvsVinculadas.length})</h2>
          <button onClick={openTvModal} className="bg-blue-600 hover:bg-blue-700 text-white px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5">
            <Plus size={15} /> Vincular Telas / Grupo
          </button>
        </div>
        {tvsVinculadas.length === 0 ? (
          <p className="text-xs text-slate-400">Nenhuma tela vinculada ainda. Vincule ao menos uma tela para distribuir esta campanha.</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {tvsVinculadas.map((tv) => (
              <span key={tv.id} className="inline-flex items-center gap-2 bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-slate-200">
                {tv.nome}
                <button onClick={() => handleUnlinkTv(tv.id)} className="text-slate-400 hover:text-red-400"><X size={14} /></button>
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Lista Drag & Drop */}
        <div className="lg:col-span-2 space-y-3">
          <h2 className="text-base font-semibold text-slate-100">Conteúdos da Playlist ({midias.length}) — Arraste para ordenar</h2>
          {midias.length === 0 ? (
            <div className="bg-slate-800 border border-slate-700 rounded-xl p-10 text-center text-sm text-slate-400">
              Nenhuma mídia adicionada. Use o painel ao lado para enviar fotos, vídeos ou slides de texto/HTML.
            </div>
          ) : (
            <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
              <SortableContext items={midias.map((m) => m.id)} strategy={verticalListSortingStrategy}>
                <div className="space-y-2.5">
                  {midias.map((m) => (
                    <SortableMediaItem
                      key={m.id}
                      midia={m}
                      onToggle={handleToggle}
                      onDelete={handleDeleteMidia}
                      onPreview={setPreviewMidia}
                      onDurationChange={handleDurationChange}
                    />
                  ))}
                </div>
              </SortableContext>
            </DndContext>
          )}
        </div>

        {/* Adicionar Conteúdo */}
        <div className="bg-slate-800 border border-slate-700 rounded-xl p-5 h-fit space-y-4">
          <div className="flex gap-1 bg-slate-900 p-1 rounded-lg text-xs">
            <button onClick={() => setTab('arquivo')} className={`flex-1 py-1.5 rounded ${tab === 'arquivo' ? 'bg-blue-600 text-white' : 'text-slate-400'}`}>Upload</button>
            <button
              onClick={async () => {
                setTab('dinamica');
                const res = await api.get('/telas-dinamicas');
                setTelasDinamicas(res.data || []);
              }}
              className={`flex-1 py-1.5 rounded ${tab === 'dinamica' ? 'bg-pink-600 text-white' : 'text-slate-400'}`}
            >
              Dinâmica
            </button>
            <button onClick={() => setTab('texto')} className={`flex-1 py-1.5 rounded ${tab === 'texto' ? 'bg-blue-600 text-white' : 'text-slate-400'}`}>Texto</button>
            <button
              onClick={async () => {
                setTab('biblioteca');
                const res = await api.get('/midia');
                setBiblioteca(res.data || []);
              }}
              className={`flex-1 py-1.5 rounded ${tab === 'biblioteca' ? 'bg-blue-600 text-white' : 'text-slate-400'}`}
            >
              Biblio.
            </button>
          </div>

          {tab === 'dinamica' && (
            <div className="space-y-2 max-h-96 overflow-y-auto">
              <div className="flex justify-between items-center text-xs text-slate-400 mb-1">
                <span>Selecione uma tela dinâmica:</span>
                <button onClick={() => navigate('/telas-dinamicas')} className="text-pink-400 hover:underline">Gerenciar →</button>
              </div>
              {telasDinamicas.length === 0 ? (
                <p className="text-xs text-slate-400 text-center py-6">Nenhuma tela dinâmica cadastrada.</p>
              ) : (
                telasDinamicas.map((t) => (
                  <div key={t.id} className="flex items-center justify-between bg-slate-900 p-2.5 rounded-lg border border-slate-700 text-xs">
                    <div className="truncate mr-2">
                      <span className="text-slate-100 font-medium block truncate">{t.nome}</span>
                      <span className="text-slate-400">{t.tipo} • {t.duracao}s {t.eh_modelo ? '• Modelo' : ''}</span>
                    </div>
                    <button onClick={() => handleAddDynamicScreen(t)} className="px-2.5 py-1 bg-pink-600 hover:bg-pink-700 text-white rounded text-xs shrink-0">+ Inserir</button>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === 'arquivo' && (
            <form onSubmit={handleUpload} className="space-y-3 text-sm">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Arquivo (JPG, PNG, WebP, MP4, WebM)</label>
                <input
                  id="file-upload-input"
                  type="file"
                  accept="image/jpeg,image/png,image/webp,video/mp4,video/webm"
                  onChange={(e) => setUploadData({ ...uploadData, file: e.target.files[0], nome: e.target.files[0]?.name || '' })}
                  className="w-full text-xs text-slate-300 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-blue-600 file:text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Título (opcional)</label>
                <input value={uploadData.nome} onChange={(e) => setUploadData({ ...uploadData, nome: e.target.value })} className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-slate-100" />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Duração (segundos)</label>
                <input type="number" min={3} value={uploadData.duracao} onChange={(e) => setUploadData({ ...uploadData, duracao: Number(e.target.value) || 10 })} className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-slate-100" />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input type="date" value={uploadData.data_inicio} onChange={(e) => setUploadData({ ...uploadData, data_inicio: e.target.value })} className="bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-slate-100" title="Data Início" />
                <input type="date" value={uploadData.data_fim} onChange={(e) => setUploadData({ ...uploadData, data_fim: e.target.value })} className="bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-slate-100" title="Data Fim" />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input type="time" value={uploadData.hora_inicio} onChange={(e) => setUploadData({ ...uploadData, hora_inicio: e.target.value })} className="bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-slate-100" title="Hora Início" />
                <input type="time" value={uploadData.hora_fim} onChange={(e) => setUploadData({ ...uploadData, hora_fim: e.target.value })} className="bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-slate-100" title="Hora Fim" />
              </div>
              <div className="flex flex-wrap gap-1">
                {diasOptions.map((d) => {
                  const active = uploadData.dias_semana.includes(d.value);
                  return (
                    <button
                      type="button"
                      key={d.value}
                      onClick={() =>
                        setUploadData((prev) => ({
                          ...prev,
                          dias_semana: active ? prev.dias_semana.filter((x) => x !== d.value) : [...prev.dias_semana, d.value],
                        }))
                      }
                      className={`px-2 py-1 rounded text-[11px] border ${active ? 'bg-blue-600 text-white border-blue-500' : 'bg-slate-900 text-slate-400 border-slate-700'}`}
                    >
                      {d.label}
                    </button>
                  );
                })}
              </div>
              <button type="submit" disabled={isUploading} className="w-full bg-blue-600 hover:bg-blue-700 text-white py-2 rounded-lg font-medium flex items-center justify-center gap-2 disabled:opacity-50">
                <Upload size={16} /> {isUploading ? 'Enviando...' : 'Enviar Mídia'}
              </button>
            </form>
          )}

          {tab === 'texto' && (
            <form onSubmit={handleCreateSlide} className="space-y-3 text-sm">
              <select value={slideData.tipo} onChange={(e) => setSlideData({ ...slideData, tipo: e.target.value })} className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-100">
                <option value="texto">Comunicado / Texto Informativo</option>
                <option value="html">Página HTML Compatível (Sandboxed)</option>
              </select>
              <input required value={slideData.nome} onChange={(e) => setSlideData({ ...slideData, nome: e.target.value })} placeholder="Título do slide" className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-100" />
              <textarea required rows={5} value={slideData.conteudo_texto} onChange={(e) => setSlideData({ ...slideData, conteudo_texto: e.target.value })} placeholder={slideData.tipo === 'html' ? '<div>...</div>' : 'Digite a mensagem que aparecerá na TV...'} className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 font-mono text-xs" />
              <input type="number" min={5} value={slideData.duracao} onChange={(e) => setSlideData({ ...slideData, duracao: Number(e.target.value) || 12 })} className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-100" placeholder="Duração (s)" />
              <button type="submit" className="w-full bg-emerald-600 hover:bg-emerald-700 text-white py-2 rounded-lg font-medium">Adicionar Slide</button>
            </form>
          )}

          {tab === 'biblioteca' && (
            <div className="space-y-2 max-h-96 overflow-y-auto">
              {biblioteca.length === 0 ? (
                <p className="text-xs text-slate-400 text-center py-6">Biblioteca vazia.</p>
              ) : (
                biblioteca.map((m) => (
                  <div key={m.id} className="flex items-center justify-between bg-slate-900 p-2 rounded-lg border border-slate-700 text-xs">
                    <div className="truncate mr-2">
                      <span className="text-slate-100 font-medium block truncate">{m.nome}</span>
                      <span className="text-slate-400">{m.tipo}</span>
                    </div>
                    <button onClick={() => handleReuseMedia(m.id)} className="px-2.5 py-1 bg-blue-600 text-white rounded text-xs shrink-0">+ Usar</button>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>

      {/* Modal Vincular TVs / Grupo */}
      {isTvModalOpen && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center p-4 z-50">
          <div className="bg-slate-800 border border-slate-700 rounded-xl w-full max-w-md p-5 space-y-4">
            <div className="flex justify-between items-center">
              <h3 className="text-lg font-semibold text-slate-100">Distribuir para Telas</h3>
              <button onClick={() => setIsTvModalOpen(false)} className="text-slate-400 hover:text-white"><X size={20} /></button>
            </div>
            {grupos.length > 0 && (
              <div>
                <label className="block text-xs text-slate-400 mb-1">Ou selecionar um Grupo inteiro</label>
                <select value={selectedGrupo} onChange={(e) => setSelectedGrupo(e.target.value)} className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100">
                  <option value="">Nenhum grupo</option>
                  {grupos.map((g) => <option key={g.id} value={g.id}>{g.nome} ({g.total_tvs} telas)</option>)}
                </select>
              </div>
            )}
            <div className="max-h-56 overflow-y-auto space-y-1.5">
              {todasTvs.map((tv) => (
                <label key={tv.id} className="flex items-center gap-2 bg-slate-900 px-3 py-2 rounded-lg text-sm text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={selectedTvs.includes(tv.id)}
                    onChange={(e) =>
                      setSelectedTvs((prev) => (e.target.checked ? [...prev, tv.id] : prev.filter((x) => x !== tv.id)))
                    }
                  />
                  {tv.nome} <span className="text-xs text-slate-400">({tv.cidade || 'Sem cidade'})</span>
                </label>
              ))}
            </div>
            <div className="flex justify-end gap-2">
              <button onClick={() => setIsTvModalOpen(false)} className="px-4 py-2 text-sm text-slate-300">Cancelar</button>
              <button onClick={handleLinkTvs} className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg text-sm font-medium">Vincular</button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Pré-visualização */}
      {previewMidia && (
        <div className="fixed inset-0 bg-black/80 flex items-center justify-center p-4 z-50" onClick={() => setPreviewMidia(null)}>
          <div className="bg-slate-900 border border-slate-700 rounded-xl max-w-3xl w-full p-4 space-y-3" onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-between items-center">
              <h3 className="text-sm font-semibold text-slate-100">{previewMidia.nome}</h3>
              <button onClick={() => setPreviewMidia(null)} className="text-slate-400 hover:text-white"><X size={18} /></button>
            </div>
            {previewMidia.tipo === 'imagem' && <img src={previewMidia.url} alt="" className="max-h-[70vh] mx-auto rounded" />}
            {previewMidia.tipo === 'video' && <video src={previewMidia.url} controls autoPlay className="max-h-[70vh] w-full rounded bg-black" />}
            {previewMidia.tipo === 'texto' && <div className="p-8 bg-slate-950 rounded text-center text-lg text-white whitespace-pre-wrap">{previewMidia.conteudo_texto}</div>}
            {previewMidia.tipo === 'html' && <iframe title="preview" sandbox="allow-same-origin" srcDoc={previewMidia.conteudo_texto} className="w-full h-96 bg-white rounded" />}
          </div>
        </div>
      )}
    </div>
  );
}
