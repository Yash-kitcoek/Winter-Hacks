import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { api } from '../../lib/api';
import { Delivery, ShelterRequest } from '../../lib/types';

export default function DeliveryDetail() {
  const { id } = useParams<{ id: string }>();
  const [delivery, setDelivery] = useState<Delivery | null>(null);
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState(false);
  const [error, setError] = useState('');
  const [code, setCode] = useState('');
  const [options, setOptions] = useState<ShelterRequest[]>([]);

  useEffect(() => {
    if (delivery?.surplusQty) api<ShelterRequest[]>(`/deliveries/${id}/options`).then(setOptions).catch(() => setOptions([]));
  }, [id, delivery?.ver]);

  async function resolve(path: string, body?: unknown) {
    setError('');
    setUpdating(true);
    try {
      await api(`/deliveries/${id}/${path}`, 'POST', body);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed');
    } finally {
      await loadDelivery();
      setUpdating(false);
    }
  }

  useEffect(() => {
    loadDelivery();
  }, [id]);

  async function loadDelivery() {
    try {
      const data = await api<Delivery>(`/deliveries/${id}`);
      setDelivery(data);
    } catch (err) {
      setError('Failed to load delivery');
    } finally {
      setLoading(false);
    }
  }

  async function updateStage(newStage: string) {
    setError('');
    setUpdating(true);

    try {
      const body: { stage: string; code?: string } = { stage: newStage };
      if (newStage === 'DELIVERED' && code) {
        body.code = code;
      }

      await api(`/deliveries/${id}/stage`, 'POST', body);
      await loadDelivery();
      setCode('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update');
    } finally {
      setUpdating(false);
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-xl">Loading delivery...</div>
      </div>
    );
  }

  if (!delivery) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-xl">Delivery not found</div>
      </div>
    );
  }

  const canAdvance = () => {
    if (delivery.surplusQty > 0 && delivery.stage !== 'CLAIMED') return false;
    if (delivery.stage === 'DELIVERED' || delivery.stage === 'CANCELLED')
      return false;
    return true;
  };

  const getNextStage = () => {
    switch (delivery.stage) {
      case 'CLAIMED':
        return 'PICKED_UP';
      case 'PICKED_UP':
        return 'IN_TRANSIT';
      case 'IN_TRANSIT':
        return 'DELIVERED';
      default:
        return null;
    }
  };

  const nextStage = getNextStage();

  return (
    <div className="min-h-screen bg-gray-50">
      <nav className="bg-white shadow-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between h-16">
            <div className="flex items-center">
              <Link to="/dashboard" className="text-xl font-bold text-gray-900">
                WinterAid
              </Link>
            </div>
          </div>
        </div>
      </nav>

      <div className="max-w-3xl mx-auto py-6 sm:px-6 lg:px-8">
        <div className="px-4 py-6 sm:px-0">
          <div className="mb-6">
            <Link
              to="/deliveries"
              className="text-sm text-blue-600 hover:text-blue-800"
            >
              ← Back to Deliveries
            </Link>
          </div>

          <div className="bg-white shadow overflow-hidden sm:rounded-lg">
            <div className="px-4 py-5 sm:px-6">
              <h3 className="text-lg leading-6 font-medium text-gray-900">
                Delivery Details
              </h3>
              <p className="mt-1 max-w-2xl text-sm text-gray-500">
                ID: {delivery.deliveryId}
              </p>
            </div>
            <div className="border-t border-gray-200 px-4 py-5 sm:p-0">
              <dl className="sm:divide-y sm:divide-gray-200">
                <div className="py-4 sm:py-5 sm:grid sm:grid-cols-3 sm:gap-4 sm:px-6">
                  <dt className="text-sm font-medium text-gray-500">Status</dt>
                  <dd className="mt-1 text-sm text-gray-900 sm:mt-0 sm:col-span-2">
                    <span className="px-2 inline-flex text-xs leading-5 font-semibold rounded-full bg-purple-100 text-purple-800">
                      {delivery.stage}
                    </span>
                  </dd>
                </div>
                <div className="py-4 sm:py-5 sm:grid sm:grid-cols-3 sm:gap-4 sm:px-6">
                  <dt className="text-sm font-medium text-gray-500">Quantity</dt>
                  <dd className="mt-1 text-sm text-gray-900 sm:mt-0 sm:col-span-2">
                    {delivery.qty} units
                  </dd>
                </div>
                {delivery.surplusQty > 0 && (
                  <div className="py-4 sm:py-5 sm:grid sm:grid-cols-3 sm:gap-4 sm:px-6 bg-yellow-50">
                    <dt className="text-sm font-medium text-gray-500">
                      Surplus
                    </dt>
                    <dd className="mt-1 text-sm text-gray-900 sm:mt-0 sm:col-span-2">
                      {delivery.surplusQty} units - Need changed, resolve before
                      delivery
                    </dd>
                  </div>
                )}
                <div className="py-4 sm:py-5 sm:grid sm:grid-cols-3 sm:gap-4 sm:px-6">
                  <dt className="text-sm font-medium text-gray-500">
                    Created At
                  </dt>
                  <dd className="mt-1 text-sm text-gray-900 sm:mt-0 sm:col-span-2">
                    {new Date(delivery.createdAt).toLocaleString()}
                  </dd>
                </div>
              </dl>
            </div>
          </div>

          {error && (
            <div className="mt-4 rounded-md bg-red-50 p-4">
              <div className="text-sm text-red-700">{error}</div>
            </div>
          )}

          {delivery.surplusQty > 0 && (
            <div className="mt-6 bg-yellow-50 rounded-lg p-6 space-y-3">
              <h3 className="font-medium">Need changed: {delivery.surplusQty} extra units</h3>
              {options.map((o) => {
                const q = Math.min(o.openQty, delivery.surplusQty);
                return (
                  <button key={o.requestId} disabled={updating} className="block w-full text-left px-4 py-2 rounded-md border bg-white"
                    onClick={() => resolve('reroute', { toRequestId: o.requestId, qty: q, key: `${delivery.deliveryId}-${delivery.ver}-${o.requestId}` })}>
                    Re-route {q} to {o.name || 'shelter'} ({o.urgency})
                  </button>
                );
              })}
              <button disabled={updating} onClick={() => resolve('return')} className="px-4 py-2 rounded-md text-white bg-gray-700">
                Return {delivery.surplusQty} to the centre
              </button>
            </div>
          )}

          {canAdvance() && nextStage && (
            <div className="mt-6 bg-white shadow sm:rounded-lg p-6">
              <h3 className="text-lg font-medium text-gray-900 mb-4">
                Update Status
              </h3>

              {nextStage === 'DELIVERED' && (
                <div className="mb-4">
                  <label
                    htmlFor="code"
                    className="block text-sm font-medium text-gray-700"
                  >
                    Handover Code (if required)
                  </label>
                  <input
                    type="text"
                    id="code"
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    className="mt-1 block w-full border border-gray-300 rounded-md shadow-sm py-2 px-3 focus:outline-none focus:ring-blue-500 focus:border-blue-500 sm:text-sm"
                    placeholder="Enter 6-digit code"
                    maxLength={6}
                  />
                </div>
              )}

              <button
                onClick={() => updateStage(nextStage)}
                disabled={updating}
                className="w-full inline-flex justify-center items-center px-4 py-2 border border-transparent text-sm font-medium rounded-md text-white bg-purple-600 hover:bg-purple-700 disabled:opacity-50"
              >
                {updating ? 'Updating...' : `Mark as ${nextStage}`}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
