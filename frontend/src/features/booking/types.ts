export type EligibilityGroup = 'ORDINARY' | 'STUDENT' | 'ELDERLY' | 'CHILD_UNDER_6';

export interface CatalogStation {
  id: string;
  name: string;
  code: string;
  sequenceOrder: number;
  stationType?: string;
  status?: string;
}

export interface CatalogLine {
  id: string;
  name: string;
  code: string;
  color?: string;
  status?: string;
  stations: CatalogStation[];
}

export interface TicketProduct {
  id: string;
  productCode: string;
  name: string;
  type: 'SINGLE_TRIP' | 'DAY' | 'WEEK' | 'MONTH';
  basePriceMinor?: number;
  description?: string;
  subtitle?: string;
  features?: string[];
}

export interface FareQuoteResponse {
  operatorCode: string;
  quotedAtUtc: string;
  isReferenceQuote: boolean;
  product?: {
    id: string;
    code: string;
    name: string;
    productType: string;
  };
  journey?: {
    originStationId: string;
    originStationCode: string;
    originStationName: string;
    destinationStationId: string;
    destinationStationCode: string;
    destinationStationName: string;
    segmentCount: number;
    transferCount: number;
    estimatedDurationMinutes: number;
  };
  baseAmountMinor: number;
  discountAmountMinor: number;
  totalAmountMinor: number;
  currency: string;
  requestedEligibilityGroup: string;
  appliedEligibilityGroup: string;
  pricingSource: string;
  isFreeTicket: boolean;
  fallbackToOrdinary: boolean;
  verificationRequired: boolean;
  eligibilityNote?: string;
}

export interface BookingSelection {
  ticketProductId: string;
  serviceDate?: string;
  originStationId?: string;
  destinationStationId?: string;
  journeyOptionIndex?: number;
  eligibilityGroup: EligibilityGroup;
  beneficiaryUserId?: string;
  beneficiaryEmail?: string;
}

export interface BookingResponse {
  id: string;
  orderCode: string;
  orderVersion: number;
  status: 'DRAFT' | 'PENDING_PAYMENT' | 'PAID' | 'PENDING_ISSUE' | 'ISSUED' | 'CANCELLED' | 'EXPIRED';
  ticketProductId: string;
  serviceDate?: string;
  originStationId?: string;
  destinationStationId?: string;
  purchaseForOther: boolean;
  isBuyer: boolean;
  totalMinor: number;
  subtotalMinor?: number;
  discountMinor: number;
  currency: string;
  farePolicyVersionId: string;
  paymentStartDeadline: string;
  consentId?: string;
  consentStatus?: string;
  consentExpiresAt?: string;
  requestedEligibilityGroup: EligibilityGroup;
  appliedEligibilityGroup: EligibilityGroup;
  fallbackToOrdinary?: boolean;
  isFreeChild?: boolean;
  buyerName?: string;
  beneficiaryName?: string;
}

export interface PaymentResponse {
  id: string;
  orderId: string;
  paymentCode: string;
  provider: string;
  status: 'PENDING' | 'SUCCEEDED' | 'FAILED' | 'EXPIRED' | 'CANCELLED' | 'REFUNDED' | 'PARTIALLY_REFUNDED';
  amountMinor: number;
  currency: string;
  providerPaymentReference?: string;
  idempotencyKey: string;
  initiatedAt: string;
  checkoutUrl?: string;
  attemptNumber?: number;
  waitExpiresAt?: string;
  verifiedAt?: string;
  reconciliationStatus?: string;
}

export interface RetryPaymentResult {
  payment: PaymentResponse;
  retried: boolean;
}

export interface IssuedTicketSummary {
  id: string;
  code: string;
  productType: string;
  status: string;
  issuanceStatus: string;
  effectiveFrom?: string;
  endExclusive?: string;
  serviceDate?: string;
  qrAvailable: boolean;
  eligibilityGroup?: string;
}

export interface TripSuggestionResponse {
  orderVersion: number;
  status: string;
  plannedTripId?: string;
  lineId?: string;
  direction?: number;
  departureAt?: string;
  reason?: string;
  source?: string;
  computedAt?: string;
  holdsCapacity: boolean;
  notice: string;
}

export interface FreeIssueResult {
  orderId: string;
  orderVersion: number;
  status: string;
  ticketIds: string[];
}

export interface AuthUser {
  userId: string;
  email: string;
  fullName: string;
  roles: string[];
  profileStatus: string;
}
