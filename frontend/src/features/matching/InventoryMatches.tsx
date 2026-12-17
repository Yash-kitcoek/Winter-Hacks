import { useEffect, useState, useRef, FormEvent } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { api, ApiException } from '../../lib/api';
import { Match } from '../../lib/types';

export default function InventoryMatches() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [matches, setMatches] = useState<Match[]>([]);
  const [loading, setLoading] = useState(true);
  const [claiming, setClaiming] = useState(false);
  const [error, setError] = useState('');
  const [selectedRequest, setSelectedRequest] = useState<string>('');
  const [claimQty, setClaimQty] = useState('');
  const [left, setLeft] = useState(0);
  const [race, setRace] = useState('');
  const keys = useRef<Record<string, string>>({});
  const keyFor = (s: string) => (keys.current[s] ??= crypto.randomUUID());

  async function claim(qty: number) {
    const sig = `${selectedRequest}:${qty}`;
    await api('/deliveries/claim', 'POST', { inventoryId: id, requestId: selectedRequest, qty, key: keyFor(sig) });
    delete keys.current[sig];
    navigate('/deliveries');
  }

  // Demo: five real claims at the same moment. Use a demo lot.
  async function raceTest() {
    const qty = Number(claimQty);
    if (!Number.isInteger(qty) || qty <= 0) return setError('Enter a quantity first');
    const out = await Promise.allSettled([1, 2, 3, 4, 5].map(() =>
      api('/deliveries/claim', 'POST', { inventoryId: id, requestId: selectedRequest, qty, key: crypto.randomUUID() })));
    const won = out.filter((o) => o.status === 'fulfilled').length;
    setRace(`5 claims of ${qty} at once: ${won} accepted, ${5 - won} refused`);
    loadMatches();
  }

  useEffect(() => {
    loadMatches();
  }, [id]);

  async function loadMatches() {
    try {
      const data = await api<Match[]>(`/inventory/${id}/matches`);
      setMatches(data);
    } catch (err) {
      setError('Failed to load matches');
    } finally {
      setLoading(false);
    }
  }

  async function handleClaim(e: FormEvent) {
    e.preventDefault();
    if (!selectedRequest || !claimQty) return;

    setError('');
    setClaiming(true);

    try {
      const quantity = parseInt(claimQty);
      if (quantity <= 0 || !Number.isInteger(quantity)) {
        setError('Quantity must be a positive whole number');
        setClaiming(false);
        return;
      }

      setLeft(0);
      await claim(quantity);
    } catch (err) {
      if (err instanceof ApiException) {
        if (err.code === 'CHANGED' && err.extra?.maxClaimableNow !== undefined) {
          setLeft(Number(err.extra.maxClaimableNow));
          setError(
            `Stock changed! Maximum claimable now: ${err.extra.maxClaimableNow} units`
          );
          loadMatches(); // Refresh
        } else {
          setError(err.code);
        }
      } else {
        setError('Failed to claim delivery');
      }
    } finally {
      setClaiming(false);
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-xl">Loading matches...</div>
      </div>
    );
  }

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

      <div className="max-w-7xl mx-auto py-6 sm:px-6 lg:px-8">
        <div className="px-4 py-6 sm:px-0">
          <div className="mb-6">
            <Link
              to="/inventory"
              className="text-sm text-blue-600 hover:text-blue-800"
            >
              ← Back to Inventory
            </Link>
          </div>

          <h2 className="text-2xl font-bold text-gray-900 mb-6">
            Matching Shelter Requests
          </h2>

          {error && (
            <div className="rounded-md bg-red-50 p-4 mb-4">
              <div className="text-sm text-red-700">{error}</div>
            </div>
          )}

          {left > 0 && (
            <button onClick={() => claim(left).then(() => setLeft(0)).catch(() => { setLeft(0); setError('Stock changed again, please retry'); loadMatches(); })}
              className="mb-4 px-4 py-2 rounded-md text-white bg-green-600">Claim {left} instead</button>
          )}
          {race && <div className="mb-4 rounded-md bg-blue-50 p-4 text-sm">{race}</div>}

          {matches.length === 0 ? (
            <div className="text-center py-12 bg-white rounded-lg shadow">
              <p className="text-gray-500">No matching requests found.</p>
            </div>
          ) : (
            <>
              <div className="bg-white shadow overflow-hidden sm:rounded-md mb-6">
                <ul className="divide-y divide-gray-200">
                  {matches.map((match) => (
                    <li
                      key={match.requestId}
                      className={`cursor-pointer hover:bg-gray-50 ${
                        selectedRequest === match.requestId ? 'bg-blue-50' : ''
                      }`}
                      onClick={() => setSelectedRequest(match.requestId)}
                    >
                      <div className="px-4 py-4 sm:px-6">
                        <div className="flex items-center justify-between">
                          <div className="flex-1">
                            <div className="flex items-center justify-between">
                              <div>
                                <p className="text-sm font-medium text-green-600">
                                  {match.name}
                                </p>
                                <p className="text-xs text-gray-500 mt-1">
                                  {match.itemType}
                                </p>
                              </div>
                              <div className="ml-2">
                                <p className="text-lg font-bold text-gray-900">
                                  Score: {match.score}
                                </p>
                              </div>
                            </div>
                            <div className="mt-2 flex flex-wrap gap-2">
                              {match.reasons.map((reason, idx) => (
                                <span
                                  key={idx}
                                  className="px-2 py-1 text-xs font-medium bg-gray-100 text-gray-700 rounded"
                                >
                                  {reason}
                                </span>
                              ))}
                            </div>
                            <div className="mt-2 text-sm text-gray-500">
                              Open quantity: {match.openQty}
                            </div>
                          </div>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>

              {selectedRequest && (
                <div className="bg-white shadow sm:rounded-lg p-6">
                  <h3 className="text-lg font-medium text-gray-900 mb-4">
                    Claim Delivery
                  </h3>
                  <form onSubmit={handleClaim} className="space-y-4">
                    <div>
                      <label
                        htmlFor="claimQty"
                        className="block text-sm font-medium text-gray-700"
                      >
                        Quantity to Claim
                      </label>
                      <input
                        type="number"
                        id="claimQty"
                        min="1"
                        step="1"
                        required
                        value={claimQty}
                        onChange={(e) => setClaimQty(e.target.value)}
                        className="mt-1 block w-full border border-gray-300 rounded-md shadow-sm py-2 px-3 focus:outline-none focus:ring-blue-500 focus:border-blue-500 sm:text-sm"
                        placeholder="Enter quantity"
                      />
                    </div>
                    <div className="flex justify-end space-x-3">
                      <button type="button" onClick={raceTest} className="px-4 py-2 text-sm rounded-md border">Race test (5 claims)</button>
                      <button
                        type="submit"
                        disabled={claiming}
                        className="inline-flex items-center px-4 py-2 border border-transparent text-sm font-medium rounded-md text-white bg-purple-600 hover:bg-purple-700 disabled:opacity-50"
                      >
                        {claiming ? 'Claiming...' : 'Claim Delivery'}
                      </button>
                    </div>
                  </form>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
