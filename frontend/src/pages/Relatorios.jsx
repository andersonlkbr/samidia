import { useState, useEffect } from 'react';
import { BarChart3, Download, Printer, CheckCircle2, XCircle, Filter } from 'lucide-react';
import api from '../api/client';
import toast from 'react-hot-toast';
import { useAuth } from '../contexts/AuthContext';

function formatTempo(segundos) {
  if (!segundos) return '00:00:00';
  const h = Math.floor(segundos / 3600);
  const m = Math.floor((segundos % 3600) / 60);
  const s = Math.floor(segundos % 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export default function Relatorios() {
  const { isSuperAdmin } = useAuth();
  const [tvs, setTvs] = useState([]);
  const [campanhas, setCampanhas] = useState([]);
  const [empresas, setEmpresas] = useState([]);
  const [filtros, setFiltros] = useState({
    empresa_id: '',
    tv_id: '',
    campanha_id: '',
    anunciante: '',
    data_inicio: '',
    data_fim: '',
    concluida: '',
    page: 1,
  });

  const [resumo, setResumo] = useState(null);
  const [itens, setItens] = useState([]);
  const [paginacao, setPaginacao] = useState({ page: 1, pages: 1, total: 0 });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      api.get('/tv'),
      api.get('/campanha'),
      isSuperAdmin ? api.get('/empresa') : Promise.resolve({ data: [] }),
    ])
      .then(([t, c, e]) => {
        setTvs(t.data || []);
        setCampanhas(c.data || []);
        setEmpresas(e.data || []);
      })
      .catch(() => {});
  }, [isSuperAdmin]);

  useEffect(() => {
    fetchRelatorio();
  }, [filtros.page]);

  const fetchRelatorio = async (customFiltros = filtros) => {
    setLoading(true);
    try {
      const params = {};
      Object.entries(customFiltros).forEach(([k, v]) => {
        if (v !== '' && v !== null && v !== undefined) params[k] = v;
      });
      const res = await api.get('/relatorio', { params });
      setResumo(res.data.resumo);
      setItens(res.data.itens || []);
      setPaginacao(res.data.paginacao || { page: 1, pages: 1, total: 0 });
    } catch {
      toast.error('Erro ao carregar Proof of Play');
    } finally {
      setLoading(false);
    }
  };

  const handleApplyFilters = (e) => {
    e.preventDefault();
    const updated = { ...filtros, page: 1 };
    setFiltros(updated);
    fetchRelatorio(updated);
  };

  const handleExportCsv = () => {
    const token = localStorage.getItem('samidia_token') || '';
    const qs = new URLSearchParams();
    Object.entries(filtros).forEach(([k, v]) => {
      if (k !== 'page' && v !== '') qs.set(k, v);
    });
    qs.set('access_token', token);
    window.open(`/api/relatorio/export/csv?${qs.toString()}`, '_blank');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap justify-between items-center gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-100 flex items-center gap-2">
            <BarChart3 className="w-7 h-7 text-blue-400" /> Relatórios — Proof of Play
          </h1>
          <p className="text-sm text-slate-400">Comprovação real de exibições por cliente, anunciante, campanha, tela e período</p>
        </div>
        <div className="flex gap-2 no-print">
          <button onClick={handleExportCsv} className="bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-2 rounded-lg text-sm font-medium flex items-center gap-1.5">
            <Download size={16} /> Exportar CSV
          </button>
          <button onClick={() => window.print()} className="bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 px-3.5 py-2 rounded-lg text-sm flex items-center gap-1.5">
            <Printer size={16} /> Imprimir / PDF
          </button>
        </div>
      </div>

      {/* Filtros */}
      <form onSubmit={handleApplyFilters} className="bg-slate-800 border border-slate-700 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-sm no-print">
        {isSuperAdmin && empresas.length > 0 && (
          <select value={filtros.empresa_id} onChange={(e) => setFiltros({ ...filtros, empresa_id: e.target.value })} className="bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-100">
            <option value="">Todos os clientes</option>
            {empresas.map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}
          </select>
        )}
        <select value={filtros.tv_id} onChange={(e) => setFiltros({ ...filtros, tv_id: e.target.value })} className="bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-100">
          <option value="">Todas as telas</option>
          {tvs.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
        </select>
        <select value={filtros.campanha_id} onChange={(e) => setFiltros({ ...filtros, campanha_id: e.target.value })} className="bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-100">
          <option value="">Todas as campanhas</option>
          {campanhas.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
        </select>
        <input value={filtros.anunciante} onChange={(e) => setFiltros({ ...filtros, anunciante: e.target.value })} placeholder="Anunciante..." className="bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-100" />
        <input type="date" value={filtros.data_inicio} onChange={(e) => setFiltros({ ...filtros, data_inicio: e.target.value })} className="bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-100" />
        <input type="date" value={filtros.data_fim} onChange={(e) => setFiltros({ ...filtros, data_fim: e.target.value })} className="bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-100" />
        <select value={filtros.concluida} onChange={(e) => setFiltros({ ...filtros, concluida: e.target.value })} className="bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-100">
          <option value="">Todos os status</option>
          <option value="1">Somente Concluídas</option>
          <option value="0">Interrompidas / Erros</option>
        </select>
        <button type="submit" className="bg-blue-600 hover:bg-blue-700 text-white rounded-lg px-4 py-2 font-medium flex items-center justify-center gap-1.5">
          <Filter size={15} /> Filtrar
        </button>
      </form>

      {/* KPIs */}
      {resumo && (
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
          <div className="bg-slate-800 border border-slate-700 rounded-xl p-4">
            <p className="text-xs text-slate-400">Total de Exibições</p>
            <p className="text-2xl font-bold text-slate-100 mt-1">{resumo.totalExibicoes}</p>
          </div>
          <div className="bg-slate-800 border border-slate-700 rounded-xl p-4">
            <p className="text-xs text-slate-400">Concluídas</p>
            <p className="text-2xl font-bold text-emerald-400 mt-1">{resumo.concluidas}</p>
          </div>
          <div className="bg-slate-800 border border-slate-700 rounded-xl p-4">
            <p className="text-xs text-slate-400">Interrompidas / Erros</p>
            <p className="text-2xl font-bold text-red-400 mt-1">{resumo.interrompidas}</p>
          </div>
          <div className="bg-slate-800 border border-slate-700 rounded-xl p-4">
            <p className="text-xs text-slate-400">Tempo Imagens</p>
            <p className="text-2xl font-bold text-blue-400 mt-1 font-mono">{formatTempo(resumo.tempoImagens)}</p>
          </div>
          <div className="bg-slate-800 border border-slate-700 rounded-xl p-4">
            <p className="text-xs text-slate-400">Tempo Vídeos</p>
            <p className="text-2xl font-bold text-purple-400 mt-1 font-mono">{formatTempo(resumo.tempoVideos)}</p>
          </div>
        </div>
      )}

      {/* Tabela */}
      <div className="bg-slate-800 border border-slate-700 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-900 border-b border-slate-700 text-xs text-slate-400 uppercase">
              <tr>
                <th className="px-4 py-3">Início</th>
                <th className="px-4 py-3">Tela</th>
                <th className="px-4 py-3">Campanha / Anunciante</th>
                <th className="px-4 py-3">Mídia</th>
                <th className="px-4 py-3">Duração</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-700">
              {loading ? (
                <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-400">Carregando registros...</td></tr>
              ) : itens.length === 0 ? (
                <tr><td colSpan={6} className="px-4 py-10 text-center text-slate-400">Nenhum evento de reprodução encontrado para os filtros informados.</td></tr>
              ) : (
                itens.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-700/30">
                    <td className="px-4 py-2.5 text-xs text-slate-300">{r.inicio ? new Date(r.inicio).toLocaleString('pt-BR') : '-'}</td>
                    <td className="px-4 py-2.5 font-medium text-slate-100">{r.tv_nome || r.tv_id}</td>
                    <td className="px-4 py-2.5 text-xs text-slate-300">
                      {r.campanha_nome || '-'}
                      {r.anunciante && <span className="block text-blue-400">{r.anunciante}</span>}
                    </td>
                    <td className="px-4 py-2.5 text-xs text-slate-300 truncate max-w-[220px]" title={r.midia_nome || ''}>{r.midia_nome || r.tipo}</td>
                    <td className="px-4 py-2.5 text-xs font-mono text-slate-300">{r.duracao || 0}s</td>
                    <td className="px-4 py-2.5">
                      {r.concluida ? (
                        <span className="inline-flex items-center gap-1 text-xs text-emerald-400"><CheckCircle2 size={14} /> Concluída</span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs text-red-400" title={r.erro || ''}><XCircle size={14} /> {r.erro || 'Interrompida'}</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        {paginacao.pages > 1 && (
          <div className="p-3 border-t border-slate-700 flex justify-between items-center text-xs text-slate-400 no-print">
            <span>Página {paginacao.page} de {paginacao.pages} ({paginacao.total} registros)</span>
            <div className="flex gap-2">
              <button disabled={paginacao.page <= 1} onClick={() => setFiltros((f) => ({ ...f, page: f.page - 1 }))} className="px-3 py-1 rounded bg-slate-900 border border-slate-700 disabled:opacity-40">Anterior</button>
              <button disabled={paginacao.page >= paginacao.pages} onClick={() => setFiltros((f) => ({ ...f, page: f.page + 1 }))} className="px-3 py-1 rounded bg-slate-900 border border-slate-700 disabled:opacity-40">Próxima</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
