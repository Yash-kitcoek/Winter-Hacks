import { useState, FormEvent } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { api } from '../../lib/api';
import { ItemType } from '../../lib/types';
import { AppShell } from '../../components/AppShell';
import { LocationFields } from '../../components/LocationFields';
import { LocationFormValues, parseOptionalLocation } from '../../lib/location';

export default function InventoryNew() {
  const [itemType, setItemType] = useState<ItemType>('BLANKET');
  const [qty, setQty] = useState('');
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

      const locResult = parseOptionalLocation(location);
      if (locResult.error) {
        setError(locResult.error);
        setLoading(false);
        return;
      }

      await api('/inventory', 'POST', {
        itemType,
        qty: quantity,
        ...(locResult.location ? { location: locResult.location } : {}),
      });

      navigate('/inventory');
    } catch (err) {
      setError('Failed to create inventory lot');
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
              to="/inventory"
              className="text-sm text-sky-600 hover:text-sky-800"
            >
              ← Back to Inventory
            </Link>
          </div>

          <div className="bg-white rounded-2xl shadow-sm ring-1 ring-slate-200">
            <div className="px-4 py-5 sm:p-6">
              <h3 className="text-lg leading-6 font-medium text-gray-900 mb-4">
                Add Donation to Inventory
              </h3>

              <form onSubmit={handleSubmit} className="space-y-6">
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
                    Quantity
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
                    placeholder="Enter quantity"
                  />
                </div>

                <LocationFields
                  value={location}
                  onChange={setLocation}
                  title="Collection Centre Coordinates (Optional)"
                  helperText="Helps ColdWave identify the nearest suitable collection centre for high-risk shelters."
                />

                {error && (
                  <div className="rounded-md bg-red-50 p-4">
                    <div className="text-sm text-red-700">{error}</div>
                  </div>
                )}

                <div className="flex justify-end space-x-3">
                  <Link
                    to="/inventory"
                    className="inline-flex items-center px-4 py-2 border border-gray-300 shadow-sm text-sm font-medium rounded-md text-gray-700 bg-white hover:bg-gray-50"
                  >
                    Cancel
                  </Link>
                  <button
                    type="submit"
                    disabled={loading}
                    className="inline-flex items-center px-4 py-2 border border-transparent text-sm font-medium rounded-md text-white btn-gradient disabled:opacity-50"
                  >
                    {loading ? 'Creating...' : 'Create Inventory Lot'}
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
