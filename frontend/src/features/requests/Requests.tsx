import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../lib/api';
import { ShelterRequest, Delivery } from '../../lib/types';
import { AppShell } from '../../components/AppShell';
import { PageHeader, PageLoading, QtyBar, buttonPrimary, card } from '../../components/ui';
import { Icon } from '../../components/Icon';
import { useAuth } from '../../lib/auth';
import { hasRole } from '../../lib/roles';

export default function Requests() {
  const [requests, setRequests] = useState<ShelterRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const { user } = useAuth();
  const isShelter = hasRole(user?.roles, 'SHELTER');
  const [codes, setCodes] = useState<(Delivery & { handoverCode?: string })[]>([]);

  useEffect(() => {
    api<(Delivery & { handoverCode?: string })[]>('/deliveries/my').then(setCodes).catch(() => setCodes([]));
  }, []);

  async function changeNeed(r: ShelterRequest) {
    const v = window.prompt('Total units needed now (including delivered)', String(r.requestedQty - r.surplusQty));
    if (v === null || v.trim() === '') return;
    try {
      await api(`/requests/${r.requestId}/need`, 'PATCH', { newNeed: Number(v) });
      setError('');
      await loadRequests();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed');
    }
  }

  useEffect(() => {
    loadRequests();
  }, []);

  async function loadRequests() {
    try {
      const data = await api<ShelterRequest[]>('/requests');
      setRequests(data);
    } catch (err) {
      setError('Failed to load requests');
    } finally {
      setLoading(false);
    }
  }

  if (loading) return <PageLoading label="Loading requests…" />;

  const shown = isShelter ? requests.filter((r) => r.shelterId === user?.userId) : requests;

  const urgencyClass: Record<string, string> = {
    CRITICAL: 'bg-rose-50 text-rose-700 ring-rose-200',
    HIGH: 'bg-orange-50 text-orange-700 ring-orange-200',
    NORMAL: 'bg-sky-50 text-sky-700 ring-sky-200',
    LOW: 'bg-slate-100 text-slate-600 ring-slate-200',
  };

  return (
    <AppShell>
      <div className="max-w-7xl mx-auto px-4 py-8 sm:px-6 lg:px-8">
        <PageHeader
          title={isShelter ? 'My requests' : 'Shelter requests'}
          subtitle={isShelter ? 'What your shelter still needs. Share the handover code with the volunteer when they arrive.' : 'What each shelter still needs, and how much is reserved or already delivered.'}
          action={isShelter && <Link to="/requests/new" className={buttonPrimary}><Icon name="plus" className="h-4 w-4" />New request</Link>}
        />

        {error && <div role="alert" className="mb-4 rounded-lg bg-rose-50 px-4 py-3 text-sm text-rose-700 ring-1 ring-rose-200">{error}</div>}

        {shown.length === 0 ? (
          <div className={`${card} px-6 py-16 text-center`}>
            <Icon name="clipboard" className="mx-auto h-10 w-10 text-slate-300" />
            <p className="mt-3 text-sm text-slate-500">No requests yet.</p>
            {isShelter && <Link to="/requests/new" className={`${buttonPrimary} mt-4`}>Create first request</Link>}
          </div>
        ) : (
          <ul className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {[...shown].sort((a, b) => URGENCY_ORDER.indexOf(a.urgency) - URGENCY_ORDER.indexOf(b.urgency)).map((request) => (
              <li key={request.requestId} className={`${card} p-5`}>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">{request.name || 'Shelter request'}</p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {request.itemType.charAt(0) + request.itemType.slice(1).toLowerCase()}
                      {request.peopleAffected ? ` · ${request.peopleAffected} people` : ''}
                      {request.vulnerablePeopleCount ? ` · ${request.vulnerablePeopleCount} vulnerable` : ''}
                    </p>
                  </div>
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ${urgencyClass[request.urgency] ?? urgencyClass.LOW}`}>
                    {request.urgency}
                  </span>
                </div>

                <div className="mt-5">
                  <QtyBar
                    total={request.requestedQty}
                    parts={[
                      { label: 'Fulfilled', value: request.fulfilledQty, className: 'bg-emerald-500' },
                      { label: 'Reserved', value: request.reservedQty, className: 'bg-amber-400' },
                      { label: 'Open', value: request.openQty, className: 'bg-rose-400' },
                    ]}
                  />
                </div>

                {codes.filter((d) => d.requestId === request.requestId && !['CANCELLED'].includes(d.stage)).map((d) => (
                  <div key={d.deliveryId} className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-sky-50 px-3 py-2 text-xs text-slate-700 ring-1 ring-sky-200">
                    <span>
                      {d.qty} units · <strong>{d.stage.replace('_', ' ')}</strong>
                      {d.handoverCode && d.stage !== 'DELIVERED' && (
                        <> · Handover code <b className="ml-1 rounded bg-white px-1.5 py-0.5 font-mono text-sm tracking-widest text-slate-900 ring-1 ring-sky-200">{d.handoverCode}</b></>
                      )}
                    </span>
                    <Link to={`/deliveries/${d.deliveryId}`} className="font-semibold text-sky-700 hover:text-sky-900">
                      {d.stage === 'DELIVERED' ? 'View receipt' : 'Inspect delivery'}
                    </Link>
                  </div>
                ))}

                <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-4">
                  <span className="text-xs text-slate-400">{request.requestedQty} requested · {new Date(request.createdAt).toLocaleDateString()}</span>
                  {isShelter && <button onClick={() => changeNeed(request)} className="text-sm font-semibold text-sky-600 hover:text-sky-800">Change need</button>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </AppShell>
  );
}

const URGENCY_ORDER = ['CRITICAL', 'HIGH', 'NORMAL', 'LOW'];
