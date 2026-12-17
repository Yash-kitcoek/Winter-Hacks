export type ItemType = 'BLANKET' | 'JACKET' | 'SWEATER' | 'OTHER';
export type Condition = 'NEW' | 'GOOD' | 'USABLE';
export type Urgency = 'CRITICAL' | 'HIGH' | 'NORMAL' | 'LOW';
export type DeliveryStage = 'CLAIMED' | 'PICKED_UP' | 'IN_TRANSIT' | 'DELIVERED' | 'CANCELLED';

export interface InventoryLot {
  inventoryId: string;
  centreId: string;
  itemType: ItemType;
  totalQty: number;
  availableQty: number;
  reservedQty: number;
  deliveredQty: number;
  createdAt: string;
}

export interface ShelterRequest {
  requestId: string;
  shelterId: string;
  name: string;
  itemType: ItemType;
  urgency: Urgency;
  requestedQty: number;
  openQty: number;
  reservedQty: number;
  fulfilledQty: number;
  surplusQty: number;
  ver: number;
  createdAt: string;
}

export interface Match extends ShelterRequest {
  score: number;
  reasons: string[];
}

export interface Delivery {
  deliveryId: string;
  inventoryId: string;
  requestId: string;
  volunteerId: string;
  qty: number;
  surplusQty: number;
  stage: DeliveryStage;
  ver: number;
  attempts?: number;
  createdAt: string;
}
