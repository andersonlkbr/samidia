import React, { useState, useEffect } from 'react';
import { Plus, Pencil, Trash2, Users as UsersIcon, X, CheckCircle, Ban } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../api/client';
import { useAuth } from '../contexts/AuthContext';

export default function Usuarios() {
  const [usuarios, setUsuarios] = useState([]);
  const [empresas, setEmpresas] = useState([]);
  const [loading, setLoading] = useState(true);
  const { isSuperAdmin, isAdmin } = useAuth();

  const [showModal, setShowModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [selectedUsuario, setSelectedUsuario] = useState(null);
  const [formData, setFormData] = useState({ nome: '', email: '', senha: '', role: 'operador', empresa_id: '', ativo: true });

  useEffect(() => {
    fetchUsuarios();
    if (isSuperAdmin || isAdmin) api.get('/empresa').then((r) => setEmpresas(r.data || [])).catch(() => {});
  }, [isSuperAdmin, isAdmin]);

  const fetchUsuarios = async () => {
    try {
      setLoading(true);
      const res = await api.get('/usuario');
      setUsuarios(res.data || []);
    } catch {
      toast.error('Erro ao carregar usuários');
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    try {
      const payload = { ...formData };
      if (selectedUsuario) {
        if (!payload.senha) delete payload.senha;
        await api.put(`/usuario/${selectedUsuario.id}`, payload);
        toast.success('Usuário atualizado!');
      } else {
        await api.post('/usuario', payload);
        toast.success('Usuário criado!');
      }
      setShowModal(false);
      fetchUsuarios();
    } catch (err) {
      toast.error(err.response?.data?.erro || 'Erro ao salvar usuário');
    }
  };

  const handleDelete = async () => {
    try {
      await api.delete(`/usuario/${selectedUsuario.id}`);
      toast.success('Usuário desativado');
      setShowDeleteModal(false);
      fetchUsuarios();
    } catch (err) {
      toast.error(err.response?.data?.erro || 'Erro ao desativar usuário');
    }
  };

  if (!isSuperAdmin && !isAdmin) return <div className="p-8 text-slate-300">Acesso negado.</div>;

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-2xl font-bold text-slate-100 flex items-center gap-2">
            <UsersIcon className="w-7 h-7 text-blue-500" /> Usuários & Permissões
          </h1>
          <p className="text-sm text-slate-400">Gerencie administradores e operadores da plataforma</p>
        </div>
        <button
          onClick={() => {
            setSelectedUsuario(null);
            setFormData({ nome: '', email: '', senha: '', role: 'operador', empresa_id: empresas[0]?.id || '', ativo: true });
            setShowModal(true);
          }}
          className="bg-blue-600 hover:bg-blue-700 text-white rounded-lg px-4 py-2 text-sm font-medium flex items-center gap-2"
        >
          <Plus size={18} /> Novo Usuário
        </button>
      </div>

      <div className="bg-slate-800 border border-slate-700 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-900/70 border-b border-slate-700 text-slate-400 text-xs uppercase">
              <tr>
                <th className="px-5 py-3.5">Nome</th>
                <th className="px-5 py-3.5">E-mail</th>
                <th className="px-5 py-3.5">Perfil</th>
                {isSuperAdmin && <th className="px-5 py-3.5">Empresa</th>}
                <th className="px-5 py-3.5">Status</th>
                <th className="px-5 py-3.5 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-700">
              {loading ? (
                <tr><td colSpan={6} className="px-5 py-8 text-center text-slate-400">Carregando...</td></tr>
              ) : (
                usuarios.map((user) => (
                  <tr key={user.id} className="hover:bg-slate-700/30">
                    <td className="px-5 py-3.5 text-slate-100 font-medium">{user.nome}</td>
                    <td className="px-5 py-3.5 text-slate-300">{user.email}</td>
                    <td className="px-5 py-3.5">
                      <span className="px-2.5 py-0.5 rounded-full text-xs bg-blue-500/15 text-blue-400 border border-blue-500/20">
                        {user.role}
                      </span>
                    </td>
                    {isSuperAdmin && <td className="px-5 py-3.5 text-slate-300">{user.empresa_nome || user.empresa?.nome || '-'}</td>}
                    <td className="px-5 py-3.5">
                      {Boolean(user.ativo) ? (
                        <span className="inline-flex items-center gap-1 text-emerald-400 text-xs"><CheckCircle size={14} /> Ativo</span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-red-400 text-xs"><Ban size={14} /> Inativo</span>
                      )}
                    </td>
                    <td className="px-5 py-3.5 flex justify-end gap-1">
                      <button
                        onClick={() => {
                          setSelectedUsuario(user);
                          setFormData({ nome: user.nome, email: user.email, senha: '', role: user.role, empresa_id: user.empresa_id || '', ativo: Boolean(user.ativo) });
                          setShowModal(true);
                        }}
                        className="p-2 text-slate-400 hover:text-blue-400 rounded-lg hover:bg-slate-700"
                      >
                        <Pencil size={17} />
                      </button>
                      <button
                        onClick={() => { setSelectedUsuario(user); setShowDeleteModal(true); }}
                        className="p-2 text-slate-400 hover:text-red-400 rounded-lg hover:bg-slate-700"
                      >
                        <Trash2 size={17} />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {showModal && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center p-4 z-50">
          <div className="bg-slate-800 rounded-xl w-full max-w-md border border-slate-700">
            <div className="flex justify-between items-center p-4 border-b border-slate-700">
              <h3 className="text-lg font-semibold text-slate-100">{selectedUsuario ? 'Editar Usuário' : 'Novo Usuário'}</h3>
              <button onClick={() => setShowModal(false)} className="text-slate-400 hover:text-white"><X size={20} /></button>
            </div>
            <form onSubmit={handleSave} className="p-4 space-y-3.5 text-sm">
              <input required value={formData.nome} onChange={(e) => setFormData({ ...formData, nome: e.target.value })} placeholder="Nome" className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-100" />
              <input required type="email" value={formData.email} onChange={(e) => setFormData({ ...formData, email: e.target.value })} placeholder="E-mail" className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-100" />
              <input type="password" required={!selectedUsuario} value={formData.senha} onChange={(e) => setFormData({ ...formData, senha: e.target.value })} placeholder={selectedUsuario ? 'Nova senha (vazio = manter)' : 'Senha (mín. 6 caracteres)'} className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-100" />
              {isSuperAdmin && (
                <>
                  <select value={formData.role} onChange={(e) => setFormData({ ...formData, role: e.target.value })} className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-100">
                    <option value="operador">Operador</option>
                    <option value="admin">Admin</option>
                    <option value="super_admin">Super Admin</option>
                  </select>
                  <select value={formData.empresa_id} onChange={(e) => setFormData({ ...formData, empresa_id: e.target.value })} className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-100">
                    <option value="">Selecione a empresa</option>
                    {empresas.map((emp) => <option key={emp.id} value={emp.id}>{emp.nome}</option>)}
                  </select>
                </>
              )}
              {selectedUsuario && (
                <label className="flex items-center gap-2 text-xs text-slate-200">
                  <input type="checkbox" checked={formData.ativo} onChange={(e) => setFormData({ ...formData, ativo: e.target.checked })} /> Conta Ativa
                </label>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowModal(false)} className="px-4 py-2 text-slate-300">Cancelar</button>
                <button type="submit" className="bg-blue-600 hover:bg-blue-700 text-white rounded-lg px-4 py-2 font-medium">Salvar</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showDeleteModal && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center p-4 z-50">
          <div className="bg-slate-800 rounded-xl w-full max-w-sm border border-slate-700 p-6 text-center">
            <Ban className="w-10 h-10 text-red-500 mx-auto mb-3" />
            <h3 className="text-lg font-bold text-slate-100 mb-2">Desativar Usuário?</h3>
            <p className="text-sm text-slate-400 mb-5">Desativar o acesso de "{selectedUsuario?.nome}"?</p>
            <div className="flex justify-center gap-3">
              <button onClick={() => setShowDeleteModal(false)} className="px-4 py-2 text-sm text-slate-300">Cancelar</button>
              <button onClick={handleDelete} className="bg-red-600 hover:bg-red-700 text-white rounded-lg px-4 py-2 text-sm font-medium">Desativar</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
