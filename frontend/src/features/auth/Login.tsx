import { useState, FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../lib/auth';
import { DEMO_MODE, DEMO_USERS } from '../../lib/demo';
import { Icon, IconName } from '../../components/Icon';

const ROLE_ICON: Record<string, IconName> = {
  COORDINATOR: 'home',
  DONATION_CENTRE: 'box',
  SHELTER: 'clipboard',
  VOLUNTEER: 'truck',
};

const HIGHLIGHTS = [
  'Equity-aware allocation, not first-come-first-served',
  'Live 72-hour cold-exposure forecasts per shelter',
  'Transaction-safe claims and verified handovers',
];

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { login } = useAuth();
  const navigate = useNavigate();

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await login(email, password);
      navigate('/dashboard');
    } catch {
      setError('Invalid email or password');
    } finally {
      setLoading(false);
    }
  }

  async function demoLogin(sub: string) {
    await login(sub, '');
    navigate('/dashboard');
  }

  const inputClass =
    'block w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-900 placeholder-slate-400 shadow-sm focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/30';

  return (
    <div className="flex min-h-screen bg-slate-50">
      <aside className="relative hidden w-[44%] overflow-hidden bg-gradient-to-br from-slate-900 via-slate-900 to-sky-900 p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div className="flex items-center gap-3">
          <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-sky-400 to-indigo-500 shadow-lg shadow-sky-500/30">
            <Icon name="snowflake" />
          </span>
          <span className="text-lg font-bold tracking-tight">WinterAid</span>
        </div>
        <div>
          <h1 className="text-4xl font-bold leading-tight tracking-tight">
            Get winter relief to the shelters that need it most.
          </h1>
          <ul className="mt-8 space-y-3">
            {HIGHLIGHTS.map((h) => (
              <li key={h} className="flex items-start gap-3 text-sm text-sky-100/90">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-sky-400" />
                {h}
              </li>
            ))}
          </ul>
        </div>
        <p className="text-xs text-slate-400">Built on AWS · SAM · Lambda · DynamoDB · Cognito</p>
        <Icon name="snowflake" className="pointer-events-none absolute -bottom-24 -right-24 h-96 w-96 text-white/5" />
      </aside>

      <main className="flex flex-1 items-center justify-center px-4 py-12 sm:px-8">
        <div className="w-full max-w-md">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-sky-400 to-indigo-500 text-white">
              <Icon name="snowflake" />
            </span>
            <span className="text-lg font-bold tracking-tight text-slate-900">WinterAid</span>
          </div>

          {DEMO_MODE ? (
            <>
              <h2 className="text-2xl font-bold tracking-tight text-slate-900">Choose a role</h2>
              <p className="mt-1 text-sm text-slate-500">Local demo mode: sign in as any seeded user.</p>
              <div className="mt-6 space-y-2">
                {DEMO_USERS.map((u) => (
                  <button
                    key={u.sub}
                    type="button"
                    onClick={() => demoLogin(u.sub)}
                    className="group flex w-full items-center gap-3 rounded-xl bg-white px-4 py-3 text-left shadow-sm ring-1 ring-slate-200 transition hover:ring-sky-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
                  >
                    <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-slate-600 group-hover:bg-sky-50 group-hover:text-sky-600">
                      <Icon name={ROLE_ICON[u.role]} className="h-4 w-4" />
                    </span>
                    <span className="flex-1">
                      <span className="block text-sm font-semibold text-slate-900">{u.label}</span>
                      <span className="block text-xs text-slate-500">{u.role.replace('_', ' ')}</span>
                    </span>
                    <Icon name="arrow" className="h-4 w-4 text-slate-300 group-hover:text-sky-500" />
                  </button>
                ))}
              </div>
            </>
          ) : (
            <>
              <h2 className="text-2xl font-bold tracking-tight text-slate-900">Sign in</h2>
              <p className="mt-1 text-sm text-slate-500">Use the account your organisation gave you.</p>
              <form className="mt-8 space-y-5" onSubmit={handleSubmit}>
                <div>
                  <label htmlFor="email" className="mb-1.5 block text-sm font-medium text-slate-700">Email</label>
                  <input id="email" name="email" type="email" autoComplete="email" required className={inputClass} placeholder="you@example.org" value={email} onChange={(e) => setEmail(e.target.value)} />
                </div>
                <div>
                  <label htmlFor="password" className="mb-1.5 block text-sm font-medium text-slate-700">Password</label>
                  <input id="password" name="password" type="password" autoComplete="current-password" required className={inputClass} value={password} onChange={(e) => setPassword(e.target.value)} />
                </div>
                {error && (
                  <div role="alert" className="rounded-lg bg-rose-50 px-4 py-3 text-sm text-rose-700 ring-1 ring-rose-200">{error}</div>
                )}
                <button
                  type="submit"
                  disabled={loading}
                  className="flex w-full justify-center rounded-lg bg-sky-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-sky-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:ring-offset-2 disabled:opacity-50"
                >
                  {loading ? 'Signing in…' : 'Sign in'}
                </button>
              </form>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
