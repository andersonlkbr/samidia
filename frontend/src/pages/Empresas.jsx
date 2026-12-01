import React, { useState, useEffect } from 'react';
import { Plus, Pencil, Trash2, Building2, X } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../api/client';
import { useAuth } from '../contexts/AuthContext';

export default function Empresas() {
  const [empresas, setEmpresas] = useState([]);
  const [loading, setLoading] = useState(true);
  const { isSuperAdmin, isAdmin } = useAuth();

  const [showModal, setShowModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [selectedEmpresa, setSelectedEmpresa] = useState(null);
  const [nome, setNome] = useState('');

  useEffect(() => {
    fetchEmpresas();
  }, []);

  const fetchEmpresas = async () => {
    try {
      setLoading(true);
      const res = await api.get('/empresa');
      setEmpresas(res.data || []);
    } catch {
      toast.error('Erro ao carregar clientes');
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    try {
      if (selectedEmpresa) {
        await api.put(`/empresa/${selectedEmpresa.id}`, { nome });
        toast.success('Empresa atualizada!');
      } else {
        await api.post('/empresa', { nome });
        toast.success('Empresa criada!');
      }
      setShowModal(false);
      fetchEmpresas();
    } catch (err) {
      toast.error(err.response?.data?.erro || 'Erro ao salvar empresa');
    }
  };

  const handleDelete = async () => {
    try {
      await api.delete(`/empresa/${selectedEmpresa.id}`);
      toast.success('Empresa excluída');
      setShowDeleteModal(false);
      fetchEmpresas();
    } catch (err) {
      toast.error(err.response?.data?.erro || 'Erro ao excluir empresa');
    }
  };

  if (!isSuperAdmin && !isAdmin) {
    return <div className="p-8 text-slate-300">Acesso negado.</div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-2xl font-bold text-slate-100 flex items-center gap-2">
            <Building2 className="w-7 h-7 text-blue-500" /> Clientes / Empresas
          </h1>
          <p className="text-sm text-slate-400">Isolamento multi-tenant de telas, campanhas e usuários</p>
        </div>
        {isSuperAdmin && (
          <button
            onClick={() => { setSelectedEmpresa(null); setNome(''); setShowModal(true); }}
            className="bg-blue-600 hover:bg-blue-700 text-white rounded-lg px-4 py-2 text-sm font-medium flex items-center gap-2"
          >
            <Plus size={18} /> Nova Empresa
          </button>
        )}
      </div>

      <div className="bg-slate-800 border border-slate-700 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-900/70 border-b border-slate-700 text-slate-400 text-xs uppercase">
              <tr>
                <th className="px-5 py-3.5">Nome</th>
                <th className="px-5 py-3.5 text-center">Telas</th>
                <th className="px-5 py-3.5 text-center">Campanhas</th>
                <th className="px-5 py-3.5 text-center">Mídias Ativas</th>
                <th className="px-5 py-3.5 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-700">
              {loading ? (
                <tr><td colSpan={5} className="px-5 py-8 text-center text-slate-400">Carregando...</td></tr>
              ) : empresas.length === 0 ? (
                <tr><td colSpan={5} className="px-5 py-8 text-center text-slate-400">Nenhuma empresa cadastrada.</td></tr>
              ) : (
                empresas.map((emp) => (
                  <tr key={emp.id} className="hover:bg-slate-700/30">
                    <td className="px-5 py-3.5 text-slate-100 font-medium">{emp.nome}</td>
                    <td className="px-5 py-3.5 text-slate-300 text-center">{emp.total_tvs ?? emp.resumo?.tvs ?? 0}</td>
                    <td className="px-5 py-3.5 text-slate-300 text-center">{emp.total_campanhas ?? emp.resumo?.campanhas ?? 0}</td>
                    <td className="px-5 py-3.5 text-slate-300 text-center">{emp.total_midias_ativas ?? emp.resumo?.midias ?? 0}</td>
                    <td className="px-5 py-3.5 flex justify-end gap-1">
                      <button onClick={() => { setSelectedEmpresa(emp); setNome(emp.nome); setShowModal(true); }} className="p-2 text-slate-400 hover:text-blue-400 rounded-lg hover:bg-slate-700"><Pencil size={17} /></button>
                      {isSuperAdmin && (
                        <button onClick={() => { setSelectedEmpresa(emp); setShowDeleteModal(true); }} className="p-2 text-slate-400 hover:text-red-400 rounded-lg hover:bg-slate-700"><Trash2 size={17} /></button>
                      )}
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
              <h3 className="text-lg font-semibold text-slate-100">{selectedEmpresa ? 'Editar Empresa' : 'Nova Empresa'}</h3>
              <button onClick={() => setShowModal(false)} className="text-slate-400 hover:text-white"><X size={20} /></button>
            </div>
            <form onSubmit={handleSave} className="p-4 space-y-4">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Nome da Empresa</label>
                <input required value={nome} onChange={(e) => setNome(e.target.value)} className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100" />
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setShowModal(false)} className="px-4 py-2 text-sm text-slate-300">Cancelar</button>
                <button type="submit" className="bg-blue-600 hover:bg-blue-700 text-white rounded-lg px-4 py-2 text-sm font-medium">Salvar</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showDeleteModal && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center p-4 z-50">
          <div className="bg-slate-800 rounded-xl w-full max-w-sm border border-slate-700 p-6 text-center">
            <Trash2 className="w-10 h-10 text-red-500 mx-auto mb-3" />
            <h3 className="text-lg font-bold text-slate-100 mb-2">Excluir Empresa?</h3>
            <p className="text-sm text-slate-400 mb-5">Deseja excluir "{selectedEmpresa?.nome}"?</p>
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
