import { ReactNode, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../lib/auth';

const NAV_ITEMS = [
  { to: '/dashboard', label: 'Operations' },
  { to: '/coldwave', label: 'ColdWave Radar' },
  { to: '/dispatch', label: 'Map & Dispatch' },
  { to: '/simulator', label: 'Simulator' },
  { to: '/inventory', label: 'Inventory' },
  { to: '/requests', label: 'Requests' },
  { to: '/deliveries', label: 'Deliveries' },
];

export function AppShell({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);

  const isActive = (path: string) =>
    location.pathname === path || location.pathname.startsWith(path + '/');

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <nav className="bg-slate-900 text-white shadow-sm border-b border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between h-16 items-center">
            <div className="flex items-center space-x-8">
              <Link to="/dashboard" className="flex items-center space-x-2">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-md bg-sky-500 text-white font-bold text-sm">
                  WA
                </span>
                <div>
                  <span className="text-lg font-bold tracking-tight text-white">WinterAid</span>
                  <span className="hidden sm:inline-block ml-2 text-xs text-sky-300 font-medium">
                    Relief Ops
                  </span>
                </div>
              </Link>

              <div className="hidden md:flex items-center space-x-1">
                {NAV_ITEMS.map((item) => (
                  <Link
                    key={item.to}
                    to={item.to}
                    className={`px-3 py-2 rounded-md text-sm font-medium transition-colors ${
                      isActive(item.to)
                        ? 'bg-slate-800 text-sky-300'
                        : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                    }`}
                  >
                    {item.label}
                  </Link>
                ))}
              </div>
            </div>

            <div className="hidden md:flex items-center space-x-4">
              {user?.role && (
                <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-sky-900 text-sky-200 border border-sky-700">
                  {user.role.replace('_', ' ')}
                </span>
              )}
              <span className="text-sm text-slate-300 truncate max-w-[180px]">{user?.username}</span>
              <button
                onClick={logout}
                className="px-3 py-1.5 rounded-md text-xs font-medium bg-slate-800 text-slate-200 hover:bg-slate-700 border border-slate-700"
              >
                Logout
              </button>
            </div>

            <div className="md:hidden">
              <button
                type="button"
                onClick={() => setMenuOpen((v) => !v)}
                className="px-3 py-2 rounded-md text-sm text-slate-200 hover:bg-slate-800"
                aria-label="Toggle navigation"
              >
                {menuOpen ? 'Close' : 'Menu'}
              </button>
            </div>
          </div>
        </div>

        {menuOpen && (
          <div className="md:hidden border-t border-slate-800 px-4 py-3 space-y-1">
            {NAV_ITEMS.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                onClick={() => setMenuOpen(false)}
                className={`block px-3 py-2 rounded-md text-sm font-medium ${
                  isActive(item.to)
                    ? 'bg-slate-800 text-sky-300'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                {item.label}
              </Link>
            ))}
            <div className="pt-2 mt-2 border-t border-slate-800 flex items-center justify-between">
              <span className="text-xs text-slate-300">
                {user?.username} {user?.role ? `(${user.role})` : ''}
              </span>
              <button
                onClick={logout}
                className="px-3 py-1 rounded text-xs bg-slate-800 text-slate-200"
              >
                Logout
              </button>
            </div>
          </div>
        )}
      </nav>

      <main>{children}</main>
    </div>
  );
}
