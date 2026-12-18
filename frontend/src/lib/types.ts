export type ItemType = 'BLANKET' | 'JACKET' | 'SWEATER' | 'OTHER';
export type Condition = 'NEW' | 'GOOD' | 'USABLE';
export type Urgency = 'CRITICAL' | 'HIGH' | 'NORMAL' | 'LOW';
export type DeliveryStage = 'CLAIMED' | 'PICKED_UP' | 'IN_TRANSIT' | 'DELIVERED' | 'CANCELLED';
export type RiskCategory = 'Watch' | 'Elevated' | 'High' | 'Severe';
export type FreshnessStatus = 'FRESH' | 'STALE' | 'UNAVAILABLE';
export type EligibilityStatus = 'MONITORED' | 'MISSING_COORDINATES' | 'WEATHER_UNAVAILABLE';

export interface GeoLocation {
  lat: number;
  lng: number;
  label?: string;
}

export interface InventoryLot {
  inventoryId: string;
  centreId: string;
  itemType: ItemType;
  totalQty: number;
  availableQty: number;
  reservedQty: number;
  deliveredQty: number;
  location?: GeoLocation;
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
  location?: GeoLocation;
  latitude?: number;
  longitude?: number;
  peopleCount?: number;
  peopleAffected?: number;
  vulnerablePeopleCount?: number;
  lastDeliveryAt?: string;
  reportedAt?: string;
  currentStockQty?: number;
  createdAt: string;
}

export interface FactorContribution {
  raw: number;
  weight: number;
  contribution: number;
}

export interface AllocationBreakdown {
  coldRisk: FactorContribution;
  deprivation: FactorContribution;
  vulnerability: FactorContribution;
  urgency: FactorContribution;
  unmetGap: FactorContribution;
}

export interface Match extends ShelterRequest {
  score: number;
  priorityScore?: number;
  traditionalScore?: number;
  recommendedQty?: number;
  traditionalQty?: number;
  stageAAlloc?: number;
  stageBAlloc?: number;
  waitHours?: number;
  coverageRatioBefore?: number;
  coldRiskSource?: 'COLDWAVE_SNAPSHOT' | 'DEFAULT_NEUTRAL';
  riskCategory?: RiskCategory | null;
  vulnerabilitySource?: string;
  breakdown?: AllocationBreakdown;
  explanation?: string;
  reasons: string[];
}

export interface ShelterCoverageMetric {
  shelterId: string;
  shelterName: string;
  requestedQty: number;
  coveredBefore: number;
  allocatedQty: number;
  coveredAfter: number;
  remainingOpen: number;
  coverageRatio: number;
}

export interface PlanMetrics {
  totalOpenDemand: number;
  totalRequestedDemand: number;
  totalAllocatedUnits: number;
  unmetDemand: number;
  demandFulfilledPct: number;
  overallCoveragePct: number;
  sheltersReached: number;
  totalRequests: number;
  unmetNeedHours: number;
  giniCoefficient: number;
  shelterCoverage: ShelterCoverageMetric[];
}

export interface AllocationPlanResponse {
  lot: InventoryLot;
  generatedAt: string;
  weights: {
    coldRisk: number;
    deprivation: number;
    vulnerability: number;
    urgency: number;
    unmetGap: number;
  };
  disclaimer: string;
  matches: Match[];
  metrics: {
    equity: PlanMetrics;
    traditional: PlanMetrics;
    comparison: {
      giniDelta: number;
      sheltersReachedDelta: number;
      unmetNeedHoursDelta: number;
      allocatedDelta: number;
    };
  };
}

export type VerificationStatus = 'PENDING' | 'VERIFIED' | 'LOCKED';

export interface DeliveryAuditEvent {
  auditId: string;
  deliveryId: string;
  volunteerId: string;
  shelterId: string | null;
  requestId: string;
  inventoryId: string;
  eventType: string;
  actorId: string;
  qty: number;
  status: DeliveryStage;
  timestamp: string;
  attempt?: number;
  verifiedBy?: string;
  verificationMethod?: string;
}

export interface DigitalReceipt {
  deliveryId: string;
  requestId: string;
  inventoryId: string;
  shelterId: string | null;
  shelterName: string;
  centreId: string | null;
  pickupLabel: string | null;
  itemType: ItemType;
  deliveredQty: number;
  volunteerId: string;
  pickedUpAt: string | null;
  verificationTimestamp: string;
  verifiedBy: string;
  verificationMethod: string;
  finalStatus: DeliveryStage;
  receiptSignature: string;
}

export interface Delivery {
  deliveryId: string;
  inventoryId: string;
  requestId: string;
  shelterId?: string;
  shelterName?: string;
  centreId?: string;
  itemType?: ItemType;
  volunteerId: string;
  qty: number;
  surplusQty: number;
  stage: DeliveryStage;
  verificationStatus?: VerificationStatus;
  handoverExpiresAt?: string;
  ver: number;
  attempts?: number;
  pickupLocation?: GeoLocation;
  destinationLocation?: GeoLocation;
  pickedUpAt?: string;
  inTransitAt?: string;
  deliveredAt?: string;
  verifiedAt?: string;
  verifiedBy?: string;
  verificationMethod?: string;
  handoverCode?: string;
  qrPayload?: string;
  auditTrail?: DeliveryAuditEvent[];
  receipt?: DigitalReceipt | null;
  createdAt: string;
}

export interface WeatherDispatchWarning {
  hasWarning: boolean;
  weatherStatus: string;
  severity: 'HIGH' | 'ADVISORY' | 'NONE';
  riskCategory?: RiskCategory | null;
  riskScore?: number | null;
  isDeteriorating?: boolean;
  roadStatusAssumed: boolean;
  requiresHumanApproval: boolean;
  message: string | null;
}

export interface MapCentre {
  inventoryId: string;
  centreId: string;
  itemType: ItemType;
  availableQty: number;
  reservedQty: number;
  deliveredQty: number;
  totalQty: number;
  location: GeoLocation;
}

export interface MapShelter {
  shelterId: string;
  shelterName: string;
  location: GeoLocation | null;
  openQty: number;
  requestedQty: number;
  fulfilledQty: number;
  reservedQty: number;
  highestUrgency: Urgency;
  riskScore: number | null;
  riskCategory: RiskCategory | null;
  isDeteriorating: boolean;
  freshnessStatus: FreshnessStatus;
  weatherWarning: WeatherDispatchWarning;
  openRequestIds: string[];
}

export interface MapVolunteer {
  volunteerId: string;
  displayName: string;
  available: boolean;
  capacity: number;
  shareLocation: boolean;
  location: GeoLocation | null;
  updatedAt: string | null;
}

export type VolunteerProfile = MapVolunteer;

export interface MapDelivery {
  deliveryId: string;
  inventoryId: string;
  requestId: string;
  volunteerId: string;
  itemType: ItemType;
  shelterName: string;
  qty: number;
  surplusQty: number;
  stage: DeliveryStage;
  pickupLocation: GeoLocation | null;
  destinationLocation: GeoLocation | null;
  straightLineKm: number | null;
  createdAt: string;
}

export interface MapOverviewResponse {
  generatedAt: string;
  distanceType: 'STRAIGHT_LINE';
  distanceDisclaimer: string;
  centres: MapCentre[];
  shelters: MapShelter[];
  volunteers: MapVolunteer[];
  deliveries: MapDelivery[];
  weatherAlerts: Array<WeatherDispatchWarning & { shelterId: string; shelterName: string; location: GeoLocation | null }>;
}

export interface CandidateCentre {
  inventoryId: string;
  centreId: string;
  itemType: ItemType;
  availableQty: number;
  allocatableQty: number;
  location: GeoLocation | null;
  hasCoordinates: boolean;
  distanceKm: number | null;
  distanceType: 'STRAIGHT_LINE';
  suitabilityScore: number;
}

export interface DispatchTask {
  taskId: string;
  inventoryId: string;
  centreId: string;
  requestId: string;
  shelterId: string;
  shelterName: string;
  itemType: ItemType;
  requiredQty: number;
  availableQty: number;
  recommendedQty: number;
  urgency: Urgency;
  priorityScore: number;
  pickupLocation: GeoLocation | null;
  destinationLocation: GeoLocation | null;
  distanceKm: number | null;
  distanceType: 'STRAIGHT_LINE';
  candidateCentres: CandidateCentre[];
  weatherWarning: WeatherDispatchWarning;
  status: string;
}

export interface DispatchTasksResponse {
  generatedAt: string;
  distanceType: 'STRAIGHT_LINE';
  distanceDisclaimer: string;
  tasks: DispatchTask[];
}

export interface RouteStop {
  order: number;
  stopType: 'PICKUP' | 'DELIVERY';
  inventoryId?: string;
  requestId?: string;
  shelterId?: string;
  label: string;
  location: GeoLocation | null;
  itemType: ItemType;
  qty: number;
  openQty?: number;
  priorityScore?: number;
  legDistanceKm: number;
  cumulativeDistanceKm: number;
  weatherWarning: WeatherDispatchWarning | null;
}

export interface MultiStopRouteResponse {
  distanceType: 'STRAIGHT_LINE';
  distanceDisclaimer: string;
  strategy: string;
  inventoryId?: string;
  itemType?: ItemType;
  orderedStops: RouteStop[];
  totalStraightLineKm: number;
  totalAssignedQty: number;
  capacityUsed: number;
  volunteerCapacity: number;
  weatherWarnings: Array<WeatherDispatchWarning & { shelterId: string; shelterName: string }>;
  requiresHumanApproval: boolean;
  assignmentSummary: string;
}

export interface SimulationInputs {
  scenarioName: string;
  presetId: string | null;
  tempDeltaC: number;
  blanketDeltaPct: number;
  jacketDeltaPct: number;
  shelterDemandDeltaPct: number;
  volunteerAvailabilityPct: number;
  disruptedCentreDropPct: number;
  disruptPrimaryCentre: boolean;
  disruptPrimaryShelter: boolean;
  inaccessibleShelterIds: string[];
  unavailableCentreIds: string[];
}

export interface SimulationPreset {
  id: string;
  name: string;
  description: string;
  inputs: Partial<SimulationInputs>;
}

export interface SimulationStateMetrics {
  riskDistribution: {
    Watch: number;
    Elevated: number;
    High: number;
    Severe: number;
    Unavailable: number;
  };
  shelterRisks: Array<{
    shelterId: string;
    shelterName: string;
    riskScore: number | null;
    riskCategory: RiskCategory | null;
    isDeteriorating: boolean;
    inaccessible: boolean;
  }>;
  totalDemand: number;
  totalAvailableSupply: number;
  supplyByType: Record<string, number>;
  totalAllocated: number;
  remainingShortage: number;
  demandFulfilledPct: number;
  giniCoefficient: number;
  sheltersReached: number;
  shelterCoverage: Array<{
    shelterId: string;
    shelterName: string;
    requestedQty: number;
    openBefore: number;
    allocatedQty: number;
    coveredAfter: number;
    remainingShortage: number;
    coveragePct: number;
    inaccessible: boolean;
  }>;
  volunteerCount: number;
  totalVolunteerCapacity: number;
  capacityGapUnits: number;
  routeStopsCount: number;
  estimatedRouteKm: number;
}

export interface SimulationRunResponse {
  isSimulated: true;
  simulationLabel: string;
  distanceType: 'STRAIGHT_LINE';
  distanceDisclaimer: string;
  generatedAt: string;
  scenarioName: string;
  inputs: SimulationInputs;
  before: SimulationStateMetrics;
  after: SimulationStateMetrics;
  comparison: {
    newlyHighRiskShelters: Array<{
      shelterId: string;
      shelterName: string;
      riskScore: number | null;
      riskCategory: RiskCategory | null;
    }>;
    additionalInventoryRequired: number;
    shortageDelta: number;
    allocatedDelta: number;
    giniDelta: number;
    demandFulfilledPctDelta: number;
    volunteerCapacityDelta: number;
    routeDistanceDeltaKm: number;
    reassignments: Array<{
      type: string;
      shelterId: string;
      shelterName: string;
      toInventoryId?: string;
      qty: number;
      distanceKm?: number | null;
      message: string;
    }>;
    requestChanges: Array<{
      requestId: string;
      shelterId: string;
      shelterName: string;
      itemType: ItemType;
      beforePriority: number;
      afterPriority: number;
      priorityDelta: number;
      beforeAllocated: number;
      afterAllocated: number;
      allocationDelta: number;
    }>;
  };
  entities: {
    shelters: Array<{ shelterId: string; shelterName: string; hasLocation: boolean }>;
    centres: Array<{ inventoryId: string; centreId: string; itemType: ItemType; availableQty: number; label: string }>;
  };
}

export interface SavedSimulationRecord {
  simulationId: string;
  createdBy: string;
  createdAt: string;
  isSimulated: true;
  scenarioName: string;
  inputs: SimulationInputs;
  before: Partial<SimulationStateMetrics>;
  after: Partial<SimulationStateMetrics>;
  comparison: {
    newlyHighRiskCount: number;
    additionalInventoryRequired: number;
    shortageDelta: number;
    allocatedDelta: number;
    giniDelta: number;
    demandFulfilledPctDelta: number;
    volunteerCapacityDelta: number;
    routeDistanceDeltaKm: number;
    reassignmentsCount: number;
  };
  fullResult: SimulationRunResponse;
}

export interface WeatherHourlyPoint {
  time: string;
  tempC: number;
  apparentTempC: number;
  windSpeedKmh: number;
  precipProbPct: number;
}

export interface WeatherSummary {
  forecastTimestamp: string;
  currentTempC: number;
  currentApparentTempC: number;
  minTemp24hC: number;
  minTemp72hC: number;
  minApparentTemp24hC: number;
  minApparentTemp72hC: number;
  maxWindSpeedKmh: number;
  maxPrecipProbPct: number;
  coldWetHours: number;
  tempDelta24hC: number;
  tempDelta72hC: number;
  coolingDropC: number;
  hourly: WeatherHourlyPoint[];
}

export interface RiskFactor {
  key: string;
  label: string;
  points: number;
  maxPoints: number;
  value: number;
  unit: string;
  summary: string;
}

export interface ColdWaveRecommendation {
  id: string;
  shelterId: string;
  shelterName: string;
  itemType: ItemType;
  riskScore: number | null;
  riskCategory: RiskCategory | null;
  isDeteriorating: boolean;
  shelterAvailableQty: number;
  reportedRequirementQty: number;
  unmetGapQty: number;
  recommendedQty: number;
  sourceInventoryId: string | null;
  sourceAvailableQty: number;
  distanceKm: number | null;
  priority: 'CRITICAL' | 'HIGH' | 'MEDIUM';
  requiresCoordinatorApproval: boolean;
  message: string;
}

export interface ShelterRiskAssessment {
  shelterId: string;
  shelterName: string;
  location: GeoLocation | null;
  requestIds: string[];
  openRequestIds: string[];
  requestedQty: number;
  openQty: number;
  reservedQty: number;
  fulfilledQty: number;
  surplusQty: number;
  reportedPeopleCount: number;
  hasReportedPeopleCount: boolean;
  openRequestsCount: number;
  highestUrgency: Urgency;
  byItemType: Record<string, { requestedQty: number; openQty: number; reservedQty: number; fulfilledQty: number }>;
  eligibilityStatus: EligibilityStatus;
  riskScore: number | null;
  riskCategory: RiskCategory | null;
  isDeteriorating: boolean;
  factors: RiskFactor[];
  contributingFactors: string[];
  weather: WeatherSummary | null;
  forecastTimestamp: string | null;
  forecastFetchedAt: string | null;
  freshnessStatus: FreshnessStatus;
  weatherError: { code: string; message: string; failedAt: string } | null;
  dataSource: 'OPEN_METEO';
  isSimulated: boolean;
  disclaimer: string;
  recommendations: ColdWaveRecommendation[];
}

export interface RiskOverviewResponse {
  generatedAt: string;
  dataSource: 'OPEN_METEO';
  isSimulated: boolean;
  disclaimer: string;
  summary: {
    totalShelters: number;
    sheltersMonitored: number;
    sheltersMissingCoordinates: number;
    highRiskShelters: number;
    severeRiskShelters: number;
    deterioratingShelters: number;
    sheltersWithShortages: number;
    totalPeopleReported: number;
    totalOpenRequirementQty: number;
    lastForecastUpdate: string | null;
  };
  riskDistribution: {
    Watch: number;
    Elevated: number;
    High: number;
    Severe: number;
    Unavailable: number;
    MissingCoordinates: number;
  };
  recommendations: ColdWaveRecommendation[];
  shelters: ShelterRiskAssessment[];
}
