// Typed DTOs mirrored from backend contracts. Do not invent fields.
export type ProblemDetails = { status?: number; code?: string; title?: string; detail?: string; traceId?: string; errors?: Record<string, string[]> };

export type LineCatalogItem = {
  id: string; code: string; name: string; status: string; openedOn?: string | null;
  stationCount: number; updatedAt: string;
  stops: Array<{ stationId: string; stationCode: string; stationName: string; stationType: string; stationStatus: string;
    direction: number; sequenceNo: number; travelTimeSeconds: number; distanceFromOriginM: number; isInterchange: boolean }>;
};
export type LineCatalogResponse = { operatorCode: string; dataAsOf: string; lines: LineCatalogItem[] };

export type StationLineMembership = { lineId: string; lineCode: string; lineName: string; lineStatus: string;
  direction: number; sequenceNo: number; travelTimeSeconds: number; distanceFromOriginM: number };
export type StationCatalogItem = { id: string; code: string; name: string; stationType: string; status: string;
  latitude?: number | null; longitude?: number | null; minTransferSeconds: number; isInterchange: boolean;
  lines: StationLineMembership[] };
export type StationCatalogResponse = { operatorCode: string; dataAsOf: string; stations: StationCatalogItem[] };

export type MetroStationLine = { lineId: string; lineCode: string; lineName: string; direction: number; sequenceNo: number };
export type MetroMapStation = { id: string; code: string; name: string; latitude?: number | null; longitude?: number | null;
  stationType: string; status: string; isInterchange: boolean; lines: MetroStationLine[] };
export type MetroMapLine = { id: string; code: string; name: string; color?: string | null; status: string;
  stops: Array<{ stationId: string; stationCode: string; stationName: string; direction: number; sequenceNo: number; isInterchange: boolean }>;
  hasGeometry: boolean };
export type MetroMapGeometry = { lineId: string; direction: number; type: 'LineString'; coordinates: number[][]; source: string; updatedAt: string };
export type UpsertLineGeometryRequest = {
  direction: 0 | 1;
  geometry: { type: 'LineString'; coordinates: number[][] };
  source: 'VERIFIED_IMPORT' | 'MANUAL_VALIDATED';
  notes?: string | null;
  reason: string;
};
export type MetroMapResponse = { operatorCode: string; dataAsOf: string; stations: MetroMapStation[]; lines: MetroMapLine[];
  geometries: MetroMapGeometry[]; stationsWithoutCoordinates: number };
export type MetroStationSearchResponse = { query: string; total: number; items: MetroMapStation[] };
export type MetroStationAmenity = { code: string; name: string; isAvailable: boolean; note?: string | null };
export type MetroStationExit = { exitCode: string; name: string };
export type MetroStationImage = { url: string; altText?: string | null };
export type MetroStationBusRoute = { code: string; name: string; directionNote?: string | null };
export type MetroStationPoi = {
  slug: string; name: string; address?: string | null; thumbnailUrl?: string | null;
  categoryCode?: string | null; categoryName?: string | null; categoryIconUrl?: string | null;
  openingHours: string[];
};
export type MetroStationReferenceResponse = {
  operatorCode: string; dataAsOf: string; stationId: string; stationCode: string; stationName: string;
  amenities: MetroStationAmenity[]; exits: MetroStationExit[]; images: MetroStationImage[];
  busRoutes: MetroStationBusRoute[]; pois: MetroStationPoi[];
};

export type JourneyStop = { stationId: string; code: string; name: string };
export type JourneyLeg = {
  lineId: string; lineCode: string; lineName: string; direction: number;
  fromStationId: string; fromStationCode?: string; fromStationName: string;
  toStationId: string; toStationCode?: string; toStationName: string;
  segmentCount: number; travelTimeSeconds: number; distanceMeters: number;
  stations?: JourneyStop[];
};
export type JourneyTransfer = {
  stationId: string; stationCode?: string; stationName: string;
  fromLineId?: string; fromLineCode?: string; toLineId?: string; toLineCode?: string;
  minTransferSeconds: number;
};
export type JourneyOption = {
  optionIndex: number; segmentCount: number; transferCount: number;
  estimatedDurationSeconds: number; estimatedDurationMinutes: number; totalDistanceMeters: number;
  legs: JourneyLeg[]; transfers: JourneyTransfer[];
};
export type JourneySearchResponse = {
  operatorCode: string;
  origin: { id: string; code: string; name: string; status?: string };
  destination: { id: string; code: string; name: string; status?: string };
  dataAsOf: string; options: JourneyOption[];
};

export type FarePolicySummary = {
  id: string; code: string; version: number; scopeKey: string;
  status: string; effectiveFrom: string; effectiveTo?: string | null;
};
export type TicketProductSummary = {
  id?: string; code?: string; name?: string; productType?: string;
  durationValue?: number | null; durationUnit?: string | null; expiryRule?: string;
};
export type FareJourneySummary = {
  originStationId: string; originStationCode: string; originStationName: string;
  destinationStationId: string; destinationStationCode: string; destinationStationName: string;
  segmentCount: number; transferCount: number; estimatedDurationMinutes: number;
};
export type FareQuoteResponse = {
  operatorCode?: string; quotedAtUtc?: string; isReferenceQuote?: boolean;
  farePolicy?: FarePolicySummary; product?: TicketProductSummary; journey?: FareJourneySummary | null;
  baseAmountMinor: number; discountAmountMinor: number; totalAmountMinor: number; currency: string;
  requestedEligibilityGroup: string; appliedEligibilityGroup: string;
  matchedMatrixEntryId?: string | null; appliedEligibilityPolicyId?: string | null;
  pricingSource: string; ageReferenceDate?: string;
  isFreeTicket: boolean; fallbackToOrdinary: boolean; verificationRequired: boolean; eligibilityNote?: string | null;
};

export type LineStatusItem = {
  id: string; code: string; name: string; status: string; operationalState: string;
  activeIncidentCount?: number; updatedAt?: string;
};
export type StationStatusItem = {
  id: string; code: string; name: string; stationType?: string; status: string; operationalState: string;
  activeIncidentCount?: number; updatedAt?: string;
};
export type ServiceIncidentItem = {
  id: string; code: string; incidentType: string; severity: string; status: string;
  lineId?: string | null; stationId?: string | null; occurredAt: string;
  summary: string; impactSummary?: string | null; positionText?: string | null; updatedAt?: string;
};
export type ServiceNoticeItem = {
  id: string; code?: string; incidentId?: string | null; audience: string; title: string; content: string;
  emergencyTemplate?: boolean; validFrom: string; validTo?: string | null; publishedAt?: string | null; updatedAt?: string;
};
export type TripEtaItem = {
  plannedTripId: string; tripCode?: string; lineId?: string; lineCode?: string; direction?: number;
  stationId: string; stationCode?: string; stationName?: string; etaStatus?: string;
  expectedArrivalAt?: string | null; expectedDepartureAt?: string | null;
  recordedAt?: string; source?: string; note?: string | null;
};
export type ServiceStatusResponse = {
  operatorCode?: string; overallStatus: string; dataAsOf: string; etaAvailable: boolean;
  lines: LineStatusItem[]; stations: StationStatusItem[];
  activeIncidents: ServiceIncidentItem[]; notices: ServiceNoticeItem[]; etaUpdates: TripEtaItem[];
};

export type TokenResult = { accessToken: string; refreshToken: string; expiresAt: string };
export type RegisterResult = { userId: string; devVerificationCode?: string };
export type MeResult = { userId: string; email: string; fullName: string; roles: string[]; profileStatus: string; operatorMember?: boolean };

export type TicketItem = { id: string; code: string; productType: string; status: string;
  issuanceStatus: string; effectiveFrom: string | null; endExclusive: string | null; serviceDate: string | null;
  originStationId: string | null; destinationStationId: string | null; qrAvailable: boolean; eligibilityGroup: string | null };
export type TicketPage<T = TicketItem> = { items: T[]; page: number; pageSize: number; total: number };
export type TicketDetail = { ticket: TicketItem; tripSuggestions: Array<{
  plannedTripId: string | null; departureAt: string | null; status: string; updatedAt: string; isReservation: boolean;
}> };
export type HistoryFilters = { fromDate?: string; toDate?: string };

// Extended DTOs for Booking, Payment, Refund, Ticket Change, Profile, Eligibility, Gate & Admin
export type BookingResponse = {
  id: string; orderCode?: string; orderVersion?: number; status: string;
  ticketProductId?: string; productType?: string; serviceDate?: string | null;
  originStationId?: string | null; destinationStationId?: string | null;
  purchaseForOther?: boolean; isBuyer?: boolean;
  subtotalMinor?: number; discountMinor?: number; totalMinor: number; currency?: string;
  paymentStartDeadline?: string | null; consentId?: string | null; consentStatus?: string | null;
  consentExpiresAt?: string | null; requestedEligibilityGroup?: string; appliedEligibilityGroup?: string;
  fallbackToOrdinary?: boolean; isFreeChild?: boolean; buyerName?: string; beneficiaryName?: string;
};
export type TripSuggestionResponse = {
  plannedTripId?: string; status?: string; departureAt?: string;
  notice?: string; holdsCapacity?: boolean;
};
export type OrderHistoryItem = {
  id: string; code: string; version: number; status: string;
  canCancel?: boolean;
  totalMinor: number; currency: string; createdAt: string; paidAt: string | null; freeConfirmedAt: string | null;
  issuedAt: string | null; beneficiaryName: string | null; productType: string;
  versions: Array<{ version: number; status: string; productType: string; serviceDate: string | null;
    totalMinor: number; eligibilityGroup: string | null }>;
};
export type PaymentHistoryItem = {
  id: string; orderId: string; orderVersion: number | null; code: string;
  amountMinor: number; currency: string; status: string; reconciliationStatus: string;
  initiatedAt: string; succeededAt: string | null;
  refunds: Array<{ id: string; amountMinor: number; status: string }>;
};
export type PaymentResponse = {
  id: string; orderId: string; paymentCode?: string; provider?: string; status: string;
  amountMinor: number; currency?: string; checkoutUrl?: string | null;
  attemptNumber?: number; waitExpiresAt?: string | null; reconciliationStatus?: string;
  initiatedAt?: string; succeededAt?: string | null;
};
export type RefundResponse = {
  id: string; requestCode?: string; paymentId: string; ticketId: string;
  reasonType: string; requestedAmountMinor: number; approvedAmountMinor?: number | null;
  status: string; transactionStatus?: string | null; reason?: string | null; createdAt?: string;
};
export type TicketChangeResponse = {
  id: string; requestCode?: string; ticketId: string; status: string; reasonType: string;
  originalServiceDate?: string; requestedServiceDate: string;
  originalOriginStationId?: string | null; newOriginStationId?: string | null;
  changeSequence?: number; appliedAt?: string | null;
};
export type ProfileResponse = {
  userId?: string; email: string; fullName: string; birthDate?: string | null;
  locale?: string; phoneNumber?: string | null; emailNotifications?: boolean;
  citizenIdLast4?: string | null; bankCode?: string | null; bankAccountLast4?: string | null;
  bankHolderName?: string | null; status: string; updatedAt?: string; identityFieldsLocked?: boolean;
};
export type EligibilityAttachmentItem = {
  id: string; fileName: string; contentType: string; size: number;
  uploadedAt?: string; purgedAt?: string | null; replacedAt?: string | null;
};
export type EligibilityDecisionItem = {
  id?: string; status: string; reason?: string | null; actorUserId?: string;
  occurredAt: string; validFrom?: string | null; validTo?: string | null;
};
export type EligibilityEvidenceItem = {
  id: string; category: string; status: string; validFrom?: string | null; validTo?: string | null;
  fileName?: string | null; contentType?: string | null; size?: number | null;
  decisionReason?: string | null; decidedAt?: string | null; createdAt?: string; updatedAt?: string;
  evidenceHold?: boolean;
  verificationSource?: 'MANUAL' | 'REGISTRY';
  passengerName?: string | null; passengerBirthDate?: string | null; citizenIdLast4?: string | null;
  attachments?: EligibilityAttachmentItem[];
  decisions?: EligibilityDecisionItem[];
};
export type GateEntryContext = {
  stationId?: string | null; plannedTripId?: string | null; direction?: number | null;
  enteredAt?: string | null; source?: 'RECORDED_ENTRY' | 'TICKET_ORIGIN';
};
export type GateScanResult = {
  requestId: string; decision: 'Allow' | 'Deny' | 'Pending' | string;
  reasonCode?: string | null; processedAt?: string;
  passages?: Array<{ ticketId?: string; ticketCode?: string; status?: string; entryContext?: GateEntryContext | null }>;
};
export type GateDevice = {
  id: string; stationId: string; code: string; name: string;
  gateAction: 'ENTRY' | 'EXIT' | 'BOTH'; isSimulated: boolean;
};
export type GateDeviceList = { items: GateDevice[] };
export type GateBoardingTrip = {
  id: string; stationId: string; tripCode: string; lineCode: string; direction: 0 | 1;
  plannedDepartureAt: string; destinationStationName: string;
  loadStatus: 'AVAILABLE' | 'FULL' | 'NO_DATA' | 'NO_LIMIT'; isSimulated: boolean;
};
export type GateBoardingTripList = { items: GateBoardingTrip[] };
export type GateTicketLookup = {
  ticketId: string; ticketCode: string; status: string; productType?: string;
  effectiveFrom?: string | null; expiresAt?: string | null;
  openJourneyId?: string | null; pairedJourneyId?: string | null; passengerName?: string | null;
};
export type GateQrChallengeRequest = {
  requestId: string; operationId: string; action: 'DISPLAY' | 'REPLACE';
  fullName: string; birthDate: string; reason: string;
};
export type GateQrAccessRequest = GateQrChallengeRequest & (
  | { verificationMethod: 'EMAIL'; challengeId: string; emailCode: string }
  | { verificationMethod: 'DOCUMENT'; noEmailAccess: boolean; documentMatchesProfile: boolean; evidenceReference: string }
);
export type GateQrReceipt = {
  requestId: string; operationId: string; ticketId: string;
  status: 'QUEUED' | 'Pending' | 'DENIED' | 'READY'; code: string;
  challengeId?: string | null; expiresAt?: string | null; deliveryStatus?: string | null;
};
export type GateEscalationItem = {
  requestId: string; sourceRequestId: string; actorUserId?: string;
  createdAt: string; reason?: string; evidenceReference?: string; status?: string;
};
export type AdminAccountItem = {
  userId: string; email: string; fullName: string; status: string; roles: string[];
};
export type AdminProductItem = {
  id: string; code: string; name: string; productType: string; status: string;
  durationValue?: number | null; durationUnit?: string | null;
};
export type RevenueReportResponse = {
  from: string; to: string; timezone: string; dataAsOf: string;
  totals: {
    actualCollectedMinor: number; validPaidOrderValueMinor: number;
    incorrectOrExcessCollectedMinor: number; successfulRefundMinor: number;
    pendingRefundMinor: number; netCashflowMinor: number; paymentCount: number;
  };
  lineRows: Array<{
    lineId: string | null; paymentCount: number; actualCollectedMinor: number;
    validPaidOrderValueMinor: number; incorrectOrExcessCollectedMinor: number;
    successfulRefundMinor: number; pendingRefundMinor: number; netCashflowMinor: number;
  }>;
  passengerUsage: { validEntryCount: number; validExitCount: number; uniquePassengerAccountCount: number };
  rows: Array<{
    businessDate: string; paymentCount: number; actualCollectedMinor: number;
    validPaidOrderValueMinor: number; incorrectOrExcessCollectedMinor: number;
    successfulRefundMinor: number; pendingRefundMinor: number; netCashflowMinor: number;
  }>;
};
export type TicketReportResponse = {
  from: string; to: string; timezone: string; dataAsOf: string;
  totals: {
    readyTicketCount: number; pendingIssuanceTicketCount: number;
    freeOrderCount: number; paidOrderCount: number;
  };
  page: number; pageSize: number; totalRows: number;
  rows: Array<{
    ticketId: string; ticketCode: string; issuedAt: string; ticketProductId: string;
    lineId: string | null; ticketStatus: string; issuanceStatus: string; isFreeOrder: boolean;
  }>;
};
export type PagedResult<T> = { items: T[]; page?: number; pageSize?: number; total?: number; totalCount?: number };
