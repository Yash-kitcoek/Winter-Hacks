export interface LocationFormValues {
  lat: string;
  lng: string;
  label: string;
}

// eslint-disable-next-line react-refresh/only-export-components -- small helper used with this form
export function parseOptionalLocation(values: LocationFormValues):
  | { location?: { lat: number; lng: number; label?: string }; error?: string } {
  const latRaw = values.lat.trim();
  const lngRaw = values.lng.trim();
  const labelRaw = values.label.trim();

  if (!latRaw && !lngRaw) {
    return { location: undefined };
  }
  if (!latRaw || !lngRaw) {
    return { error: 'Provide both latitude and longitude, or leave both blank' };
  }

  const lat = Number(latRaw);
  const lng = Number(lngRaw);
  if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
    return { error: 'Latitude must be between -90 and 90' };
  }
  if (!Number.isFinite(lng) || lng < -180 || lng > 180) {
    return { error: 'Longitude must be between -180 and 180' };
  }

  return {
    location: {
      lat,
      lng,
      ...(labelRaw ? { label: labelRaw } : {}),
    },
  };
}

interface LocationFieldsProps {
  value: LocationFormValues;
  onChange: (next: LocationFormValues) => void;
  title?: string;
  helperText?: string;
}

export function LocationFields({
  value,
  onChange,
  title = 'Location Coordinates (Optional)',
  helperText = 'Used for ColdWave weather monitoring and nearest-centre matching. Leave blank if unavailable.',
}: LocationFieldsProps) {
  return (
    <div className="rounded-md border border-slate-200 bg-slate-50 p-4 space-y-3">
      <div>
        <h4 className="text-sm font-medium text-slate-800">{title}</h4>
        <p className="text-xs text-slate-500 mt-0.5">{helperText}</p>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label htmlFor="loc-lat" className="block text-xs font-medium text-slate-700">
            Latitude
          </label>
          <input
            type="number"
            id="loc-lat"
            step="any"
            min="-90"
            max="90"
            value={value.lat}
            onChange={(e) => onChange({ ...value, lat: e.target.value })}
            placeholder="e.g. 28.6139"
            className="mt-1 block w-full border border-slate-300 rounded-md shadow-sm py-1.5 px-3 text-sm focus:outline-none focus:ring-sky-500 focus:border-sky-500"
          />
        </div>
        <div>
          <label htmlFor="loc-lng" className="block text-xs font-medium text-slate-700">
            Longitude
          </label>
          <input
            type="number"
            id="loc-lng"
            step="any"
            min="-180"
            max="180"
            value={value.lng}
            onChange={(e) => onChange({ ...value, lng: e.target.value })}
            placeholder="e.g. 77.2090"
            className="mt-1 block w-full border border-slate-300 rounded-md shadow-sm py-1.5 px-3 text-sm focus:outline-none focus:ring-sky-500 focus:border-sky-500"
          />
        </div>
      </div>
      <div>
        <label htmlFor="loc-label" className="block text-xs font-medium text-slate-700">
          Area / District Label (Optional)
        </label>
        <input
          type="text"
          id="loc-label"
          maxLength={120}
          value={value.label}
          onChange={(e) => onChange({ ...value, label: e.target.value })}
          placeholder="e.g. North District Relief Hub"
          className="mt-1 block w-full border border-slate-300 rounded-md shadow-sm py-1.5 px-3 text-sm focus:outline-none focus:ring-sky-500 focus:border-sky-500"
        />
      </div>
    </div>
  );
}
