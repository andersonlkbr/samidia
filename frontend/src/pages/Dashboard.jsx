import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import api from '../api/client';
import {
  Monitor,
  Wifi,
  WifiOff,
  AlertTriangle,
  RefreshCw,
  Megaphone,
  ListVideo,
  HardDrive,
  Eye,
  Building2,
  Clock,
  Activity,
  CheckCircle2,
  XCircle,
} from 'lucide-react';
import toast from 'react-hot-toast';

function formatBytes(bytes) {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  return `${(bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

export default function Dashboard() {
  const { isSuperAdmin } = useAuth();
  const navigate = useNavigate();
  const [dados, setDados] = useState(null);
  const [isLoading, setIsLoading] = useState(true);

  const fetchDashboard = async (silent = false) => {
    try {
      const response = await api.get('/dashboard');
      setDados(response.data);
    } catch {
      if (!silent) toast.error('Erro ao carregar indicadores do dashboard');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchDashboard();
    const interval = setInterval(() => fetchDashboard(true), 20000);
    return () => clearInterval(interval);
  }, []);

  if (isLoading) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-8 w-48 bg-slate-800 rounded" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="h-28 bg-slate-800 rounded-xl border border-slate-700" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="h-64 bg-slate-800 rounded-xl border border-slate-700" />
          <div className="h-64 bg-slate-800 rounded-xl border border-slate-700" />
        </div>
      </div>
    );
  }

  if (!dados) return null;

  const maxDia = Math.max(1, ...(dados.historicoReproducao || []).map((d) => d.exibicoes || 0));

  const kpis = [
    { label: 'Telas Cadastradas', value: dados.totalTVs ?? 0, icon: Monitor, color: 'text-blue-400 bg-blue-500/15', onClick: () => navigate('/tvs') },
    { label: 'Telas Online', value: dados.online ?? 0, icon: Wifi, color: 'text-emerald-400 bg-emerald-500/15', onClick: () => navigate('/tvs') },
    { label: 'Telas Offline', value: dados.offline ?? 0, icon: WifiOff, color: 'text-red-400 bg-red-500/15', onClick: () => navigate('/tvs') },
    { label: 'Com Falhas', value: dados.tvsComErro ?? 0, icon: AlertTriangle, color: 'text-amber-400 bg-amber-500/15', onClick: () => navigate('/tvs') },
    { label: 'Sincronizando / Aguardando', value: (dados.tvsSincronizando || 0) + (dados.tvsAguardando || 0), icon: RefreshCw, color: 'text-cyan-400 bg-cyan-500/15', onClick: () => navigate('/tvs') },
    { label: 'Campanhas Ativas', value: dados.campanhasAtivas ?? 0, icon: Megaphone, color: 'text-orange-400 bg-orange-500/15', onClick: () => navigate('/campanhas') },
    { label: 'Playlists Cadastradas', value: dados.totalPlaylists ?? 0, icon: ListVideo, color: 'text-purple-400 bg-purple-500/15', onClick: () => navigate('/campanhas') },
    { label: 'Armazenamento Usado', value: formatBytes(dados.espacoUsadoBytes), icon: HardDrive, color: 'text-indigo-400 bg-indigo-500/15', onClick: () => navigate('/midias') },
    { label: 'Exibições (Hoje / Total)', value: `${dados.exibicoesHoje ?? 0} / ${dados.exibicoes ?? 0}`, icon: Eye, color: 'text-sky-400 bg-sky-500/15', onClick: () => navigate('/relatorios') },
    ...(isSuperAdmin
      ? [{ label: 'Clientes / Empresas', value: dados.totalEmpresas ?? 0, icon: Building2, color: 'text-teal-400 bg-teal-500/15', onClick: () => navigate('/empresas') }]
      : []),
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap justify-between items-center gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-100">Dashboard Operacional</h1>
          <p className="text-sm text-slate-400">Monitoramento em tempo real da sua rede de telas SAmídia</p>
        </div>
        <div className="flex items-center gap-2">
          <span className={`text-xs px-2.5 py-1 rounded-full border ${dados.ffmpegDisponivel ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30' : 'bg-amber-500/10 text-amber-400 border-amber-500/30'}`}>
            FFmpeg: {dados.ffmpegDisponivel ? 'Ativo' : 'Não instalado'}
          </span>
          <button
            onClick={() => fetchDashboard()}
            className="px-3 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-slate-300 hover:text-white text-sm flex items-center gap-1.5"
          >
            <RefreshCw size={15} /> Atualizar
          </button>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5 gap-4">
        {kpis.map((k) => {
          const Icon = k.icon;
          return (
            <button
              key={k.label}
              onClick={k.onClick}
              className="text-left bg-slate-800 rounded-xl p-4 border border-slate-700 hover:border-blue-500/50 transition-colors flex items-center gap-4"
            >
              <div className={`p-3 rounded-lg shrink-0 ${k.color}`}>
                <Icon className="w-6 h-6" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-400 truncate">{k.label}</p>
                <p className="text-xl font-bold text-slate-100 mt-0.5 truncate">{k.value}</p>
              </div>
            </button>
          );
        })}
      </div>

      {/* Histórico de Reprodução (7 dias) + Últimas Atividades */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-slate-800 border border-slate-700 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold text-slate-100 flex items-center gap-2">
              <Activity size={18} className="text-blue-400" /> Histórico de Reprodução (7 dias)
            </h2>
            <span className="text-xs text-slate-400">Proof of Play real</span>
          </div>
          <div className="flex items-end gap-2 h-44 pt-4">
            {(dados.historicoReproducao || []).map((dia) => {
              const pct = Math.max(4, Math.round(((dia.exibicoes || 0) / maxDia) * 100));
              return (
                <div key={dia.data} className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end">
                  <span className="text-xs font-mono text-slate-300">{dia.exibicoes}</span>
                  <div className="w-full bg-slate-900 rounded-t-md flex items-end h-32 overflow-hidden">
                    <div
                      className="w-full bg-gradient-to-t from-blue-600 to-cyan-400 rounded-t-md transition-all"
                      style={{ height: `${pct}%` }}
                      title={`${dia.data}: ${dia.exibicoes} exibições (${dia.falhas} falhas)`}
                    />
                  </div>
                  <span className="text-[11px] text-slate-400">{dia.data.slice(5)}</span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="bg-slate-800 border border-slate-700 rounded-xl p-5">
          <h2 className="text-base font-semibold text-slate-100 flex items-center gap-2 mb-4">
            <Clock size={18} className="text-orange-400" /> Últimas Atividades
          </h2>
          {!dados.ultimasAtividades || dados.ultimasAtividades.length === 0 ? (
            <p className="text-sm text-slate-400 py-8 text-center">Nenhuma atividade administrativa registrada ainda.</p>
          ) : (
            <div className="space-y-2.5 max-h-56 overflow-y-auto pr-1">
              {dados.ultimasAtividades.map((at) => (
                <div key={at.id} className="flex items-center justify-between text-sm bg-slate-900/60 border border-slate-700/60 rounded-lg px-3 py-2">
                  <div className="min-w-0">
                    <span className="font-medium text-slate-100">{at.acao}</span>
                    {at.entidade && <span className="text-xs text-blue-400 ml-2">({at.entidade})</span>}
                    <p className="text-xs text-slate-400 truncate">{at.usuario_nome || 'Sistema'}</p>
                  </div>
                  <span className="text-xs text-slate-400 shrink-0 ml-2">
                    {new Date(at.criado_em).toLocaleString('pt-BR')}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Reproduções Recentes */}
      <div className="bg-slate-800 border border-slate-700 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-700 flex justify-between items-center">
          <h2 className="text-base font-semibold text-slate-100">Exibições Recentes (Proof of Play)</h2>
          <button onClick={() => navigate('/relatorios')} className="text-xs text-blue-400 hover:underline">
            Ver relatório completo →
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-900/70 text-slate-400 text-xs uppercase">
              <tr>
                <th className="px-4 py-3">Horário</th>
                <th className="px-4 py-3">Tela</th>
                <th className="px-4 py-3">Mídia</th>
                <th className="px-4 py-3">Duração</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-700">
              {(!dados.reproducoesRecentes || dados.reproducoesRecentes.length === 0) ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                    Nenhuma reprodução registrada ainda. Abra o player em uma tela para iniciar o Proof of Play.
                  </td>
                </tr>
              ) : (
                dados.reproducoesRecentes.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-700/30">
                    <td className="px-4 py-2.5 text-slate-300">{new Date(r.inicio).toLocaleString('pt-BR')}</td>
                    <td className="px-4 py-2.5 text-slate-100 font-medium">{r.tv_nome || '-'}</td>
                    <td className="px-4 py-2.5 text-slate-300 truncate max-w-xs">{r.midia_nome || r.tipo}</td>
                    <td className="px-4 py-2.5 text-slate-300">{r.duracao || 0}s</td>
                    <td className="px-4 py-2.5">
                      {r.concluida ? (
                        <span className="inline-flex items-center gap-1 text-xs text-emerald-400">
                          <CheckCircle2 size={14} /> Concluída
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs text-red-400" title={r.erro || ''}>
                          <XCircle size={14} /> {r.erro ? 'Erro' : 'Interrompida'}
                        </span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
