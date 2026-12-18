import { DigitalReceipt } from '../../lib/types';

interface DigitalReceiptCardProps {
  receipt: DigitalReceipt;
}

export function DigitalReceiptCard({ receipt }: DigitalReceiptCardProps) {
  function handleDownload() {
    const lines = [
      'WINTERAID VERIFIED DELIVERY RECEIPT',
      '===================================',
      `Delivery ID:        ${receipt.deliveryId}`,
      `Final Status:       ${receipt.finalStatus}`,
      `Shelter:            ${receipt.shelterName} (${receipt.shelterId || 'N/A'})`,
      `Donating Centre:    ${receipt.pickupLabel || receipt.centreId || receipt.inventoryId}`,
      `Delivered Item:     ${receipt.itemType}`,
      `Delivered Quantity: ${receipt.deliveredQty} units`,
      `Volunteer ID:       ${receipt.volunteerId}`,
      `Verified By:        ${receipt.verifiedBy} (${receipt.verificationMethod})`,
      `Pickup Time:        ${receipt.pickedUpAt ? new Date(receipt.pickedUpAt).toLocaleString() : 'N/A'}`,
      `Verified Time:      ${new Date(receipt.verificationTimestamp).toLocaleString()}`,
      `Receipt Signature:  ${receipt.receiptSignature}`,
    ].join('\n');

    const blob = new Blob([lines], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `winteraid-receipt-${receipt.deliveryId.slice(0, 12)}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="bg-white border-2 border-emerald-200 rounded-xl shadow-sm overflow-hidden print:border print:shadow-none">
      <div className="bg-emerald-700 text-white px-5 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div>
          <div className="text-xs uppercase tracking-wider text-emerald-100 font-semibold">
            Verified Handover Receipt
          </div>
          <h3 className="text-lg font-bold">WinterAid Digital Delivery Receipt</h3>
        </div>
        <div className="flex items-center gap-2 print:hidden">
          <button
            type="button"
            onClick={() => window.print()}
            className="px-3 py-1.5 rounded-md text-xs font-semibold bg-white/15 hover:bg-white/25 text-white border border-white/30"
          >
            Print Receipt
          </button>
          <button
            type="button"
            onClick={handleDownload}
            className="px-3 py-1.5 rounded-md text-xs font-semibold bg-white text-emerald-800 hover:bg-emerald-50"
          >
            Download Receipt
          </button>
        </div>
      </div>

      <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
        <div>
          <div className="text-slate-500">Delivery Identifier</div>
          <div className="font-mono font-semibold text-slate-900 break-all">{receipt.deliveryId}</div>
        </div>
        <div>
          <div className="text-slate-500">Final Status</div>
          <div className="font-bold text-emerald-700">{receipt.finalStatus} (HMAC Verified)</div>
        </div>
        <div>
          <div className="text-slate-500">Receiving Shelter</div>
          <div className="font-semibold text-slate-900">{receipt.shelterName}</div>
        </div>
        <div>
          <div className="text-slate-500">Donating Centre / Lot</div>
          <div className="font-semibold text-slate-900">
            {receipt.pickupLabel || receipt.centreId || receipt.inventoryId}
          </div>
        </div>
        <div>
          <div className="text-slate-500">Delivered Item &amp; Quantity</div>
          <div className="font-bold text-slate-900">
            {receipt.deliveredQty} × {receipt.itemType}
          </div>
        </div>
        <div>
          <div className="text-slate-500">Volunteer Identifier</div>
          <div className="font-mono text-slate-800 break-all">{receipt.volunteerId}</div>
        </div>
        <div>
          <div className="text-slate-500">Verification Timestamp</div>
          <div className="font-medium text-slate-900">
            {new Date(receipt.verificationTimestamp).toLocaleString()}
          </div>
        </div>
        <div>
          <div className="text-slate-500">Method &amp; Receipt Signature</div>
          <div className="font-mono text-slate-700">
            {receipt.verificationMethod} • {receipt.receiptSignature}
          </div>
        </div>
      </div>
    </div>
  );
}
