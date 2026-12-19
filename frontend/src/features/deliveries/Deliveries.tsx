import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../lib/api';
import { Delivery } from '../../lib/types';
import { AppShell } from '../../components/AppShell';
import { PageLoading } from '../../components/ui';

export default function Deliveries() {
  const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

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

  if (loading) {
    return <PageLoading label="Loading deliveries…" />;
  }

  const getStageColor = (stage: string) => {
    switch (stage) {
      case 'CLAIMED':
        return 'bg-yellow-100 text-yellow-800';
      case 'PICKED_UP':
        return 'bg-blue-100 text-blue-800';
      case 'IN_TRANSIT':
        return 'bg-purple-100 text-purple-800';
      case 'DELIVERED':
        return 'bg-green-100 text-green-800';
      case 'CANCELLED':
        return 'bg-gray-100 text-gray-800';
      default:
        return 'bg-gray-100 text-gray-800';
    }
  };

  return (
    <AppShell>
      <div className="max-w-7xl mx-auto px-4 py-8 sm:px-6 lg:px-8">
        <div className="">
          <h2 className="text-2xl font-bold tracking-tight text-slate-900 mb-6">
            My Deliveries
          </h2>

          {error && (
            <div className="rounded-md bg-red-50 p-4 mb-4">
              <div className="text-sm text-red-700">{error}</div>
            </div>
          )}

          {deliveries.length === 0 ? (
            <div className="text-center py-12 bg-white rounded-lg shadow">
              <p className="text-gray-500">No deliveries yet.</p>
              <Link
                to="/inventory"
                className="mt-4 inline-flex items-center px-4 py-2 border border-transparent text-sm font-medium rounded-md text-white bg-sky-600 hover:bg-sky-700"
              >
                Find Available Stock
              </Link>
            </div>
          ) : (
            <div className="bg-white rounded-2xl shadow-sm ring-1 ring-slate-200 overflow-hidden">
              <ul className="divide-y divide-gray-200">
                {deliveries.map((delivery) => (
                  <li key={delivery.deliveryId}>
                    <Link
                      to={`/deliveries/${delivery.deliveryId}`}
                      className="block hover:bg-gray-50"
                    >
                      <div className="px-4 py-4 sm:px-6">
                        <div className="flex items-center justify-between">
                          <div className="flex-1">
                            <div className="flex items-center justify-between">
                              <p className="text-sm font-medium text-purple-700 truncate">
                                {delivery.shelterName ? `${delivery.shelterName} • ` : ''}
                                Delivery #{delivery.deliveryId.slice(4, 12)}
                              </p>
                              <div className="ml-2 flex-shrink-0 flex items-center gap-1.5">
                                {delivery.verificationStatus === 'VERIFIED' && (
                                  <span className="px-2 inline-flex text-xs leading-5 font-semibold rounded-full bg-emerald-100 text-emerald-800">
                                    Verified
                                  </span>
                                )}
                                {(delivery.attempts || 0) >= 5 && (
                                  <span className="px-2 inline-flex text-xs leading-5 font-semibold rounded-full bg-red-100 text-red-800">
                                    Locked
                                  </span>
                                )}
                                <p
                                  className={`px-2 inline-flex text-xs leading-5 font-semibold rounded-full ${getStageColor(
                                    delivery.stage
                                  )}`}
                                >
                                  {delivery.stage}
                                </p>
                              </div>
                            </div>
                            <div className="mt-2 sm:flex sm:justify-between">
                              <div className="sm:flex">
                                <p className="flex items-center text-sm text-gray-500">
                                  Quantity: {delivery.qty}
                                  {delivery.surplusQty > 0 &&
                                    ` (Surplus: ${delivery.surplusQty})`}
                                </p>
                              </div>
                              <div className="mt-2 flex items-center text-sm text-gray-500 sm:mt-0">
                                <p>
                                  Created:{' '}
                                  {new Date(
                                    delivery.createdAt
                                  ).toLocaleDateString()}
                                </p>
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
