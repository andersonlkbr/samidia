import React, { useState } from 'react';
import { Outlet } from 'react-router-dom';
import { Menu, Sun, Moon, Activity } from 'lucide-react';
import Sidebar from './Sidebar';
import { useTheme } from '../../contexts/ThemeContext';

const Layout = () => {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const { isDark, toggleTheme } = useTheme();

  return (
    <div className="flex min-h-screen bg-slate-950 text-slate-100">
      {/* Mobile Header */}
      <header className="md:hidden fixed top-0 left-0 right-0 h-16 bg-slate-900 border-b border-slate-700 z-40 flex items-center px-4 justify-between no-print">
        <div className="flex items-center gap-2">
          <span className="w-8 h-8 rounded-lg bg-gradient-to-br from-blue-600 to-orange-500 flex items-center justify-center font-black text-white text-sm">
            SA
          </span>
          <h1 className="text-lg font-bold text-slate-100">SAmídia</h1>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={toggleTheme}
            className="p-2 text-slate-400 hover:text-slate-100 rounded-lg hover:bg-slate-800"
            title={isDark ? 'Tema Claro' : 'Tema Escuro'}
          >
            {isDark ? <Sun size={20} /> : <Moon size={20} />}
          </button>
          <button
            onClick={() => setIsSidebarOpen(true)}
            className="p-2 text-slate-400 hover:text-slate-100 rounded-lg hover:bg-slate-800"
            aria-label="Abrir menu"
          >
            <Menu size={24} />
          </button>
        </div>
      </header>

      {/* Overlay Mobile */}
      {isSidebarOpen && (
        <div
          className="fixed inset-0 bg-black/60 z-40 md:hidden no-print"
          onClick={() => setIsSidebarOpen(false)}
        />
      )}

      {/* Sidebar Container */}
      <div
        className={`fixed inset-y-0 left-0 z-50 transform transition-all duration-200 ease-in-out md:translate-x-0 no-print ${
          collapsed ? 'md:w-20' : 'md:w-64'
        } w-64 ${isSidebarOpen ? 'translate-x-0' : '-translate-x-full'}`}
      >
        <Sidebar
          collapsed={collapsed}
          onToggleCollapse={() => setCollapsed((c) => !c)}
          onClose={() => setIsSidebarOpen(false)}
        />
      </div>

      {/* Main Content */}
      <div className={`flex-1 flex flex-col min-w-0 transition-all duration-200 ${collapsed ? 'md:ml-20' : 'md:ml-64'}`}>
        {/* Topbar Desktop */}
        <header className="hidden md:flex h-14 bg-slate-900/90 border-b border-slate-800 items-center justify-between px-6 sticky top-0 z-30 no-print">
          <div className="text-xs text-slate-400">
            Plataforma Profissional de Digital Signage <span className="text-blue-400 font-semibold">v3.0</span>
          </div>
          <div className="flex items-center gap-3">
            <a
              href="/diagnostico.html"
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-slate-300 hover:text-blue-400 transition-colors"
            >
              <Activity size={14} /> Diagnóstico do Player
            </a>
            <button
              onClick={toggleTheme}
              className="p-2 rounded-lg bg-slate-800 border border-slate-700 text-slate-300 hover:text-amber-400 transition-colors"
              title={isDark ? 'Alternar para Tema Claro' : 'Alternar para Tema Escuro'}
            >
              {isDark ? <Sun size={16} /> : <Moon size={16} />}
            </button>
          </div>
        </header>

        <main className="flex-1 w-full max-w-full overflow-y-auto p-4 pt-20 md:p-6 md:pt-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
};

export default Layout;
