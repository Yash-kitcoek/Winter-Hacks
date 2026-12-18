import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../lib/api';
import { ShelterRequest, Delivery } from '../../lib/types';
import { AppShell } from '../../components/AppShell';

export default function Requests() {
  const [requests, setRequests] = useState<ShelterRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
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

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-xl">Loading requests...</div>
      </div>
    );
  }

  const getUrgencyColor = (urgency: string) => {
    switch (urgency) {
      case 'CRITICAL':
        return 'bg-red-100 text-red-800';
      case 'HIGH':
        return 'bg-orange-100 text-orange-800';
      case 'NORMAL':
        return 'bg-blue-100 text-blue-800';
      case 'LOW':
        return 'bg-gray-100 text-gray-800';
      default:
        return 'bg-gray-100 text-gray-800';
    }
  };

  return (
    <AppShell>
      <div className="max-w-7xl mx-auto py-6 sm:px-6 lg:px-8">
        <div className="px-4 py-6 sm:px-0">
          <div className="flex justify-between items-center mb-6">
            <h2 className="text-2xl font-bold text-gray-900">Shelter Requests</h2>
            <Link
              to="/requests/new"
              className="inline-flex items-center px-4 py-2 border border-transparent text-sm font-medium rounded-md text-white bg-green-600 hover:bg-green-700"
            >
              Create Request
            </Link>
          </div>

          {error && (
            <div className="rounded-md bg-red-50 p-4 mb-4">
              <div className="text-sm text-red-700">{error}</div>
            </div>
          )}

          {requests.length === 0 ? (
            <div className="text-center py-12">
              <p className="text-gray-500">No requests yet.</p>
              <Link
                to="/requests/new"
                className="mt-4 inline-flex items-center px-4 py-2 border border-transparent text-sm font-medium rounded-md text-white bg-green-600 hover:bg-green-700"
              >
                Create First Request
              </Link>
            </div>
          ) : (
            <div className="bg-white shadow overflow-hidden sm:rounded-md">
              <ul className="divide-y divide-gray-200">
                {requests.map((request) => (
                  <li key={request.requestId}>
                    <div className="px-4 py-4 sm:px-6">
                      <div className="flex items-center justify-between">
                        <div className="flex-1">
                          <div className="flex items-center justify-between">
                            <div className="flex items-center space-x-3">
                              <p className="text-sm font-medium text-green-600 truncate">
                                {request.itemType}
                              </p>
                              <span
                                className={`px-2 inline-flex text-xs leading-5 font-semibold rounded-full ${getUrgencyColor(
                                  request.urgency
                                )}`}
                              >
                                {request.urgency}
                              </span>
                            </div>
                            <div className="ml-2 flex-shrink-0 flex">
                              <p className="px-2 inline-flex text-xs leading-5 font-semibold rounded-full bg-blue-100 text-blue-800">
                                Open: {request.openQty}
                              </p>
                            </div>
                          </div>
                          <div className="mt-2">
                            <p className="text-sm text-gray-900">{request.name}</p>
                            <button onClick={() => changeNeed(request)} className="text-sm text-blue-600 underline">Change need</button>
                            {codes.filter((d) => d.requestId === request.requestId && !['CANCELLED'].includes(d.stage)).map((d) => (
                              <div key={d.deliveryId} className="mt-2 rounded bg-sky-50 border border-sky-200 px-3 py-2 text-xs flex flex-wrap items-center justify-between gap-2">
                                <span>
                                  {d.qty} units • <strong>{d.stage}</strong>
                                  {d.handoverCode && d.stage !== 'DELIVERED' && (
                                    <> • Handover code: <b className="font-mono text-sm">{d.handoverCode}</b></>
                                  )}
                                </span>
                                <Link to={`/deliveries/${d.deliveryId}`} className="font-semibold text-sky-700 underline">
                                  {d.stage === 'DELIVERED' ? 'View Receipt & Audit' : 'Inspect Delivery'}
                                </Link>
                              </div>
                            ))}
                          </div>
                          <div className="mt-2 sm:flex sm:justify-between">
                            <div className="sm:flex">
                              <p className="flex items-center text-sm text-gray-500">
                                Requested: {request.requestedQty} | Reserved: {request.reservedQty} | Fulfilled: {request.fulfilledQty}
                              </p>
                            </div>
                            <div className="mt-2 flex items-center text-sm text-gray-500 sm:mt-0">
                              <p>
                                Created: {new Date(request.createdAt).toLocaleDateString()}
                              </p>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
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
