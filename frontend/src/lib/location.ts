// Parses the optional lat/lng/label form fields shared by inventory, request and shelter forms.
export interface LocationFormValues {
  lat: string;
  lng: string;
  label: string;
}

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
