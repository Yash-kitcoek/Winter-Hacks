import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../lib/api';
import { AppShell } from '../../components/AppShell';
import { RiskOverviewResponse } from '../../lib/types';
import { useAuth } from '../../lib/auth';
import { Icon, IconName } from '../../components/Icon';
import { canAccess, labelFor } from '../../lib/roles';

interface Summary {
  role: string;
  stats: {
    availableLots?: number;
    openRequests?: number;
    activeDeliveries?: number;
  };
}

export default function Dashboard() {
  const [summary, setSummary] = useState<Summary | null>(null);
  const [risk, setRisk] = useState<RiskOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const { user } = useAuth();

  useEffect(() => {
    loadSummary();
  }, []);

  async function loadSummary() {
    try {
      const [summaryData, riskData] = await Promise.all([
        api<Summary>('/dashboard/summary'),
        api<RiskOverviewResponse>('/risk/overview?cachedOnly=true').catch(() => null),
      ]);
      setSummary(summaryData);
      setRisk(riskData);
    } catch (error) {
      console.error('Failed to load summary:', error);
    } finally {
      setLoading(false);
    }
  }

  const role = user?.role ?? summary?.role ?? '';
  const primary = PRIMARY_ACTION[role] ?? PRIMARY_ACTION.COORDINATOR;
  const r = risk?.summary;

  const stats: { label: string; value: string | number; icon: IconName; tone: string; hint: string }[] = [
    { label: 'Available lots', value: summary?.stats.availableLots ?? 0, icon: 'box', tone: 'bg-sky-50 text-sky-600', hint: 'Donation stock ready to allocate' },
    { label: 'Open requests', value: summary?.stats.openRequests ?? 0, icon: 'clipboard', tone: 'bg-indigo-50 text-indigo-600', hint: 'Shelter needs still unmet' },
    { label: 'Active deliveries', value: summary?.stats.activeDeliveries ?? 0, icon: 'truck', tone: 'bg-emerald-50 text-emerald-600', hint: 'Claimed, picked up or in transit' },
    { label: 'High-risk shelters', value: r ? r.highRiskShelters : '—', icon: 'thermometer', tone: r && r.highRiskShelters > 0 ? 'bg-rose-50 text-rose-600' : 'bg-slate-100 text-slate-500', hint: 'ColdWave High or Severe' },
  ];

  return (
    <AppShell>
      <div className="max-w-7xl mx-auto px-4 py-8 sm:px-6 lg:px-8 space-y-8">
        <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-sm font-medium text-sky-600">{role.replace('_', ' ')}</p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">Relief operations</h1>
            <p className="mt-1 text-sm text-slate-500">Inventory, shelter demand, deliveries and cold-exposure risk in one view.</p>
          </div>
          <Link
            to={primary.to}
            className="inline-flex items-center gap-2 self-start btn-gradient rounded-xl px-4 py-2.5 text-sm font-bold focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:ring-offset-2"
          >
            <Icon name={primary.icon} className="h-4 w-4" />
            {primary.label}
          </Link>
        </header>

        {loading ? (
          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="h-28 animate-pulse rounded-2xl bg-white ring-1 ring-slate-200" />
            ))}
          </div>
        ) : (
          <section aria-label="Key figures" className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            {stats.map((s) => (
              <div key={s.label} className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-medium text-slate-500">{s.label}</p>
                  <span className={`inline-flex h-9 w-9 items-center justify-center rounded-xl ${s.tone}`}>
                    <Icon name={s.icon} />
                  </span>
                </div>
                <p className="mt-3 text-3xl font-bold tracking-tight text-slate-900">{s.value}</p>
                <p className="mt-1 hidden text-xs text-slate-400 sm:block">{s.hint}</p>
              </div>
            ))}
          </section>
        )}

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <section className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200 lg:col-span-2">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">How relief moves</h2>
              <span className="text-xs text-slate-400">End-to-end workflow</span>
            </div>
            <ol className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-5">
              {WORKFLOW.map((step, i) => (
                <li key={step.title} className="rounded-xl border border-slate-100 bg-slate-50 p-3">
                  <span className="inline-flex h-6 w-6 items-center justify-center rounded-full btn-gradient text-xs font-bold">{i + 1}</span>
                  <p className="mt-2 text-sm font-semibold text-slate-800">{step.title}</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-slate-500">{step.text}</p>
                </li>
              ))}
            </ol>
          </section>

          <section className="rounded-2xl bg-gradient-to-br from-blue-600 to-cyan-500 p-6 text-white shadow-lg shadow-blue-500/20">
            <div className="flex items-center gap-2">
              <Icon name="snowflake" className="h-5 w-5 text-white" />
              <h2 className="text-base font-semibold">ColdWave snapshot</h2>
            </div>
            {r ? (
              <dl className="mt-5 grid grid-cols-2 gap-4">
                <div><dt className="text-xs text-blue-100">Shelters monitored</dt><dd className="mt-1 text-2xl font-bold">{r.sheltersMonitored}</dd></div>
                <div><dt className="text-xs text-blue-100">Deteriorating</dt><dd className="mt-1 text-2xl font-bold">{r.deterioratingShelters}</dd></div>
                <div><dt className="text-xs text-blue-100">People reported</dt><dd className="mt-1 text-2xl font-bold">{r.totalPeopleReported}</dd></div>
                <div><dt className="text-xs text-blue-100">Units still needed</dt><dd className="mt-1 text-2xl font-bold">{r.totalOpenRequirementQty}</dd></div>
              </dl>
            ) : (
              <p className="mt-5 text-sm text-blue-50">No forecast cached yet. Open the radar to refresh.</p>
            )}
            {canAccess('/coldwave', user?.roles) && (
              <Link to="/coldwave" className="mt-6 inline-flex items-center gap-1.5 text-sm font-semibold text-white hover:text-blue-50">
                Open radar <Icon name="arrow" className="h-4 w-4" />
              </Link>
            )}
          </section>
        </div>

        <section>
          <h2 className="text-base font-semibold text-slate-900">Quick actions</h2>
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {QUICK_ACTIONS.filter((a) => canAccess(a.to, user?.roles)).map((a) => ({ ...a, label: labelFor(a.to, a.label, user?.roles) })).map((a) => (
              <Link
                key={a.to}
                to={a.to}
                className="group flex items-start gap-4 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200 transition hover:-translate-y-0.5 hover:shadow-md hover:ring-sky-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
              >
                <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600 group-hover:bg-sky-50 group-hover:text-sky-600">
                  <Icon name={a.icon} />
                </span>
                <span>
                  <span className="block text-sm font-semibold text-slate-900">{a.label}</span>
                  <span className="mt-0.5 block text-xs text-slate-500">{a.text}</span>
                </span>
              </Link>
            ))}
          </div>
        </section>
      </div>
    </AppShell>
  );
}

const PRIMARY_ACTION: Record<string, { to: string; label: string; icon: IconName }> = {
  COORDINATOR: { to: '/coldwave', label: 'Review cold-risk', icon: 'snowflake' },
  DONATION_CENTRE: { to: '/inventory/new', label: 'Add inventory', icon: 'plus' },
  SHELTER: { to: '/requests/new', label: 'New request', icon: 'plus' },
  VOLUNTEER: { to: '/deliveries', label: 'My pickups', icon: 'truck' },
};

const WORKFLOW = [
  { title: 'Record stock', text: 'Centres log blankets, jackets and sweaters.' },
  { title: 'Request', text: 'Shelters post needs with urgency and location.' },
  { title: 'Prioritise', text: 'Equity score blends cold risk, wait and need.' },
  { title: 'Claim', text: 'Volunteers claim; transactions stop double-booking.' },
  { title: 'Verify', text: 'Handover code confirms delivery, signed receipt.' },
];

const QUICK_ACTIONS: { to: string; label: string; text: string; icon: IconName }[] = [
  { to: '/coldwave', label: 'ColdWave Radar', text: '72-hour forecast exposure per shelter', icon: 'snowflake' },
  { to: '/dispatch', label: 'Map & Dispatch', text: 'Centres, shelters, volunteers and routes', icon: 'map' },
  { to: '/simulator', label: 'What-If Simulator', text: 'Test cold snaps and closures safely', icon: 'flask' },
  { to: '/inventory', label: 'Inventory', text: 'Stock lots and equity-ranked matches', icon: 'box' },
  { to: '/requests', label: 'Shelter Requests', text: 'Open, reserved and fulfilled needs', icon: 'clipboard' },
  { to: '/deliveries', label: 'Deliveries', text: 'Stages, handover codes and receipts', icon: 'truck' },
];
