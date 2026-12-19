import { ReactNode, useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { DEMO_MODE } from '../lib/demo';
import { Icon, IconName } from './Icon';

const NAV_SECTIONS: { title: string; items: { to: string; label: string; icon: IconName }[] }[] = [
  {
    title: 'Overview',
    items: [{ to: '/dashboard', label: 'Operations', icon: 'home' }],
  },
  {
    title: 'Intelligence',
    items: [
      { to: '/coldwave', label: 'ColdWave Radar', icon: 'snowflake' },
      { to: '/dispatch', label: 'Map & Dispatch', icon: 'map' },
      { to: '/simulator', label: 'What-If Simulator', icon: 'flask' },
    ],
  },
  {
    title: 'Logistics',
    items: [
      { to: '/inventory', label: 'Inventory', icon: 'box' },
      { to: '/requests', label: 'Shelter Requests', icon: 'clipboard' },
      { to: '/deliveries', label: 'Deliveries', icon: 'truck' },
    ],
  },
];

const formatRole = (role?: string) => (role ? role.replace('_', ' ').toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()) : '');

function Brand() {
  return (
    <Link to="/dashboard" className="flex items-center gap-3 px-2">
      <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-sky-400 to-indigo-500 text-white shadow-lg shadow-sky-500/20">
        <Icon name="snowflake" className="h-5 w-5" />
      </span>
      <span className="leading-tight">
        <span className="block text-base font-bold tracking-tight text-white">WinterAid</span>
        <span className="block text-[11px] font-medium uppercase tracking-wider text-sky-300/80">Relief Ops</span>
      </span>
    </Link>
  );
}

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const { user, logout } = useAuth();
  const { pathname } = useLocation();
  const isActive = (path: string) => pathname === path || pathname.startsWith(path + '/');
  const initials = (user?.username || '?').split(/\s+/).filter((w) => /^[a-z0-9]/i.test(w)).map((w) => w[0]).join('').slice(0, 2).toUpperCase() || '?';

  return (
    <div className="flex h-full flex-col bg-slate-900 px-3 py-5">
      <Brand />

      <nav aria-label="Main" className="mt-8 flex-1 space-y-6 overflow-y-auto">
        {NAV_SECTIONS.map((section) => (
          <div key={section.title}>
            <p className="px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-500">{section.title}</p>
            <ul className="mt-2 space-y-1">
              {section.items.map((item) => {
                const active = isActive(item.to);
                return (
                  <li key={item.to}>
                    <Link
                      to={item.to}
                      onClick={onNavigate}
                      aria-current={active ? 'page' : undefined}
                      className={`group flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                        active ? 'bg-sky-500/15 text-white' : 'text-slate-400 hover:bg-slate-800 hover:text-white'
                      }`}
                    >
                      <Icon name={item.icon} className={`h-5 w-5 ${active ? 'text-sky-300' : 'text-slate-500 group-hover:text-slate-300'}`} />
                      {item.label}
                      {active && <span className="ml-auto h-1.5 w-1.5 rounded-full bg-sky-400" />}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="mt-6 space-y-3">
        {DEMO_MODE && (
          <p className="rounded-lg border border-amber-400/30 bg-amber-400/10 px-3 py-2 text-xs text-amber-200">
            Local demo mode · DynamoDB Local
          </p>
        )}
        <div className="flex items-center gap-3 rounded-xl bg-slate-800/60 p-3">
          <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-700 text-xs font-semibold text-slate-200">
            {initials}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-white">{user?.username}</p>
            <p className="truncate text-xs text-sky-300">{formatRole(user?.role)}</p>
          </div>
          <button
            onClick={logout}
            title="Sign out"
            aria-label="Sign out"
            className="rounded-lg p-2 text-slate-400 hover:bg-slate-700 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
          >
            <Icon name="logout" className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMenuOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menuOpen]);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-slate-800 lg:block">
        <SidebarContent />
      </aside>

      {/* Mobile top bar + drawer */}
      <header className="sticky top-0 z-20 flex h-14 items-center justify-between bg-slate-900 px-4 lg:hidden">
        <Brand />
        <button
          type="button"
          onClick={() => setMenuOpen(true)}
          aria-label="Open navigation"
          aria-expanded={menuOpen}
          className="rounded-lg p-2 text-slate-300 hover:bg-slate-800 hover:text-white"
        >
          <Icon name="menu" />
        </button>
      </header>

      {menuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true">
          <div className="absolute inset-0 bg-slate-950/60 backdrop-blur-sm" onClick={() => setMenuOpen(false)} />
          <div className="relative h-full w-72 max-w-[85%] shadow-2xl">
            <button
              type="button"
              onClick={() => setMenuOpen(false)}
              aria-label="Close navigation"
              className="absolute right-3 top-5 z-10 rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-white"
            >
              <Icon name="close" />
            </button>
            <SidebarContent onNavigate={() => setMenuOpen(false)} />
          </div>
        </div>
      )}

      <main className="lg:pl-64">{children}</main>
    </div>
  );
}
