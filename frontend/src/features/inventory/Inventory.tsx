import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../lib/api';
import { InventoryLot } from '../../lib/types';
import { AppShell } from '../../components/AppShell';
import { PageHeader, PageLoading, QtyBar, buttonPrimary, buttonSecondary, card } from '../../components/ui';
import { Icon } from '../../components/Icon';

export default function Inventory() {
  const [lots, setLots] = useState<InventoryLot[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [check, setCheck] = useState('');

  async function runCheck() {
    try {
      const r = await api<{ checked: number; mismatches: string[] }>('/integrity');
      setCheck(`Checked ${r.checked} records: ${r.mismatches.length} mismatches`);
    } catch {
      setCheck('Only the donation centre can run this check');
    }
  }

  useEffect(() => {
    loadInventory();
  }, []);

  async function loadInventory() {
    try {
      const data = await api<InventoryLot[]>('/inventory');
      setLots(data);
    } catch (err) {
      setError('Failed to load inventory');
    } finally {
      setLoading(false);
    }
  }

  if (loading) return <PageLoading label="Loading inventory…" />;

  const prettyId = (id: string) => id.replace(/^centre-/, '').replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

  return (
    <AppShell>
      <div className="max-w-7xl mx-auto px-4 py-8 sm:px-6 lg:px-8">
        <PageHeader
          title="Inventory"
          subtitle="Donation lots across collection centres. Find equity-ranked shelter matches for any lot with stock."
          action={
            <>
              <button onClick={runCheck} className={buttonSecondary}>Run integrity check</button>
              <Link to="/inventory/new" className={buttonPrimary}><Icon name="plus" className="h-4 w-4" />Add donation</Link>
            </>
          }
        />

        {check && <p className="mb-4 rounded-lg bg-slate-100 px-4 py-2 text-sm text-slate-700">{check}</p>}
        {error && <div role="alert" className="mb-4 rounded-lg bg-rose-50 px-4 py-3 text-sm text-rose-700 ring-1 ring-rose-200">{error}</div>}

        {lots.length === 0 ? (
          <div className={`${card} px-6 py-16 text-center`}>
            <Icon name="box" className="mx-auto h-10 w-10 text-slate-300" />
            <p className="mt-3 text-sm text-slate-500">No inventory lots yet.</p>
            <Link to="/inventory/new" className={`${buttonPrimary} mt-4`}>Add first donation</Link>
          </div>
        ) : (
          <ul className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {lots.map((lot) => (
              <li key={lot.inventoryId} className={`${card} flex flex-col p-5`}>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-sky-50 text-sky-600"><Icon name="box" /></span>
                    <div>
                      <p className="text-sm font-semibold text-slate-900">{lot.itemType.charAt(0) + lot.itemType.slice(1).toLowerCase()}</p>
                      <p className="text-xs text-slate-500">{prettyId(lot.centreId)}</p>
                    </div>
                  </div>
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${lot.availableQty > 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>
                    {lot.availableQty > 0 ? `${lot.availableQty} available` : 'Fully allocated'}
                  </span>
                </div>
                <div className="mt-5">
                  <QtyBar
                    total={lot.totalQty}
                    parts={[
                      { label: 'Delivered', value: lot.deliveredQty, className: 'bg-emerald-500' },
                      { label: 'Reserved', value: lot.reservedQty, className: 'bg-amber-400' },
                      { label: 'Available', value: lot.availableQty, className: 'bg-sky-500' },
                    ]}
                  />
                </div>
                <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-4">
                  <span className="text-xs text-slate-400">{lot.totalQty} units · {new Date(lot.createdAt).toLocaleDateString()}</span>
                  {lot.availableQty > 0 && (
                    <Link to={`/inventory/${lot.inventoryId}/matches`} className="inline-flex items-center gap-1 text-sm font-semibold text-sky-600 hover:text-sky-800">
                      Find matches <Icon name="arrow" className="h-4 w-4" />
                    </Link>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </AppShell>
  );
}
