import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../lib/api';
import { Delivery } from '../../lib/types';
import { AppShell } from '../../components/AppShell';
import { PageHeader, PageLoading, buttonPrimary, card } from '../../components/ui';
import { Icon } from '../../components/Icon';
import { useAuth } from '../../lib/auth';
import { hasRole } from '../../lib/roles';

export default function Deliveries() {
  const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const { user } = useAuth();
  const isVolunteer = hasRole(user?.roles, 'VOLUNTEER');
  const isShelter = hasRole(user?.roles, 'SHELTER');

  useEffect(() => {
    loadDeliveries();
  }, []);

  async function loadDeliveries() {
    try {
      const data = await api<Delivery[]>('/deliveries/my');
      setDeliveries(data);
    } catch (err) {
      setError('Failed to load deliveries');
    } finally {
      setLoading(false);
    }
  }

  if (loading) return <PageLoading label="Loading deliveries…" />;

  return (
    <AppShell>
      <div className="max-w-7xl mx-auto px-4 py-8 sm:px-6 lg:px-8">
        <PageHeader
          title={isVolunteer ? 'My pickups' : isShelter ? 'Incoming deliveries' : 'Deliveries'}
          subtitle={isVolunteer ? 'Deliveries you claimed. Each one completes only after the shelter’s handover code is verified.' : isShelter ? 'Volunteers on their way to you. Give them the handover code when they arrive.' : 'Every delivery across the network, with stages and handover codes.'}
        />

        {error && <div role="alert" className="mb-4 rounded-lg bg-rose-50 px-4 py-3 text-sm text-rose-700 ring-1 ring-rose-200">{error}</div>}

        {deliveries.length === 0 ? (
          <div className={`${card} px-6 py-16 text-center`}>
            <Icon name="truck" className="mx-auto h-10 w-10 text-slate-300" />
            <p className="mt-3 text-sm text-slate-500">No deliveries yet.</p>
            {isVolunteer && <Link to="/inventory" className={`${buttonPrimary} mt-4`}>Find available stock</Link>}
          </div>
        ) : (
          <ul className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {deliveries.map((delivery) => {
              const step = STAGES.indexOf(delivery.stage);
              return (
                <li key={delivery.deliveryId}>
                  <Link
                    to={`/deliveries/${delivery.deliveryId}`}
                    className={`${card} block p-5 transition hover:-translate-y-0.5 hover:shadow-md hover:ring-sky-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-sm font-semibold text-slate-900">{delivery.shelterName || 'Relief shelter'}</p>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {delivery.qty} units{delivery.surplusQty > 0 ? ` · surplus ${delivery.surplusQty}` : ''} · #{delivery.deliveryId.slice(4, 12)}
                        </p>
                      </div>
                      <div className="flex shrink-0 gap-1.5">
                        {(delivery.attempts || 0) >= 5 && <span className="rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-semibold text-rose-700 ring-1 ring-rose-200">Locked</span>}
                        <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ${STAGE_CLASS[delivery.stage] ?? STAGE_CLASS.CANCELLED}`}>
                          {delivery.stage === 'DELIVERED' && delivery.verificationStatus === 'VERIFIED' ? 'Verified' : delivery.stage.replace('_', ' ')}
                        </span>
                      </div>
                    </div>
                    {step >= 0 && (
                      <ol className="mt-5 grid grid-cols-4 gap-1.5" aria-label={`Stage ${step + 1} of 4`}>
                        {STAGES.map((s, i) => (
                          <li key={s}>
                            <div className={`h-1.5 rounded-full ${i <= step ? (delivery.stage === 'DELIVERED' ? 'bg-emerald-500' : 'bg-sky-500') : 'bg-slate-100'}`} />
                            <p className={`mt-1.5 text-[11px] ${i <= step ? 'font-medium text-slate-700' : 'text-slate-400'}`}>{s.replace('_', ' ').toLowerCase()}</p>
                          </li>
                        ))}
                      </ol>
                    )}
                    <p className="mt-4 border-t border-slate-100 pt-3 text-xs text-slate-400">Created {new Date(delivery.createdAt).toLocaleString()}</p>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </AppShell>
  );
}

const STAGES = ['CLAIMED', 'PICKED_UP', 'IN_TRANSIT', 'DELIVERED'];

const STAGE_CLASS: Record<string, string> = {
  CLAIMED: 'bg-amber-50 text-amber-700 ring-amber-200',
  PICKED_UP: 'bg-sky-50 text-sky-700 ring-sky-200',
  IN_TRANSIT: 'bg-indigo-50 text-indigo-700 ring-indigo-200',
  DELIVERED: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  CANCELLED: 'bg-slate-100 text-slate-600 ring-slate-200',
};
