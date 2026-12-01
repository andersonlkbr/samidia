import React, { useState, useEffect } from 'react';
import { FolderOpen, Search, Trash2, Image as ImageIcon, Video, FileText, Code, Eye, X } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../api/client';

function formatBytes(b) {
  if (!b) return '0 B';
  const u = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(u.length - 1, Math.floor(Math.log(b) / Math.log(1024)));
  return `${(b / Math.pow(1024, i)).toFixed(1)} ${u[i]}`;
}

export default function Midias() {
  const [midias, setMidias] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busca, setBusca] = useState('');
  const [tipo, setTipo] = useState('');
  const [preview, setPreview] = useState(null);

  useEffect(() => {
    fetchMidias();
  }, [tipo]);

  const fetchMidias = async () => {
    try {
      setLoading(true);
      const params = {};
      if (tipo) params.tipo = tipo;
      if (busca) params.busca = busca;
      const res = await api.get('/midia', { params });
      setMidias(res.data || []);
    } catch {
      toast.error('Erro ao carregar biblioteca');
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (m) => {
    if (!window.confirm(`Excluir "${m.nome}"?`)) return;
    try {
      await api.delete(`/midia/${m.id}`);
      toast.success('Mídia excluída');
      fetchMidias();
    } catch {
      toast.error('Erro ao excluir mídia');
    }
  };

  const totalBytes = midias.reduce((acc, m) => acc + (Number(m.tamanho_bytes) || 0), 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap justify-between items-center gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-100 flex items-center gap-2">
            <FolderOpen className="w-7 h-7 text-blue-400" /> Biblioteca de Mídias
          </h1>
          <p className="text-sm text-slate-400">{midias.length} item(ns) • {formatBytes(totalBytes)} registrados</p>
        </div>
      </div>

      <div className="flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-[200px] max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && fetchMidias()}
            placeholder="Buscar mídia por nome ou campanha..."
            className="w-full bg-slate-800 border border-slate-700 rounded-lg pl-9 pr-3 py-2 text-sm text-slate-100"
          />
        </div>
        <select value={tipo} onChange={(e) => setTipo(e.target.value)} className="bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100">
          <option value="">Todos os tipos</option>
          <option value="imagem">Imagens</option>
          <option value="video">Vídeos</option>
          <option value="texto">Comunicados / Textos</option>
          <option value="html">Slides HTML</option>
        </select>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 animate-pulse">
          {[1, 2, 3, 4].map((i) => <div key={i} className="h-52 bg-slate-800 rounded-xl border border-slate-700" />)}
        </div>
      ) : midias.length === 0 ? (
        <div className="bg-slate-800 border border-slate-700 rounded-xl p-12 text-center text-slate-400">
          Nenhuma mídia encontrada. Envie arquivos através de uma Campanha.
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {midias.map((m) => (
            <div key={m.id} className="bg-slate-800 border border-slate-700 rounded-xl overflow-hidden flex flex-col">
              <div onClick={() => setPreview(m)} className="h-36 bg-slate-900 flex items-center justify-center cursor-pointer overflow-hidden relative">
                {m.tipo === 'imagem' && m.url ? (
                  <img src={m.thumbnail_url || m.url} alt="" className="w-full h-full object-cover" />
                ) : m.tipo === 'video' && m.thumbnail_url ? (
                  <img src={m.thumbnail_url} alt="" className="w-full h-full object-cover" />
                ) : m.tipo === 'video' ? (
                  <Video className="w-10 h-10 text-purple-400" />
                ) : m.tipo === 'html' ? (
                  <Code className="w-10 h-10 text-amber-400" />
                ) : (
                  <FileText className="w-10 h-10 text-emerald-400" />
                )}
                <span className="absolute top-2 left-2 px-2 py-0.5 rounded bg-black/70 text-[11px] text-white uppercase">{m.tipo}</span>
              </div>
              <div className="p-3 flex-1 flex flex-col justify-between">
                <div>
                  <p className="text-sm font-medium text-slate-100 truncate" title={m.nome}>{m.nome}</p>
                  <p className="text-xs text-slate-400 truncate mt-0.5">{m.campanha_nome || 'Sem campanha'}</p>
                  <p className="text-[11px] text-slate-400 mt-1">
                    {formatBytes(m.tamanho_bytes)} {m.largura ? `• ${m.largura}x${m.altura}` : ''} {m.codec_video ? `• ${m.codec_video}` : ''}
                  </p>
                </div>
                <div className="flex justify-end gap-1 mt-3 pt-2 border-t border-slate-700">
                  <button onClick={() => setPreview(m)} className="p-1.5 text-slate-400 hover:text-blue-400" title="Visualizar"><Eye size={16} /></button>
                  <button onClick={() => handleDelete(m)} className="p-1.5 text-slate-400 hover:text-red-400" title="Excluir"><Trash2 size={16} /></button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {preview && (
        <div className="fixed inset-0 bg-black/80 flex items-center justify-center p-4 z-50" onClick={() => setPreview(null)}>
          <div className="bg-slate-900 border border-slate-700 rounded-xl max-w-3xl w-full p-4 space-y-3" onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-between items-center">
              <h3 className="text-sm font-semibold text-slate-100">{preview.nome}</h3>
              <button onClick={() => setPreview(null)} className="text-slate-400 hover:text-white"><X size={18} /></button>
            </div>
            {preview.tipo === 'imagem' && <img src={preview.url} alt="" className="max-h-[70vh] mx-auto rounded" />}
            {preview.tipo === 'video' && <video src={preview.url} controls autoPlay className="max-h-[70vh] w-full rounded bg-black" />}
            {preview.tipo === 'texto' && <div className="p-8 bg-slate-950 rounded text-center text-white whitespace-pre-wrap">{preview.conteudo_texto}</div>}
            {preview.tipo === 'html' && <iframe title="preview" sandbox="allow-same-origin" srcDoc={preview.conteudo_texto} className="w-full h-96 bg-white rounded" />}
          </div>
        </div>
      )}
    </div>
  );
}
