import React from 'react';
import { NavLink } from 'react-router-dom';
import {
  LayoutDashboard,
  Monitor,
  Megaphone,
  Sparkles,
  FolderOpen,
  Building2,
  Users,
  BarChart3,
  Settings,
  LogOut,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';

const Sidebar = ({ onClose, collapsed = false, onToggleCollapse }) => {
  const { usuario, logout, isAdmin } = useAuth();

  const linkClass = ({ isActive }) =>
    `flex items-center ${collapsed ? 'md:justify-center' : ''} gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
      isActive
        ? 'bg-blue-600/15 text-blue-400 border border-blue-500/25'
        : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/60 border border-transparent'
    }`;

  const navItems = [
    { to: '/dashboard', icon: LayoutDashboard, label: 'Dashboard' },
    { to: '/tvs', icon: Monitor, label: 'Telas & TVs' },
    { to: '/campanhas', icon: Megaphone, label: 'Campanhas / Playlists' },
    { to: '/telas-dinamicas', icon: Sparkles, label: 'Telas Dinâmicas' },
    { to: '/midias', icon: FolderOpen, label: 'Biblioteca de Mídias' },
    ...(isAdmin
      ? [
          { to: '/empresas', icon: Building2, label: 'Clientes / Empresas' },
          { to: '/usuarios', icon: Users, label: 'Usuários' },
        ]
      : []),
    { to: '/relatorios', icon: BarChart3, label: 'Proof of Play' },
    { to: '/configuracoes', icon: Settings, label: 'Configurações' },
  ];

  return (
    <aside className="w-full h-full bg-slate-900 border-r border-slate-800 flex flex-col">
      {/* Brand */}
      <div className="h-14 flex items-center justify-between px-4 border-b border-slate-800">
        <div className="flex items-center gap-2.5 overflow-hidden">
          <span className="w-8 h-8 rounded-lg bg-gradient-to-br from-blue-600 to-orange-500 flex items-center justify-center font-black text-white text-sm shrink-0">
            SA
          </span>
          {!collapsed && (
            <span className="text-lg font-bold tracking-tight text-slate-100 truncate">
              SA<span className="text-orange-400">mídia</span>
            </span>
          )}
        </div>
        {onToggleCollapse && (
          <button
            onClick={onToggleCollapse}
            className="hidden md:flex p-1.5 text-slate-400 hover:text-slate-100 hover:bg-slate-800 rounded-lg"
            title={collapsed ? 'Expandir menu' : 'Recolher menu'}
          >
            {collapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
          </button>
        )}
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto py-4 px-3 space-y-1">
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink key={item.to} to={item.to} onClick={onClose} className={linkClass} title={item.label}>
              <Icon size={19} className="shrink-0" />
              <span className={collapsed ? 'md:hidden truncate' : 'truncate'}>{item.label}</span>
            </NavLink>
          );
        })}
      </nav>

      {/* User Info */}
      {usuario && (
        <div className="p-3 border-t border-slate-800 bg-slate-900">
          <div className={`flex items-center ${collapsed ? 'md:justify-center' : 'justify-between'} gap-2`}>
            <div className={`min-w-0 ${collapsed ? 'md:hidden' : ''}`}>
              <p className="text-sm font-medium text-slate-100 truncate">{usuario.nome}</p>
              <p className="text-xs text-blue-400 truncate">{usuario.role}</p>
            </div>
            <button
              onClick={logout}
              className="p-2 text-slate-400 hover:text-red-400 hover:bg-slate-800 rounded-lg transition-colors shrink-0"
              title="Sair"
            >
              <LogOut size={18} />
            </button>
          </div>
        </div>
      )}
    </aside>
  );
};

export default Sidebar;
