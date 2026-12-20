import { useCallback, useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { api, ApiException } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { Delivery, ShelterRequest } from '../../lib/types';
import { AppShell } from '../../components/AppShell';
import { DigitalReceiptCard } from './DigitalReceiptCard';

const STAGES = ['CLAIMED', 'PICKED_UP', 'IN_TRANSIT', 'DELIVERED'] as const;

function formatDeliveryError(err: unknown): string {
  if (err instanceof ApiException) {
    switch (err.code) {
      case 'WRONG_CODE': {
        const rem = err.extra?.attemptsRemaining;
        return `Incorrect verification code.${rem !== undefined ? ` Attempts remaining: ${rem}.` : ''}`;
      }
      case 'LOCKED':
        return 'Verification locked after 5 incorrect attempts. Ask the shelter or coordinator to refresh the handover code.';
      case 'CODE_EXPIRED':
        return 'Handover code expired. Ask the shelter or coordinator to issue a fresh handover code.';
      case 'MISSING_VERIFICATION_STATE':
        return 'Verification state is missing for this delivery. Ask the shelter or coordinator to rotate/issue a handover code.';
      case 'CODE_REQUIRED':
        return 'Enter the 6-digit handover verification code provided by the shelter recipient.';
      case 'QR_DELIVERY_MISMATCH':
        return 'Scanned QR token belongs to a different delivery.';
      case 'BAD_QR_PAYLOAD':
        return 'Unrecognized QR handover payload format.';
      case 'RESOLVE_SURPLUS_FIRST':
        return 'Resolve delivery surplus (reroute or return) before verifying completion.';
      case 'ALREADY_DELIVERED':
        return 'This delivery has already been verified and completed.';
      default:
        return err.code;
    }
  }
  return err instanceof Error ? err.message : 'Operation failed';
}

export default function DeliveryDetail() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const [delivery, setDelivery] = useState<Delivery | null>(null);
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [code, setCode] = useState('');
  const [qrPayload, setQrPayload] = useState('');
  const [options, setOptions] = useState<ShelterRequest[]>([]);

  const isVolunteer = user?.role === 'VOLUNTEER' || delivery?.volunteerId === user?.userId;
  const isShelterOrCoord = Boolean(delivery?.handoverCode) || user?.role === 'SHELTER' || user?.role === 'COORDINATOR';

  useEffect(() => {
    if (delivery?.surplusQty) api<ShelterRequest[]>(`/deliveries/${id}/options`).then(setOptions).catch(() => setOptions([]));
  }, [id, delivery?.ver, delivery?.surplusQty]);

  async function resolve(path: string, body?: unknown) {
    setError('');
    setNotice('');
    setUpdating(true);
    try {
      await api(`/deliveries/${id}/${path}`, 'POST', body);
    } catch (err) {
      setError(formatDeliveryError(err));
    } finally {
      await loadDelivery();
      setUpdating(false);
    }
  }

  const loadDelivery = useCallback(async () => {
    try {
      const data = await api<Delivery>(`/deliveries/${id}`);
      setDelivery(data);
    } catch {
      setError('Failed to load delivery');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadDelivery();
  }, [loadDelivery]);

  async function updateStage(newStage: string) {
    setError('');
    setNotice('');
    setUpdating(true);

    try {
      if (newStage === 'DELIVERED') {
        const cleanCode = code.trim();
        const cleanQr = qrPayload.trim();
        if (!cleanCode && !cleanQr) {
          setError('Enter the 6-digit handover code or paste/scan the shelter QR handover payload.');
          setUpdating(false);
          return;
        }
        await api(`/deliveries/${id}/verify`, 'POST', {
          ...(cleanCode ? { code: cleanCode } : {}),
          ...(cleanQr ? { qrPayload: cleanQr } : {}),
        });
        setNotice('Handover verified and delivery marked DELIVERED.');
      } else {
        await api(`/deliveries/${id}/stage`, 'POST', { stage: newStage });
      }
      await loadDelivery();
      setCode('');
      setQrPayload('');
    } catch (err) {
      setError(formatDeliveryError(err));
      await loadDelivery();
    } finally {
      setUpdating(false);
    }
  }

  async function handleRefreshCode() {
    setError('');
    setNotice('');
    setUpdating(true);
    try {
      await api(`/deliveries/${id}/code/refresh`, 'POST');
      await loadDelivery();
      setNotice('Generated a fresh handover code and reset failed attempt counter.');
    } catch (err) {
      setError(formatDeliveryError(err));
    } finally {
      setUpdating(false);
    }
  }

  async function handleQrImageUpload(file: File | undefined) {
    if (!file) return;
    setError('');
    const Detector = (window as unknown as { BarcodeDetector?: new (opts: { formats: string[] }) => { detect: (img: ImageBitmap) => Promise<Array<{ rawValue?: string }>> } }).BarcodeDetector;
    if (!Detector) {
      setError('Browser QR camera decoding is not supported on this device; paste the QR handover token or enter the 6-digit code.');
      return;
    }
    try {
      const bitmap = await createImageBitmap(file);
      const detector = new Detector({ formats: ['qr_code'] });
      const codes = await detector.detect(bitmap);
      if (codes.length > 0 && codes[0].rawValue) {
        setQrPayload(codes[0].rawValue);
        setNotice('QR handover token decoded. Tap Verify & Complete Delivery to validate on backend.');
      } else {
        setError('No QR code detected in the selected image.');
      }
    } catch {
      setError('Unable to decode QR image; enter the 6-digit code manually.');
    }
  }

  if (loading) {
    return (
      <AppShell>
        <div className="min-h-[60vh] flex items-center justify-center">
          <div className="text-lg text-slate-600">Loading delivery...</div>
        </div>
      </AppShell>
    );
  }

  if (!delivery) {
    return (
      <AppShell>
        <div className="min-h-[60vh] flex items-center justify-center">
          <div className="text-lg text-slate-700">Delivery not found</div>
        </div>
      </AppShell>
    );
  }

  const canAdvance = () => {
    if (delivery.surplusQty > 0 && delivery.stage !== 'CLAIMED') return false;
    if (delivery.stage === 'DELIVERED' || delivery.stage === 'CANCELLED') return false;
    return isVolunteer;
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
  const attemptsUsed = delivery.attempts || 0;
  const isLocked = attemptsUsed >= 5 || delivery.verificationStatus === 'LOCKED';
  const stageIdx = STAGES.indexOf(delivery.stage as (typeof STAGES)[number]);

  return (
    <AppShell>
      <div className="max-w-3xl mx-auto py-6 px-4 sm:px-6 lg:px-8 space-y-6">
        <div className="flex items-center justify-between">
          <Link to="/deliveries" className="text-sm text-sky-700 hover:text-sky-900 font-medium">
            ← Back to Deliveries
          </Link>
          <span
            className={`px-3 py-1 rounded-full text-xs font-semibold ${
              delivery.verificationStatus === 'VERIFIED' || delivery.stage === 'DELIVERED'
                ? 'bg-emerald-100 text-emerald-800'
                : isLocked
                  ? 'bg-red-100 text-red-800'
                  : 'bg-amber-100 text-amber-800'
            }`}
          >
            {delivery.stage === 'DELIVERED'
              ? 'Verified Delivery'
              : isLocked
                ? 'Verification Locked'
                : 'Awaiting Handover Verification'}
          </span>
        </div>

        {/* Stage Stepper */}
        {delivery.stage !== 'CANCELLED' && (
          <div className="bg-white rounded-lg shadow-sm border border-slate-200 p-4">
            <div className="grid grid-cols-4 gap-2 text-center">
              {STAGES.map((st, idx) => {
                const done = stageIdx >= idx;
                return (
                  <div key={st} className="space-y-1.5">
                    <div className={`h-2 rounded-full ${done ? 'bg-purple-600' : 'bg-slate-200'}`} />
                    <div className={`text-[11px] font-semibold ${done ? 'text-purple-800' : 'text-slate-400'}`}>
                      {st.replace('_', ' ')}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Delivery Summary Card */}
        <div className="bg-white shadow-sm ring-1 ring-slate-200 overflow-hidden rounded-2xl">
          <div className="px-5 py-4 border-b border-slate-200">
            <h2 className="text-lg font-bold text-slate-900">
              {delivery.shelterName || 'Relief Delivery'} • {delivery.qty} {delivery.itemType || 'units'}
            </h2>
            <p className="mt-0.5 text-xs font-mono text-slate-500 break-all">ID: {delivery.deliveryId}</p>
          </div>
          <dl className="divide-y divide-slate-100 text-sm">
            <div className="py-3 px-5 grid grid-cols-3 gap-2">
              <dt className="font-medium text-slate-500">Status</dt>
              <dd className="col-span-2 font-semibold text-purple-800">{delivery.stage}</dd>
            </div>
            <div className="py-3 px-5 grid grid-cols-3 gap-2">
              <dt className="font-medium text-slate-500">Verification</dt>
              <dd className="col-span-2 text-slate-900">
                {delivery.verificationStatus || 'PENDING'} ({attemptsUsed}/5 incorrect attempts)
                {delivery.handoverExpiresAt && delivery.stage !== 'DELIVERED' && (
                  <span className="block text-xs text-slate-500">
                    Code valid until {new Date(delivery.handoverExpiresAt).toLocaleString()}
                  </span>
                )}
              </dd>
            </div>
            {delivery.surplusQty > 0 && (
              <div className="py-3 px-5 grid grid-cols-3 gap-2 bg-amber-50">
                <dt className="font-medium text-amber-800">Surplus</dt>
                <dd className="col-span-2 text-amber-900">
                  {delivery.surplusQty} units — resolve before handover verification
                </dd>
              </div>
            )}
            <div className="py-3 px-5 grid grid-cols-3 gap-2">
              <dt className="font-medium text-slate-500">Created At</dt>
              <dd className="col-span-2 text-slate-800">{new Date(delivery.createdAt).toLocaleString()}</dd>
            </div>
          </dl>
        </div>

        {error && (
          <div className="rounded-md bg-red-50 border border-red-200 p-4 text-sm text-red-700">{error}</div>
        )}
        {notice && (
          <div className="rounded-md bg-emerald-50 border border-emerald-200 p-4 text-sm text-emerald-800">{notice}</div>
        )}

        {/* Authorized Shelter / Coordinator Verification Code Card */}
        {isShelterOrCoord && delivery.handoverCode && !['DELIVERED', 'CANCELLED'].includes(delivery.stage) && (
          <div className="bg-sky-50 border border-sky-200 rounded-lg p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-sky-950">Authorized Shelter Handover Verification Code</h3>
                <p className="text-xs text-sky-800">
                  Share this 6-digit code with the volunteer only when physically receiving the supplies.
                </p>
              </div>
              <button
                type="button"
                disabled={updating}
                onClick={handleRefreshCode}
                className="px-3 py-1.5 rounded text-xs font-semibold bg-white border border-sky-300 text-sky-800 hover:bg-sky-100"
              >
                Rotate Code
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-4">
              <div className="px-4 py-2 rounded-md bg-white border border-sky-300 font-mono text-2xl font-bold tracking-widest text-slate-900">
                {delivery.handoverCode}
              </div>
              {delivery.qrPayload && (
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(delivery.qrPayload!);
                    setNotice('QR handover token copied to clipboard.');
                  }}
                  className="px-3 py-2 rounded-md text-xs font-semibold bg-sky-700 text-white hover:bg-sky-800"
                >
                  Copy QR Handover Token
                </button>
              )}
            </div>
          </div>
        )}

        {/* Surplus Resolution */}
        {delivery.surplusQty > 0 && isVolunteer && (
          <div className="bg-amber-50 border border-amber-200 rounded-lg p-5 space-y-3">
            <h3 className="font-semibold text-amber-950">Need changed: {delivery.surplusQty} extra units</h3>
            {options.map((o) => {
              const q = Math.min(o.openQty, delivery.surplusQty);
              return (
                <button
                  key={o.requestId}
                  disabled={updating}
                  className="block w-full text-left px-4 py-2 rounded-md border bg-white text-sm"
                  onClick={() =>
                    resolve('reroute', {
                      toRequestId: o.requestId,
                      qty: q,
                      key: `${delivery.deliveryId}-${delivery.ver}-${o.requestId}`,
                    })
                  }
                >
                  Re-route {q} to {o.name || 'shelter'} ({o.urgency})
                </button>
              );
            })}
            <button
              disabled={updating}
              onClick={() => resolve('return')}
              className="px-4 py-2 rounded-md text-sm text-white bg-slate-800"
            >
              Return {delivery.surplusQty} to the centre
            </button>
          </div>
        )}

        {/* Volunteer Handover & Stage Actions */}
        {canAdvance() && nextStage && (
          <div className="bg-white shadow-sm ring-1 ring-slate-200 rounded-2xl p-5 space-y-4">
            <h3 className="text-base font-bold text-slate-900">
              {nextStage === 'DELIVERED' ? 'Mandatory Handover Verification' : 'Advance Delivery Stage'}
            </h3>

            {nextStage === 'DELIVERED' && (
              <div className="space-y-4">
                <div>
                  <label htmlFor="code" className="block text-xs font-semibold text-slate-700">
                    6-Digit Shelter Handover Code (Required)
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    id="code"
                    value={code}
                    disabled={isLocked}
                    onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    className="mt-1 block w-full border border-slate-300 rounded-md shadow-sm py-3 px-4 font-mono text-xl tracking-widest focus:outline-none focus:ring-purple-500 focus:border-purple-500 disabled:bg-slate-100"
                    placeholder="000000"
                    maxLength={6}
                  />
                </div>

                <div className="border-t border-slate-200 pt-3 space-y-2">
                  <label htmlFor="qrPayload" className="block text-xs font-medium text-slate-600">
                    Or Verify via Shelter QR Handover Token (Same HMAC Verification)
                  </label>
                  <input
                    type="text"
                    id="qrPayload"
                    value={qrPayload}
                    disabled={isLocked}
                    onChange={(e) => setQrPayload(e.target.value)}
                    className="block w-full border border-slate-300 rounded-md py-2 px-3 text-xs font-mono"
                    placeholder="winteraid://handover?deliveryId=...&code=..."
                  />
                  <label className="inline-block text-xs font-semibold text-purple-700 cursor-pointer underline">
                    Scan QR Photo from Camera / Gallery
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      className="sr-only"
                      onChange={(e) => handleQrImageUpload(e.target.files?.[0])}
                    />
                  </label>
                </div>
              </div>
            )}

            <button
              onClick={() => updateStage(nextStage)}
              disabled={updating || (nextStage === 'DELIVERED' && isLocked)}
              className="w-full inline-flex justify-center items-center px-4 py-3 border border-transparent text-sm font-semibold rounded-md text-white btn-gradient disabled:opacity-50"
            >
              {updating
                ? 'Verifying...'
                : nextStage === 'DELIVERED'
                  ? 'Verify Code & Complete Delivery'
                  : `Mark as ${nextStage.replace('_', ' ')}`}
            </button>
          </div>
        )}

        {/* Digital Delivery Receipt */}
        {delivery.stage === 'DELIVERED' && delivery.receipt && (
          <DigitalReceiptCard receipt={delivery.receipt} />
        )}

        {/* Immutable Audit History */}
        <div className="bg-white shadow-sm ring-1 ring-slate-200 rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-slate-900">Immutable Delivery Audit Trail</h3>
            <span className="text-[11px] px-2 py-0.5 rounded bg-slate-100 text-slate-600 font-medium">
              Append-Only Log
            </span>
          </div>
          {!delivery.auditTrail || delivery.auditTrail.length === 0 ? (
            <p className="text-xs text-slate-500">No audit events recorded yet.</p>
          ) : (
            <ol className="space-y-2.5 border-l-2 border-slate-200 pl-4 ml-1">
              {delivery.auditTrail.map((ev) => (
                <li key={ev.auditId} className="text-xs space-y-0.5">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-900">{ev.eventType}</span>
                    <span className="text-slate-500">{new Date(ev.timestamp).toLocaleString()}</span>
                  </div>
                  <div className="text-slate-600">
                    Status: {ev.status} • Qty: {ev.qty} • Actor: <span className="font-mono">{ev.actorId.length > 18 ? `${ev.actorId.slice(0, 12)}…` : ev.actorId}</span>
                    {ev.verificationMethod ? ` • Method: ${ev.verificationMethod}` : ''}
                    {ev.attempt ? ` • Failed Attempt #${ev.attempt}` : ''}
                  </div>
                </li>
              ))}
            </ol>
          )}
        </div>
      </div>
    </AppShell>
  );
}
