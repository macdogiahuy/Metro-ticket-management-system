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
export type MetroMapResponse = { operatorCode: string; dataAsOf: string; stations: MetroMapStation[]; lines: MetroMapLine[];
  geometries: MetroMapGeometry[]; stationsWithoutCoordinates: number };
export type MetroStationSearchResponse = { query: string; total: number; items: MetroMapStation[] };

export type JourneyLeg = { lineId: string; lineCode: string; lineName: string; direction: number;
  fromStationId: string; fromStationName: string; toStationId: string; toStationName: string;
  segmentCount: number; travelTimeSeconds: number; distanceMeters: number };
export type JourneyOption = { optionIndex: number; segmentCount: number; transferCount: number;
  estimatedDurationSeconds: number; estimatedDurationMinutes: number; totalDistanceMeters: number;
  legs: JourneyLeg[]; transfers: Array<{ stationId: string; stationName: string; minTransferSeconds: number }> };
export type JourneySearchResponse = { operatorCode: string; origin: { id: string; code: string; name: string };
  destination: { id: string; code: string; name: string }; dataAsOf: string; options: JourneyOption[] };

export type FareQuoteResponse = { product?: { id?: string; code?: string; name?: string }; baseAmountMinor: number;
  discountAmountMinor: number; totalAmountMinor: number; currency: string;
  requestedEligibilityGroup: string; appliedEligibilityGroup: string; pricingSource: string;
  isFreeTicket: boolean; fallbackToOrdinary: boolean; verificationRequired: boolean; eligibilityNote?: string };

export type ServiceStatusResponse = { operatorCode?: string; overallStatus: string; dataAsOf: string; etaAvailable: boolean;
  lines: Array<{ id: string; code: string; name: string; status: string; operationalState: string }>;
  stations: Array<{ id: string; code: string; name: string; status: string; operationalState: string }>;
  activeIncidents: Array<{ id: string; code: string; incidentType: string; severity: string; status: string; title: string;
    description?: string; occurredAt: string }>;
  notices: Array<{ id: string; title: string; content: string; audience: string; validFrom: string; validTo?: string }>;
  etaUpdates: Array<{ plannedTripId: string; stationId: string; expectedArrivalAt?: string; expectedDepartureAt?: string }> };

export type TokenResult = { accessToken: string; refreshToken: string; expiresAt: string };
export type RegisterResult = { userId: string; devVerificationCode?: string };
export type MeResult = { userId: string; email: string; fullName: string; roles: string[]; profileStatus: string };

export type TicketItem = { id: string; ticketCode?: string; status?: string; productName?: string;
  validFrom?: string; validUntil?: string; originStationId?: string; destinationStationId?: string };
export type TicketPage = { items: TicketItem[]; page: number; pageSize: number; total: number };
