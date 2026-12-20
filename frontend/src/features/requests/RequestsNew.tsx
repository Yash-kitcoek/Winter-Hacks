import { useState, FormEvent } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { api } from '../../lib/api';
import { ItemType, Urgency } from '../../lib/types';
import { AppShell } from '../../components/AppShell';
import { LocationFields } from '../../components/LocationFields';
import { LocationFormValues, parseOptionalLocation } from '../../lib/location';

export default function RequestsNew() {
  const [itemType, setItemType] = useState<ItemType>('BLANKET');
  const [qty, setQty] = useState('');
  const [urgency, setUrgency] = useState<Urgency>('NORMAL');
  const [name, setName] = useState('');
  const [peopleAffected, setPeopleAffected] = useState('');
  const [vulnerablePeopleCount, setVulnerablePeopleCount] = useState('');
  const [location, setLocation] = useState<LocationFormValues>({ lat: '', lng: '', label: '' });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const navigate = useNavigate();

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const quantity = parseInt(qty, 10);
      if (quantity <= 0 || !Number.isInteger(quantity)) {
        setError('Quantity must be a positive whole number');
        setLoading(false);
        return;
      }

      let parsedPeople: number | undefined;
      if (peopleAffected.trim()) {
        const count = Number(peopleAffected);
        if (!Number.isInteger(count) || count <= 0) {
          setError('People affected must be a positive whole number');
          setLoading(false);
          return;
        }
        parsedPeople = count;
      }

      let parsedVulnerable: number | undefined;
      if (vulnerablePeopleCount.trim()) {
        const vCount = Number(vulnerablePeopleCount);
        if (!Number.isInteger(vCount) || vCount < 0) {
          setError('Vulnerable people count must be a non-negative whole number');
          setLoading(false);
          return;
        }
        if (parsedPeople !== undefined && vCount > parsedPeople) {
          setError('Vulnerable people count cannot exceed total people affected');
          setLoading(false);
          return;
        }
        parsedVulnerable = vCount;
      }

      const locResult = parseOptionalLocation(location);
      if (locResult.error) {
        setError(locResult.error);
        setLoading(false);
        return;
      }

      await api('/requests', 'POST', {
        itemType,
        qty: quantity,
        urgency,
        name,
        ...(parsedPeople !== undefined ? { peopleAffected: parsedPeople } : {}),
        ...(parsedVulnerable !== undefined ? { vulnerablePeopleCount: parsedVulnerable } : {}),
        ...(locResult.location ? { location: locResult.location } : {}),
      });

      navigate('/requests');
    } catch (err) {
      setError('Failed to create request');
    } finally {
      setLoading(false);
    }
  }

  return (
    <AppShell>
      <div className="max-w-3xl mx-auto px-4 py-8 sm:px-6 lg:px-8">
        <div className="">
          <div className="mb-6">
            <Link
              to="/requests"
              className="text-sm text-sky-600 hover:text-sky-800"
            >
              ← Back to Requests
            </Link>
          </div>

          <div className="bg-white rounded-2xl shadow-sm ring-1 ring-slate-200">
            <div className="px-4 py-5 sm:p-6">
              <h3 className="text-lg leading-6 font-medium text-gray-900 mb-4">
                Create Shelter Request
              </h3>

              <form onSubmit={handleSubmit} className="space-y-6">
                <div>
                  <label htmlFor="name" className="block text-sm font-medium text-gray-700">
                    Shelter/NGO Name
                  </label>
                  <input
                    type="text"
                    id="name"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="mt-1 block w-full border border-gray-300 rounded-md shadow-sm py-2 px-3 focus:outline-none focus:ring-blue-500 focus:border-blue-500 sm:text-sm"
                    placeholder="Enter shelter or NGO name"
                  />
                </div>

                <div>
                  <label htmlFor="itemType" className="block text-sm font-medium text-gray-700">
                    Item Type
                  </label>
                  <select
                    id="itemType"
                    value={itemType}
                    onChange={(e) => setItemType(e.target.value as ItemType)}
                    className="mt-1 block w-full pl-3 pr-10 py-2 text-base border-gray-300 focus:outline-none focus:ring-blue-500 focus:border-blue-500 sm:text-sm rounded-md"
                  >
                    <option value="BLANKET">Blanket</option>
                    <option value="JACKET">Jacket</option>
                    <option value="SWEATER">Sweater</option>
                    <option value="OTHER">Other</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="qty" className="block text-sm font-medium text-gray-700">
                    Quantity Needed
                  </label>
                  <input
                    type="number"
                    id="qty"
                    min="1"
                    step="1"
                    required
                    value={qty}
                    onChange={(e) => setQty(e.target.value)}
                    className="mt-1 block w-full border border-gray-300 rounded-md shadow-sm py-2 px-3 focus:outline-none focus:ring-blue-500 focus:border-blue-500 sm:text-sm"
                    placeholder="Enter quantity needed"
                  />
                </div>

                <div>
                  <label htmlFor="urgency" className="block text-sm font-medium text-gray-700">
                    Urgency
                  </label>
                  <select
                    id="urgency"
                    value={urgency}
                    onChange={(e) => setUrgency(e.target.value as Urgency)}
                    className="mt-1 block w-full pl-3 pr-10 py-2 text-base border-gray-300 focus:outline-none focus:ring-blue-500 focus:border-blue-500 sm:text-sm rounded-md"
                  >
                    <option value="CRITICAL">Critical</option>
                    <option value="HIGH">High</option>
                    <option value="NORMAL">Normal</option>
                    <option value="LOW">Low</option>
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="peopleAffected" className="block text-sm font-medium text-gray-700">
                      People Affected (Optional)
                    </label>
                    <input
                      type="number"
                      id="peopleAffected"
                      min="1"
                      step="1"
                      value={peopleAffected}
                      onChange={(e) => setPeopleAffected(e.target.value)}
                      className="mt-1 block w-full border border-gray-300 rounded-md shadow-sm py-2 px-3 focus:outline-none focus:ring-blue-500 focus:border-blue-500 sm:text-sm"
                      placeholder="Total occupants needing winter items"
                    />
                  </div>
                  <div>
                    <label htmlFor="vulnerablePeopleCount" className="block text-sm font-medium text-gray-700">
                      Vulnerable People Count (Optional)
                    </label>
                    <input
                      type="number"
                      id="vulnerablePeopleCount"
                      min="0"
                      step="1"
                      value={vulnerablePeopleCount}
                      onChange={(e) => setVulnerablePeopleCount(e.target.value)}
                      className="mt-1 block w-full border border-gray-300 rounded-md shadow-sm py-2 px-3 focus:outline-none focus:ring-blue-500 focus:border-blue-500 sm:text-sm"
                      placeholder="Elderly / children / high-exposure count"
                    />
                    <p className="mt-1 text-[11px] text-gray-500">
                      Aggregate count only — do not enter names or medical details.
                    </p>
                  </div>
                </div>

                <LocationFields value={location} onChange={setLocation} />

                {error && (
                  <div className="rounded-md bg-red-50 p-4">
                    <div className="text-sm text-red-700">{error}</div>
                  </div>
                )}

                <div className="flex justify-end space-x-3">
                  <Link
                    to="/requests"
                    className="inline-flex items-center px-4 py-2 border border-gray-300 shadow-sm text-sm font-medium rounded-md text-gray-700 bg-white hover:bg-gray-50"
                  >
                    Cancel
                  </Link>
                  <button
                    type="submit"
                    disabled={loading}
                    className="inline-flex items-center px-4 py-2 border border-transparent text-sm font-medium rounded-md text-white btn-gradient disabled:opacity-50"
                  >
                    {loading ? 'Creating...' : 'Create Request'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
