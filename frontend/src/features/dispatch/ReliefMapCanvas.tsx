import { useEffect } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { MapContainer, Marker, Polyline, Popup, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import { MapCentre, MapDelivery, MapShelter, MapVolunteer, RouteStop } from '../../lib/types';

interface ReliefMapCanvasProps {
  centres: MapCentre[];
  shelters: MapShelter[];
  volunteers: MapVolunteer[];
  deliveries: MapDelivery[];
  routeStops: RouteStop[];
  pickMode: boolean;
  onPickLocation?: (lat: number, lng: number) => void;
}

function makeIcon(bg: string, border: string, label: string, pulse = false) {
  return L.divIcon({
    className: 'winteraid-map-pin',
    html: `<div style="display:flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:9999px;background:${bg};border:2px solid ${border};color:#fff;font-weight:700;font-size:11px;box-shadow:0 2px 6px rgba(15,23,42,0.35);${
      pulse ? 'outline:3px solid rgba(239,68,68,0.35);' : ''
    }">${label}</div>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
    popupAnchor: [0, -14],
  });
}

const CENTRE_ICON = makeIcon('#0284c7', '#ffffff', 'C');
const SHELTER_ICON = makeIcon('#059669', '#ffffff', 'S');
const HIGH_RISK_ICON = makeIcon('#dc2626', '#fef2f2', '!', true);
const VOLUNTEER_ICON = makeIcon('#7c3aed', '#ffffff', 'V');

function FitBounds({ points }: { points: Array<[number, number]> }) {
  const map = useMap();
  useEffect(() => {
    if (points.length === 0) return;
    if (points.length === 1) {
      map.setView(points[0], 12);
      return;
    }
    const bounds = L.latLngBounds(points);
    map.fitBounds(bounds, { padding: [36, 36], maxZoom: 13 });
  }, [map, points]);
  return null;
}

function MapClickPicker({ active, onPick }: { active: boolean; onPick?: (lat: number, lng: number) => void }) {
  useMapEvents({
    click(e: L.LeafletMouseEvent) {
      if (active && onPick) {
        onPick(Number(e.latlng.lat.toFixed(6)), Number(e.latlng.lng.toFixed(6)));
      }
    },
  });
  return null;
}

export function ReliefMapCanvas({
  centres,
  shelters,
  volunteers,
  deliveries,
  routeStops,
  pickMode,
  onPickLocation,
}: ReliefMapCanvasProps) {
  const allPoints: Array<[number, number]> = [];
  for (const c of centres) allPoints.push([c.location.lat, c.location.lng]);
  for (const s of shelters) if (s.location) allPoints.push([s.location.lat, s.location.lng]);
  for (const v of volunteers) if (v.location) allPoints.push([v.location.lat, v.location.lng]);

  const routePositions: Array<[number, number]> = routeStops
    .filter((st) => st.location !== null)
    .map((st) => [st.location!.lat, st.location!.lng]);

  const defaultCenter: [number, number] = allPoints[0] || [28.6139, 77.209];

  return (
    <div className="bg-white rounded-lg shadow-sm border border-slate-200 overflow-hidden">
      <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-slate-50">
        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-700">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-full bg-sky-600 inline-block" /> Collection Centre ({centres.length})
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-full bg-emerald-600 inline-block" /> Shelter (
            {shelters.filter((s) => s.location && s.riskCategory !== 'High' && s.riskCategory !== 'Severe').length})
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-full bg-red-600 inline-block" /> High/Severe Risk Shelter (
            {shelters.filter((s) => s.location && (s.riskCategory === 'High' || s.riskCategory === 'Severe')).length})
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-full bg-purple-600 inline-block" /> Volunteer ({volunteers.filter((v) => v.location).length})
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-4 h-0.5 border-b-2 border-dashed border-purple-500 inline-block" /> Delivery
          </span>
          {routePositions.length >= 2 && (
            <span className="inline-flex items-center gap-1.5 font-semibold text-sky-700">
              <span className="w-4 h-0.5 bg-sky-600 inline-block" /> Planned Route
            </span>
          )}
        </div>
        {pickMode && (
          <span className="text-xs font-semibold text-purple-700 bg-purple-50 px-2.5 py-1 rounded border border-purple-200">
            Click anywhere on the map to set your volunteer coordinates
          </span>
        )}
      </div>

      <div className="h-[440px] w-full relative z-0">
        <MapContainer center={defaultCenter} zoom={allPoints.length > 0 ? 11 : 4} className="h-full w-full" scrollWheelZoom>
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <FitBounds points={allPoints} />
          <MapClickPicker active={pickMode} onPick={onPickLocation} />

          {/* Donation Centres */}
          {centres.map((c) => (
            <Marker key={c.inventoryId} position={[c.location.lat, c.location.lng]} icon={CENTRE_ICON}>
              <Popup>
                <div className="text-xs space-y-1">
                  <div className="font-bold text-sky-700">Collection Centre Lot</div>
                  <div>{c.location.label || c.inventoryId.slice(0, 12)}</div>
                  <div>
                    Item: <strong>{c.itemType}</strong>
                  </div>
                  <div>
                    Available: <strong>{c.availableQty}</strong> / Total: {c.totalQty}
                  </div>
                  <div className="text-slate-500">
                    {c.location.lat.toFixed(4)}, {c.location.lng.toFixed(4)}
                  </div>
                </div>
              </Popup>
            </Marker>
          ))}

          {/* Shelters */}
          {shelters
            .filter((s) => s.location !== null)
            .map((s) => {
              const isHigh = s.riskCategory === 'High' || s.riskCategory === 'Severe';
              return (
                <Marker
                  key={s.shelterId}
                  position={[s.location!.lat, s.location!.lng]}
                  icon={isHigh ? HIGH_RISK_ICON : SHELTER_ICON}
                >
                  <Popup>
                    <div className="text-xs space-y-1">
                      <div className="font-bold text-slate-900">{s.shelterName}</div>
                      {s.riskCategory && (
                        <div className={isHigh ? 'text-red-700 font-semibold' : 'text-slate-700'}>
                          ColdWave Risk: {s.riskCategory} ({s.riskScore}/100)
                        </div>
                      )}
                      <div>
                        Open Need: <strong>{s.openQty}</strong> / Requested: {s.requestedQty}
                      </div>
                      {s.weatherWarning.hasWarning && (
                        <div className="text-amber-800 bg-amber-50 p-1 rounded border border-amber-200">
                          {s.weatherWarning.message}
                        </div>
                      )}
                    </div>
                  </Popup>
                </Marker>
              );
            })}

          {/* Consented Available Volunteers */}
          {volunteers
            .filter((v) => v.location !== null)
            .map((v) => (
              <Marker key={v.volunteerId} position={[v.location!.lat, v.location!.lng]} icon={VOLUNTEER_ICON}>
                <Popup>
                  <div className="text-xs space-y-1">
                    <div className="font-bold text-purple-700">{v.displayName}</div>
                    <div>Available (Opt-In Location Shared)</div>
                    <div>Capacity: {v.capacity} units</div>
                  </div>
                </Popup>
              </Marker>
            ))}

          {/* Active & Filtered Deliveries Polylines */}
          {deliveries
            .filter((d) => d.pickupLocation && d.destinationLocation)
            .map((d) => (
              <Polyline
                key={d.deliveryId}
                positions={[
                  [d.pickupLocation!.lat, d.pickupLocation!.lng],
                  [d.destinationLocation!.lat, d.destinationLocation!.lng],
                ]}
                pathOptions={{ color: '#9333ea', weight: 2.5, dashArray: '6 6', opacity: 0.75 }}
              >
                <Popup>
                  <div className="text-xs space-y-1">
                    <div className="font-bold">Delivery #{d.deliveryId.slice(4, 12)}</div>
                    <div>Stage: {d.stage}</div>
                    <div>
                      {d.qty} {d.itemType} → {d.shelterName}
                    </div>
                    {d.straightLineKm !== null && (
                      <div className="text-slate-500">{d.straightLineKm} km straight-line</div>
                    )}
                  </div>
                </Popup>
              </Polyline>
            ))}

          {/* Multi-Stop Nearest-Neighbour Route Overlay */}
          {routePositions.length >= 2 && (
            <Polyline positions={routePositions} pathOptions={{ color: '#0284c7', weight: 4, opacity: 0.9 }} />
          )}
        </MapContainer>
      </div>
    </div>
  );
}
