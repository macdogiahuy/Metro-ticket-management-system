export type EligibilityGroup = 'ORDINARY' | 'STUDENT' | 'ELDERLY' | 'CHILD_UNDER_6';

export interface CatalogStation {
  id: string;
  name: string;
  code: string;
  sequenceOrder: number;
}

export interface CatalogLine {
  id: string;
  name: string;
  code: string;
  color?: string;
  stations: CatalogStation[];
}

export interface TicketProduct {
  id: string;
  productCode: string;
  name: string;
  type: 'SINGLE_TRIP' | 'PASS_1D' | 'PASS_3D' | 'PASS_30D';
  basePriceMinor: number;
  description?: string;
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
  status: 'DRAFT' | 'PENDING_PAYMENT' | 'PAID' | 'PENDING_ISSUE' | 'CANCELLED' | 'EXPIRED';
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
}

export interface RetryPaymentResult {
  payment: PaymentResponse;
  retried: boolean;
}

export interface IssuedTicketSummary {
  id: string;
  ticketCode: string;
  ticketType: string;
  status: string;
  qrPayload?: string;
}
