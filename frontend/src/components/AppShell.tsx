import { ReactNode, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { DEMO_MODE } from '../lib/demo';
import { Icon, IconName } from './Icon';
import { canAccess, labelFor } from '../lib/roles';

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
      <span className="btn-gradient inline-flex h-9 w-9 items-center justify-center rounded-xl">
        <Icon name="snowflake" className="h-5 w-5" />
      </span>
      <span className="leading-tight">
        <span className="block font-display text-base font-bold text-gradient">WinterAid</span>
        <span className="block text-[11px] font-medium text-slate-500">Relief operations</span>
      </span>
    </Link>
  );
}

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const { user, logout } = useAuth();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  // navigate first so ProtectedRoute's redirect can't race the sign-out
  const signOut = () => { navigate('/login', { replace: true }); logout(); };
  const roles = user?.roles ?? [];
  const sections = NAV_SECTIONS.map((s) => ({
    ...s,
    items: s.items.filter((i) => canAccess(i.to, roles)).map((i) => ({ ...i, label: labelFor(i.to, i.label, roles) })),
  })).filter((s) => s.items.length > 0);
  const isActive = (path: string) => pathname === path || pathname.startsWith(path + '/');
  const initials = (user?.username || '?').split(/\s+/).filter((w) => /^[a-z0-9]/i.test(w)).map((w) => w[0]).join('').slice(0, 2).toUpperCase() || '?';

  return (
    <div className="flex h-full flex-col bg-white/80 px-3 py-5 backdrop-blur-xl">
      <Brand />

      <nav aria-label="Main" className="mt-8 flex-1 space-y-6 overflow-y-auto">
        {sections.map((section) => (
          <div key={section.title}>
            <p className="px-3 text-[11px] font-bold uppercase tracking-[0.16em] text-slate-400">{section.title}</p>
            <ul className="mt-2 space-y-1">
              {section.items.map((item) => {
                const active = isActive(item.to);
                return (
                  <li key={item.to}>
                    <Link
                      to={item.to}
                      onClick={onNavigate}
                      aria-current={active ? 'page' : undefined}
                      className={`group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                        active ? 'btn-gradient' : 'text-slate-600 hover:bg-blue-50 hover:text-blue-700'
                      }`}
                    >
                      <Icon name={item.icon} className={`h-5 w-5 ${active ? 'text-white' : 'text-slate-400 group-hover:text-blue-600'}`} />
                      {item.label}
                      {active && <span className="ml-auto h-1.5 w-1.5 rounded-full bg-white/80" />}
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
          <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs font-medium text-amber-700 ring-1 ring-amber-200">
            Local demo mode · DynamoDB Local
          </p>
        )}
        <div className="flex items-center gap-3 rounded-2xl bg-slate-50 p-3 ring-1 ring-slate-200">
          <span className="btn-gradient inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold">
            {initials}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-bold text-slate-900">{user?.username}</p>
            <p className="truncate text-xs font-medium text-blue-600">{formatRole(user?.role)}</p>
          </div>
          <button
            onClick={signOut}
            title="Sign out"
            aria-label="Sign out"
            className="rounded-lg p-2 text-slate-400 hover:bg-white hover:text-rose-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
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
    <div className="bg-frost min-h-screen text-slate-900">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-slate-200/70 lg:block">
        <SidebarContent />
      </aside>

      {/* Mobile top bar + drawer */}
      <header className="glass sticky top-0 z-20 flex h-14 items-center justify-between px-4 lg:hidden">
        <Brand />
        <button
          type="button"
          onClick={() => setMenuOpen(true)}
          aria-label="Open navigation"
          aria-expanded={menuOpen}
          className="rounded-lg p-2 text-slate-600 hover:bg-blue-50 hover:text-blue-700"
        >
          <Icon name="menu" />
        </button>
      </header>

      {menuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true">
          <div className="absolute inset-0 bg-slate-900/30 backdrop-blur-sm" onClick={() => setMenuOpen(false)} />
          <div className="relative h-full w-72 max-w-[85%] bg-white shadow-2xl">
            <button
              type="button"
              onClick={() => setMenuOpen(false)}
              aria-label="Close navigation"
              className="absolute right-3 top-5 z-10 rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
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
