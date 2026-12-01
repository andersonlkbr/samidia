import { useState, useEffect } from 'react';
import { Settings, Shield, Database, Server, Rss, Save, Download } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import api from '../api/client';
import toast from 'react-hot-toast';

export default function Configuracoes() {
  const { usuario, isAdmin, isSuperAdmin } = useAuth();
  const [senhaAtual, setSenhaAtual] = useState('');
  const [novaSenha, setNovaSenha] = useState('');
  const [confirmarSenha, setConfirmarSenha] = useState('');
  const [savingPwd, setSavingPwd] = useState(false);

  const [sistema, setSistema] = useState(null);
  const [geral, setGeral] = useState({
    rss_feeds_text: '',
    clima_cidade_padrao: 'Porteiras',
    clima_estado_padrao: 'CE',
    contingencia_titulo: '',
    contingencia_subtitulo: '',
    heartbeat_padrao: 30,
    sync_padrao: 120,
  });
  const [auditoria, setAuditoria] = useState([]);

  useEffect(() => {
    api.get('/configuracoes').then((r) => {
      const g = r.data.geral || {};
      setSistema(r.data.sistema);
      setGeral({
        rss_feeds_text: (g.rss_feeds || []).join('\n'),
        clima_cidade_padrao: g.clima_cidade_padrao || 'Porteiras',
        clima_estado_padrao: g.clima_estado_padrao || 'CE',
        contingencia_titulo: g.contingencia_titulo || '',
        contingencia_subtitulo: g.contingencia_subtitulo || '',
        heartbeat_padrao: g.heartbeat_padrao || 30,
        sync_padrao: g.sync_padrao || 120,
      });
    }).catch(() => {});

    if (isAdmin) {
      api.get('/configuracoes/auditoria?limit=30').then((r) => setAuditoria(r.data || [])).catch(() => {});
    }
  }, [isAdmin]);

  const handleMudarSenha = async (e) => {
    e.preventDefault();
    if (novaSenha !== confirmarSenha) return toast.error('As novas senhas não coincidem');
    setSavingPwd(true);
    try {
      await api.put('/auth/senha', { senha_atual: senhaAtual, nova_senha: novaSenha });
      toast.success('Senha atualizada com sucesso!');
      setSenhaAtual('');
      setNovaSenha('');
      setConfirmarSenha('');
    } catch (err) {
      toast.error(err.response?.data?.erro || 'Erro ao atualizar senha');
    } finally {
      setSavingPwd(false);
    }
  };

  const handleSaveGeral = async (e) => {
    e.preventDefault();
    try {
      const rss_feeds = geral.rss_feeds_text.split('\n').map((s) => s.trim()).filter(Boolean);
      await api.put('/configuracoes', { ...geral, rss_feeds });
      toast.success('Configurações gerais salvas!');
    } catch (err) {
      toast.error(err.response?.data?.erro || 'Erro ao salvar configurações');
    }
  };

  const handleDownloadBackup = () => {
    const token = localStorage.getItem('samidia_token') || '';
    window.open(`/api/configuracoes/backup?access_token=${encodeURIComponent(token)}`, '_blank');
  };

  return (
    <div className="space-y-6 max-w-5xl">
      <div>
        <h1 className="text-2xl font-bold text-slate-100 flex items-center gap-2">
          <Settings className="w-7 h-7 text-blue-400" /> Configurações & Segurança
        </h1>
        <p className="text-sm text-slate-400">Conta pessoal, feeds RSS, clima, saúde do servidor, backup e auditoria</p>
      </div>

      {/* Status do Servidor */}
      {sistema && (
        <div className="bg-slate-800 border border-slate-700 rounded-xl p-5 grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
          <div><span className="text-slate-400 block">Versão SAmídia</span><span className="text-slate-100 font-semibold text-sm">{sistema.versao} (Node {sistema.node})</span></div>
          <div><span className="text-slate-400 block">Memória / Uptime</span><span className="text-slate-100 font-semibold text-sm">{sistema.memoria_mb} MB • {Math.floor(sistema.uptime_segundos / 60)} min</span></div>
          <div><span className="text-slate-400 block">FFmpeg Transcoding</span><span className={`font-semibold text-sm ${sistema.media_queue?.ffmpeg_disponivel ? 'text-emerald-400' : 'text-amber-400'}`}>{sistema.media_queue?.ffmpeg_disponivel ? 'Ativo' : 'Não instalado'}</span></div>
          <div><span className="text-slate-400 block">Storage</span><span className="text-slate-100 font-semibold text-sm">{sistema.r2_configurado ? 'Cloudflare R2' : 'Disco Local VPS'}</span></div>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Conta */}
        <div className="bg-slate-800 rounded-xl p-5 border border-slate-700 space-y-4">
          <h2 className="text-base font-semibold text-slate-100 flex items-center gap-2"><Shield size={18} className="text-blue-400" /> Minha Conta & Senha</h2>
          <div className="text-xs bg-slate-900 rounded-lg p-3 space-y-1 text-slate-300">
            <div><b>Nome:</b> {usuario?.nome}</div>
            <div><b>E-mail:</b> {usuario?.email}</div>
            <div><b>Perfil:</b> {usuario?.role} {usuario?.empresa_nome ? `(${usuario.empresa_nome})` : ''}</div>
          </div>
          <form onSubmit={handleMudarSenha} className="space-y-3 text-sm">
            <input type="password" required value={senhaAtual} onChange={(e) => setSenhaAtual(e.target.value)} placeholder="Senha atual" className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-100" />
            <input type="password" required minLength={6} value={novaSenha} onChange={(e) => setNovaSenha(e.target.value)} placeholder="Nova senha (mín. 6 caracteres)" className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-100" />
            <input type="password" required minLength={6} value={confirmarSenha} onChange={(e) => setConfirmarSenha(e.target.value)} placeholder="Confirmar nova senha" className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-100" />
            <button type="submit" disabled={savingPwd} className="w-full bg-blue-600 hover:bg-blue-700 text-white py-2 rounded-lg font-medium disabled:opacity-50">
              {savingPwd ? 'Salvando...' : 'Atualizar Senha'}
            </button>
          </form>
        </div>

        {/* Configurações Gerais */}
        {isAdmin && (
          <div className="bg-slate-800 rounded-xl p-5 border border-slate-700 space-y-4">
            <h2 className="text-base font-semibold text-slate-100 flex items-center gap-2"><Rss size={18} className="text-orange-400" /> Widgets & Padrões do Player</h2>
            <p className="text-xs text-slate-400">
              Cada TV busca automaticamente o <b>clima e as notícias da sua própria cidade/estado</b>. Os campos abaixo servem como padrão de fallback para telas sem região definida.
            </p>
            <form onSubmit={handleSaveGeral} className="space-y-3 text-sm">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Fontes RSS Autorizadas (1 URL por linha)</label>
                <textarea rows={3} value={geral.rss_feeds_text} onChange={(e) => setGeral({ ...geral, rss_feeds_text: e.target.value })} className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-100 font-mono" />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <input value={geral.clima_cidade_padrao} onChange={(e) => setGeral({ ...geral, clima_cidade_padrao: e.target.value })} placeholder="Cidade padrão" className="col-span-2 bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-100" />
                <input maxLength={2} value={geral.clima_estado_padrao} onChange={(e) => setGeral({ ...geral, clima_estado_padrao: e.target.value.toUpperCase() })} placeholder="UF" className="bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-100" />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Heartbeat Padrão (s)</label>
                  <input type="number" min={10} value={geral.heartbeat_padrao} onChange={(e) => setGeral({ ...geral, heartbeat_padrao: Number(e.target.value) })} className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-slate-100" />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Sync Padrão (s)</label>
                  <input type="number" min={30} value={geral.sync_padrao} onChange={(e) => setGeral({ ...geral, sync_padrao: Number(e.target.value) })} className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-slate-100" />
                </div>
              </div>
              <button type="submit" className="w-full bg-emerald-600 hover:bg-emerald-700 text-white py-2 rounded-lg font-medium flex items-center justify-center gap-2">
                <Save size={16} /> Salvar Configurações Gerais
              </button>
            </form>
          </div>
        )}
      </div>

      {/* Backup & Auditoria */}
      {isSuperAdmin && (
        <div className="bg-slate-800 border border-slate-700 rounded-xl p-5 flex flex-wrap justify-between items-center gap-4">
          <div className="flex items-center gap-3">
            <Database className="w-8 h-8 text-blue-400" />
            <div>
              <h3 className="text-base font-semibold text-slate-100">Backup do Banco de Dados SQLite</h3>
              <p className="text-xs text-slate-400">Executa checkpoint seguro do modo WAL e baixa uma cópia íntegra do banco de dados.</p>
            </div>
          </div>
          <button onClick={handleDownloadBackup} className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg text-sm font-medium flex items-center gap-2">
            <Download size={16} /> Baixar Backup (.sqlite)
          </button>
        </div>
      )}

      {isAdmin && (
        <div className="bg-slate-800 border border-slate-700 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-700 flex items-center gap-2">
            <Server size={16} className="text-blue-400" />
            <h3 className="text-sm font-semibold text-slate-100">Logs de Auditoria Recentes</h3>
          </div>
          <div className="overflow-x-auto max-h-72 overflow-y-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-900 text-slate-400">
                <tr>
                  <th className="px-4 py-2.5">Data/Hora</th>
                  <th className="px-4 py-2.5">Usuário</th>
                  <th className="px-4 py-2.5">Ação</th>
                  <th className="px-4 py-2.5">Entidade</th>
                  <th className="px-4 py-2.5">IP</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-700">
                {auditoria.map((a) => (
                  <tr key={a.id}>
                    <td className="px-4 py-2 text-slate-400">{new Date(a.criado_em).toLocaleString('pt-BR')}</td>
                    <td className="px-4 py-2 text-slate-200">{a.usuario_nome || 'Sistema'}</td>
                    <td className="px-4 py-2 font-medium text-blue-300">{a.acao}</td>
                    <td className="px-4 py-2 text-slate-300">{a.entidade || '-'}</td>
                    <td className="px-4 py-2 font-mono text-slate-400">{a.ip || '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
