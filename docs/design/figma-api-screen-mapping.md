# Figma API-to-Screen Mapping — Metro Intra-City Ticketing System

> **Source of Truth**: `origin/dev` @ `e629d26` (cross-referenced with [backend-business-analysis.md](file:///d:/CODE/metro-ticket-management-system/docs/design/backend-business-analysis.md))  
> **Rule**: Every screen, data field, action, validation rule, and UI state below maps 1-to-1 to a real, verified backend endpoint and database entity. Zero invented features.

---

## 1. Master Workflow → API → DB → Figma Screen Matrix

### 1.1 Customer Portal (Guest & Passenger)

| Workflow | Backend API Endpoints | Core DB Entities | Proposed Figma Screen |
| :--- | :--- | :--- | :--- |
| **Auth — Sign Up & Verify** | `POST /api/v1/auth/register`, `POST /api/v1/auth/verify-email` | `AspNetUsers`, `user_profiles`, `email_verification_challenges` | **C-01** Register & Email OTP Verification |
| **Auth — Sign In / Session** | `POST /api/v1/auth/login`, `POST /api/v1/auth/refresh`, `POST /api/v1/auth/logout`, `GET /api/v1/auth/me` | `AspNetUsers`, `auth_sessions`, `user_profiles` | **C-02** Login |
| **Explore Network & Map** | `GET /api/v1/metro/map`, `GET /api/v1/metro/stations/search`, `GET /api/v1/metro/stations/{id}`, `GET /api/v1/metro/lines/{id}`, `GET /api/v1/lines`, `GET /api/v1/stations` | `lines`, `stations`, `line_stations`, `line_geometries` | **C-03** Interactive Metro Map & Network Explorer (VietMap GL JS) |
| **Plan Journey & Fare Quote** | `GET /api/v1/journeys`, `GET /api/v1/fares/quote`, `GET /api/v1/stations` | `lines`, `stations`, `line_stations`, `ticket_products`, `fare_policy_versions`, `fare_matrix_entries`, `eligibility_policies` | **C-04** Journey Planner & Fare Estimator |
| **Service Status & Live Alerts** | `GET /api/v1/service-status`, `GET /api/v1/trips/{id}/load` | `incidents`, `service_notices`, `trip_eta_updates`, `v_trip_load_status` | **C-05** Live Service Status, Notices & Manual ETA |
| **Book Ticket & Checkout** | `POST /api/v1/orders`, `GET /api/v1/orders/{id}`, `PUT /api/v1/orders/{id}`, `POST /api/v1/orders/{id}/confirm`, `POST /api/v1/orders/{id}/cancel`, `GET /api/v1/orders/{id}/suggestion`, `POST /api/v1/orders/{id}/issue-free` | `orders`, `order_versions`, `order_items`, `purchase_consents`, `trip_suggestions` | **C-06** Ticket Booking & Order Checkout (Self / Buy-for-Other / Child < 6) |
| **Buy-for-Other Consent** | `GET /api/v1/orders/consents`, `GET /api/v1/orders/{id}`, `POST /api/v1/orders/{id}/consent` | `purchase_consents`, `orders`, `order_versions` | **C-07** Pending Ticket Invitations (Consent Inbox) |
| **Payment & Result** | `POST /api/v1/payments`, `GET /api/v1/payments/{id}`, `POST /api/v1/payments/{id}/retry` | `payments`, `payment_events`, `orders` | **C-08** Payment Checkout & MoMo Result / Retry |
| **My Tickets & QR Wallet** | `GET /api/v1/tickets`, `GET /api/v1/tickets/{id}`, `GET /api/v1/tickets/{id}/qr` | `tickets`, `ticket_credentials`, `ticket_issuance_jobs`, `trip_suggestions` | **C-09** My Tickets Wallet & Ticket QR Detail |
| **Orders, Payments & Refunds** | `GET /api/v1/orders`, `GET /api/v1/payments`, `POST /api/v1/refunds`, `GET /api/v1/refunds/{id}` | `orders`, `order_versions`, `payments`, `refund_requests`, `refund_transactions` | **C-10** Order & Payment History + Refund Request |
| **Disruption Ticket Exchange** | `POST /api/v1/tickets/{id}/change-requests`, `GET /api/v1/ticket-change-requests/{id}` | `ticket_change_requests`, `tickets`, `fare_matrix_entries` | **C-11** Request Ticket Exchange (Disruption) |
| **Profile & Concession Pass** | `GET /api/v1/me`, `PUT /api/v1/me`, `GET /api/v1/me/eligibility`, `POST /api/v1/me/eligibility`, `POST /api/v1/me/eligibility/{id}/evidence`, `GET /api/v1/me/eligibility/{id}/evidence` | `user_profiles`, `profile_eligibility_requests`, `profile_eligibility_attachments`, `profile_eligibility_decisions` | **C-12** Account Profile & Special Pass (Student / Elderly) Verification |

### 1.2 Station Staff / Gate Operations (`StationStaff` & `Admin`)

| Workflow | Backend API Endpoints | Core DB Entities | Proposed Figma Screen |
| :--- | :--- | :--- | :--- |
| **Gate QR Entry / Exit Scan** | `POST /api/v1/gate/scans`, `GET /api/v1/gate/scans/{requestId}`, `GET /api/v1/stations`, `GET /api/v1/trips/{id}/load` | `gate_requests`, `afc_events`, `journeys`, `tickets`, `ticket_credentials`, `v_trip_load_status` | **S-01** Gate Scanner Terminal (Single & Guardian+Child Pair) |
| **Gate Exception Resolution** | `POST /api/v1/gate/resolutions`, `GET /api/v1/gate/scans/{requestId}` | `gate_resolutions`, `gate_changes`, `journeys`, `afc_events` | **S-02** Gate Exception Resolution Drawer/Modal |
| **Audited Ticket Lookup & QR Support** | `POST /api/v1/gate/lookup`, `POST /api/v1/gate/tickets/{ticketId}/qr-challenges`, `POST /api/v1/gate/tickets/{ticketId}/qr-support`, `GET /api/v1/gate/qr-requests/{requestId}`, `GET /api/v1/gate/qr-requests/{requestId}/image` | `tickets`, `ticket_credentials`, `gate_qr_intents`, `gate_qr_challenges`, `gate_qr_requests`, `gate_qr_verifications`, `gate_email_outbox` | **S-03** Ticket Lookup & Verified QR Support (Display / Replace) |
| **Approve Ticket Exchange** | `GET /api/v1/ticket-change-requests/{id}`, `POST /api/v1/ticket-change-requests/{id}/approve` | `ticket_change_requests`, `tickets`, `ticket_credentials` | **S-04** Ticket Change Approval (Lookup by Request ID) |

### 1.3 Back-Office Administration (`Admin` Only)

| Workflow | Backend API Endpoints | Core DB Entities | Proposed Figma Screen |
| :--- | :--- | :--- | :--- |
| **Revenue & Ticket Analytics** | `GET /api/v1/reports/revenue`, `GET /api/v1/reports/tickets`, `GET /api/v1/reports/revenue/export` | `payments`, `refund_transactions`, `refund_requests`, `tickets`, `ticket_issuance_jobs`, `report_jobs`, `export_artifacts` | **A-01** Admin Dashboard — Revenue & Ticket Reports + CSV Export |
| **Concession Review Queue** | `GET /api/v1/eligibility`, `GET /api/v1/eligibility/{id}`, `GET /api/v1/eligibility/{id}/evidence`, `POST /api/v1/eligibility/{id}/decision`, `PUT /api/v1/eligibility/{id}/hold` | `profile_eligibility_requests`, `profile_eligibility_attachments`, `profile_eligibility_decisions` | **A-02** Special Pass Verification Queue & Reviewer Workspace |
| **Accounts & Passenger Admin** | `GET /api/v1/admin/accounts`, `GET /api/v1/admin/roles`, `PUT /api/v1/admin/accounts/{userId}/roles`, `PUT /api/v1/admin/accounts/{userId}/status`, `GET /api/v1/admin/passengers/{userId}`, `PUT /api/v1/admin/passengers/{userId}` | `AspNetUsers`, `AspNetUserRoles`, `user_profiles`, `auth_sessions`, `audit_logs` | **A-03** User Accounts, Roles & Purpose-Gated Passenger Detail |
| **Network & VietMap Geometry** | `GET/POST/PUT/DELETE /api/v1/admin/lines*`, `PUT /api/v1/admin/lines/{id}/stations`, `GET/POST/PUT/DELETE /api/v1/admin/stations*`, `PUT /api/v1/admin/metro/lines/{lineId}/geometry`, `PUT /api/v1/admin/metro/lines/{lineId}/color` | `lines`, `stations`, `line_stations`, `line_geometries` | **A-04** Network Manager (Lines, Stations, Stop Sequence & Map Geometry) |
| **Products, Fares & Policies** | `GET/POST/PUT /api/v1/admin/products*`, `GET/POST/DELETE /api/v1/admin/fares*`, `GET/POST /api/v1/admin/eligibility-policies*` | `ticket_products`, `fare_policy_versions`, `fare_matrix_entries`, `eligibility_policies` | **A-05** Ticketing Catalog, Fare Matrix & Eligibility Policies (Maker-Checker) |
| **Schedules, Trips & Trainsets** | `GET/POST /api/v1/admin/schedules*`, `GET/POST/PUT /api/v1/admin/trips*`, `POST /api/v1/admin/trips/{id}/allocations`, `GET/POST/PUT /api/v1/admin/trip-load/trainsets*`, `GET/POST /api/v1/admin/trip-load/profiles*` | `service_calendars`, `schedule_versions`, `planned_trips`, `planned_stop_times`, `trainsets`, `cars`, `trip_allocations`, `capacity_profiles` | **A-06** Schedules, Planned Trips, Trainsets & Load Profiles |
| **Live Operations, Disruptions & Notices** | `GET /api/v1/admin/trip-load`, `POST /api/v1/admin/trips/{id}/eta`, `POST /api/v1/admin/trips/{id}/load`, `PUT /api/v1/admin/trips/{id}/status`, `GET /api/v1/admin/trips/{id}/operations`, `GET/POST /api/v1/admin/disruptions*`, `GET/POST/PUT /api/v1/admin/notices*` | `trip_eta_updates`, `load_observations`, `service_disruptions`, `incidents`, `service_notices` | **A-07** Operations Control Center (Manual ETA, Load kg, Disruptions & Notices) |
| **Refund Approval & Gate Escalations** | `GET /api/v1/refunds/{id}`, `POST /api/v1/refunds/{id}/approve`, `GET /api/v1/gate/escalations`, `POST /api/v1/gate/resolutions` | `refund_requests`, `refund_transactions`, `gate_resolutions` | **A-08** Escalations Queue & Refund Approval |

---

## 2. Detailed Screen Specifications

### 2.1 Customer Portal Screens

#### **C-01: Register & Email OTP Verification**
- **User Role**: Anonymous
- **Entry Point**: Header "Register" CTA or link from C-02 Login
- **API Dependencies**: `POST /api/v1/auth/register`, `POST /api/v1/auth/verify-email`
- **Required Data**:
  - Step 1 Form: `email`, `password`, `fullName`, `birthDate` (`YYYY-MM-DD`)
  - Step 1 Response: `userId`, `devVerificationCode?` (display helper banner in dev mode only)
  - Step 2 Form: `email`, `code` (6-digit OTP)
- **User Actions**: Submit registration → enter 6-digit OTP → verify email → proceed to Login.
- **Validation Rules**: `email` valid & ≤256; `password` 8–128 chars; `fullName` 1–200; `birthDate < today`; `code` exact 6 chars (5-min expiry, max 5 failed attempts).
- **Possible States**: `Step1_Form`, `Submitting`, `Step2_OtpInput`, `Error_EmailExists`, `Error_WeakPassword`, `Error_InvalidOrExpiredCode`, `Verified_Success`.
- **Navigation**: → C-02 Login. *(Note: No "Resend OTP" button — backend has no resend endpoint.)*

#### **C-02: Login**
- **User Role**: Anonymous
- **Entry Point**: Header "Sign In" or guarded route redirect
- **API Dependencies**: `POST /api/v1/auth/login`, `GET /api/v1/auth/me`
- **Required Data**: Request: `email`, `password`; Response: `accessToken`, `refreshToken`, `expiresAt`; Follow-up `/auth/me`: `userId`, `email`, `fullName`, `roles[]`, `profileStatus`.
- **User Actions**: Sign in; toggle password visibility; navigate to Register.
- **Validation Rules**: Valid email, non-empty password.
- **Possible States**: `Idle`, `Submitting`, `Error_InvalidCredentials (401)`, `Error_EmailNotVerified (403 -> link to C-01 Step 2)`, `Error_AccountLocked (403)`.
- **Navigation**: `Passenger` → C-03/C-04; `StationStaff` → S-01 (with switcher to Passenger); `Admin` → A-01 (with switcher to Passenger/Staff). *(Note: No "Forgot Password" link — unsupported.)*

#### **C-03: Interactive Metro Map & Network Explorer**
- **User Role**: Anonymous, Passenger (all roles)
- **Entry Point**: Primary home / "Metro Map" nav item
- **API Dependencies**: `GET /api/v1/metro/map`, `GET /api/v1/metro/stations/search?q=&lineId=`, `GET /api/v1/metro/stations/{stationId}`, `GET /api/v1/metro/lines/{lineId}`
- **Required Data**:
  - `MetroMapResponse`: `operatorCode`, `dataAsOf`, `stations[]` (`id`, `code`, `name`, `latitude`, `longitude`, `stationType`, `status`, `isInterchange`, `lines[]`), `lines[]` (`id`, `code`, `name`, `color`, `status`, `stops[]`, `hasGeometry`), `geometries[]` (`lineId`, `direction`, `type="LineString"`, `coordinates[][]`, `source`), `stationsWithoutCoordinates`.
- **User Actions**: Pan/zoom VietMap GL JS canvas; search station autocomplete (`q` ≤80 chars); filter by line; click station marker to open station detail drawer; click "Set as Origin" / "Set as Destination" to launch C-04.
- **Validation Rules**: `q` ≤80 chars; render polyline ONLY when `hasGeometry == true` (never connect stations with straight lines if `hasGeometry == false`); show warning badge if `stationsWithoutCoordinates > 0`.
- **Possible States**: `Loading`, `Ready`, `SearchEmpty`, `StationDrawerOpen`, `LineDrawerOpen`, `Degraded_NoGeometry`.
- **Navigation**: → C-04 Journey Planner (pre-filled origin/destination), → C-05 Service Status.

#### **C-04: Journey Planner & Fare Estimator**
- **User Role**: Anonymous, Passenger
- **Entry Point**: Top nav "Plan & Fares" or from C-03 station drawer
- **API Dependencies**: `GET /api/v1/stations`, `GET /api/v1/journeys`, `GET /api/v1/fares/quote`
- **Required Data**:
  - Route Options (`JourneySearchResponse`): `origin`, `destination`, `options[]` (`optionIndex`, `segmentCount`, `transferCount`, `estimatedDurationMinutes`, `totalDistanceMeters`, `legs[]` with `lineCode`, `lineName`, `fromStationName`, `toStationName`, `stations[]`, `transfers[]` with `minTransferSeconds`).
  - Fare Quote (`FareQuoteResponse`): `isReferenceQuote`, `product` (`code`, `name`, `productType`, `durationValue`, `durationUnit`, `expiryRule`), `baseAmountMinor`, `discountAmountMinor`, `totalAmountMinor`, `currency` (`VND`), `requestedEligibilityGroup`, `appliedEligibilityGroup`, `pricingSource`, `isFreeTicket`, `fallbackToOrdinary`, `verificationRequired`, `eligibilityNote`.
- **User Actions**: Select ticket type (`SINGLE_TRIP`, `DAY`, `WEEK`, `MONTH`); for `SINGLE_TRIP` pick origin, destination, `travelDate` (`>= today UTC+7`); select `eligibilityGroup` (`ORDINARY`, `STUDENT`, `ELDERLY`, `CHILD_UNDER_6`); guest optional `birthDate`; compare optimal routes; click "Book This Ticket".
- **Validation Rules**: `originStationId != destinationStationId`; `travelDate >= today (UTC+7)`; `CHILD_UNDER_6` restricted to `SINGLE_TRIP`.
- **Possible States**: `Idle`, `Loading`, `RoutesAndQuoteReady`, `FallbackToOrdinaryNotice` (`fallbackToOrdinary == true` with `eligibilityNote`), `Error_PathUnavailable (422)`, `Error_FareNotSellable (422)`.
- **Navigation**: → C-06 Booking & Checkout (authenticated) or C-02 Login.

#### **C-05: Live Service Status, Notices & Manual ETA**
- **User Role**: Anonymous, Passenger
- **Entry Point**: Top nav "Service Status" or alert banner
- **API Dependencies**: `GET /api/v1/service-status?lineId=&stationId=`, `GET /api/v1/lines`, `GET /api/v1/stations`
- **Required Data**: `ServiceStatusResponse`: `overallStatus` (`NORMAL`/`DEGRADED`/`DISRUPTED`), `dataAsOf`, `etaAvailable`, `lines[]` (`operationalState`, `activeIncidentCount`), `stations[]` (`operationalState`, `activeIncidentCount`), `activeIncidents[]` (`code`, `incidentType`, `severity`, `status`, `occurredAt`, `summary`, `impactSummary`, `positionText`), `notices[]` (`title`, `content`, `emergencyTemplate`, `validFrom`, `validTo`, `publishedAt`), `etaUpdates[]` (`tripCode`, `lineCode`, `stationName`, `etaStatus` `UPDATED`/`NO_ETA_UPDATE`, `expectedArrivalAt`, `expectedDepartureAt`, `recordedAt`, `note`).
- **User Actions**: Filter by Line or Station; inspect active incidents, emergency notices, and manual ETA table; refresh.
- **Validation Rules**: Never render expired ETA as live prediction (respect `etaStatus == "NO_ETA_UPDATE"`).
- **Possible States**: `Overall_NORMAL`, `Overall_DEGRADED`, `Overall_DISRUPTED`, `NoActiveIncidents`, `EtaUnavailable`.
- **Navigation**: → C-03 Map, → C-04 Journey Planner.

#### **C-06: Ticket Booking & Order Checkout**
- **User Role**: Passenger (all authenticated roles)
- **Entry Point**: "Book This Ticket" from C-04 or "Buy Ticket" CTA
- **API Dependencies**: `POST /api/v1/orders`, `GET /api/v1/orders/{id}`, `PUT /api/v1/orders/{id}`, `POST /api/v1/orders/{id}/confirm`, `POST /api/v1/orders/{id}/cancel`, `GET /api/v1/orders/{id}/suggestion`, `POST /api/v1/orders/{id}/issue-free`
- **Required Data**: `BookingResponse` (`id`, `orderCode`, `orderVersion`, `status`, `ticketProductId`, `serviceDate?`, `originStationId?`, `destinationStationId?`, `purchaseForOther`, `isBuyer`, `subtotalMinor`, `discountMinor`, `totalMinor`, `currency`, `paymentStartDeadline`, `consentId?`, `consentStatus?`, `consentExpiresAt?`, `requestedEligibilityGroup`, `appliedEligibilityGroup`, `fallbackToOrdinary`, `isFreeChild`, `buyerName`, `beneficiaryName`) + `TripSuggestionResponse` (`status`, `departureAt`, `notice: "Gợi ý chuyến — không giữ chỗ"`, `holdsCapacity: false`).
- **User Actions**: Configure selection (self vs `beneficiaryEmail`, `eligibilityGroup`, route + `serviceDate` within `today..today+7d` for `SINGLE_TRIP`); revise draft (`PUT`); wait for beneficiary consent if `purchaseForOther && !isFreeChild`; confirm price (`POST /confirm` with `expectedTotalMinor`); cancel unpaid order (`POST /cancel`); proceed to payment or free-child issuance.
- **Validation Rules**: `SINGLE_TRIP` date in `[today, orderDate+7d]` (UTC+7); period passes must have null route/date; `Idempotency-Key` auto-generated per action; `CHILD_UNDER_6` requires active guardian link & eligible guardian ticket.
- **Possible States**: `Draft`, `AwaitingBeneficiaryConsent` (`Requested`/`Declined`/`Withdrawn`/`Expired`), `PriceChanged_409` (reload & re-confirm), `Confirmed_PendingPayment`, `FreeChild_Issued`, `FreeChild_GuardianTicketRequired_409`, `Cancelled`, `Expired`.
- **Navigation**: Paid confirmed → C-08 Payment; Free child issued → C-09 My Tickets; Cancelled → C-10 Order History.

#### **C-07: Pending Ticket Invitations (Consent Inbox)**
- **User Role**: Passenger
- **Entry Point**: Account menu "Ticket Invitations"
- **API Dependencies**: `GET /api/v1/orders/consents?page=`, `GET /api/v1/orders/{id}`, `POST /api/v1/orders/{id}/consent`
- **Required Data**: List of `orderId`s → hydrated `BookingResponse` per order (`buyerName`, `product`, `serviceDate`, `totalMinor`, `consentId`, `consentStatus`, `consentExpiresAt`, `orderVersion`).
- **User Actions**: Accept (`ACCEPT`), Decline (`DECLINE`), or Withdraw (`WITHDRAW`) an invitation.
- **Validation Rules**: Only beneficiary can `ACCEPT`/`DECLINE`; buyer or beneficiary can `WITHDRAW`; consent must match current `orderVersion` and not be expired.
- **Possible States**: `Loading`, `Empty`, `PendingList`, `ActionSuccess`, `Error_ConsentNotCurrent (409)`.
- **Navigation**: → C-09 My Tickets (after buyer pays).

#### **C-08: Payment Checkout & MoMo Result / Retry**
- **User Role**: Passenger
- **Entry Point**: Redirect from C-06 Confirm, or MoMo return URL (`/payment/result`), or Retry from C-10
- **API Dependencies**: `POST /api/v1/payments`, `GET /api/v1/payments/{id}`, `POST /api/v1/payments/{id}/retry`
- **Required Data**: `PaymentResponse` (`id`, `orderId`, `paymentCode`, `provider="MOMO_TEST"`, `status`, `amountMinor`, `currency`, `providerPaymentReference`, `initiatedAt`, `checkoutUrl`, `attemptNumber`, `waitExpiresAt`).
- **User Actions**: Launch MoMo `checkoutUrl`; poll `GET /payments/{id}` upon return; click "Retry Payment" (`POST /retry`) if failed/expired and `attemptNumber < 3`.
- **Validation Rules**: Max 3 payment attempts per order; 5-minute wait window (`waitExpiresAt`); retry blocked until prior attempt is reconciled as final no-charge (`409 BOOKING_RETRY_REQUIRES_RECONCILIATION`).
- **Possible States**: `Initiating`, `RedirectToMoMo`, `Pending_AwaitingWebhook` (countdown to `waitExpiresAt`), `Succeeded`, `Failed_CanRetry`, `Expired_CanRetry`, `MaxAttemptsReached (409)`, `OutcomeUnknown_ReconciliationRequired (503)`.
- **Navigation**: `Succeeded` → C-09 My Tickets; `Failed/Cancelled` → C-10 Payment History.

#### **C-09: My Tickets Wallet & Ticket QR Detail**
- **User Role**: Passenger (includes guardian viewing child tickets)
- **Entry Point**: Primary nav "My Tickets"
- **API Dependencies**: `GET /api/v1/tickets`, `GET /api/v1/tickets/{id}`, `GET /api/v1/tickets/{id}/qr`
- **Required Data**:
  - List (`TicketView`): `id`, `code`, `productType`, `status` (`ISSUED`/`ACTIVE`/`IN_USE`/`USED`/`EXPIRED`/`REFUND_PENDING`/`REFUNDED`/`REVOKED`), `issuanceStatus` (`PENDING`/`READY`/`NEEDS_SUPPORT`/`CANCELLED`), `effectiveFrom`, `endExclusive`, `serviceDate`, `originStationId`, `destinationStationId`, `qrAvailable`, `eligibilityGroup`.
  - Detail (`TicketDetail`): `ticket` + `tripSuggestions[]` (`plannedTripId`, `departureAt`, `status`, `isReservation=false`).
  - QR Image: binary `image/png` (`Cache-Control: no-store`).
- **User Actions**: Browse/paginate tickets; open ticket detail; display QR (only when `qrAvailable == true`); initiate Ticket Exchange (C-11) or Refund (C-10) for eligible unused tickets.
- **Validation Rules**: Never cache QR PNG; do not request `/qr` when `qrAvailable == false` (returns `409 QR_NOT_AVAILABLE`); show non-reservation notice on trip suggestions.
- **Possible States**: `Loading`, `Empty`, `IssuancePending` (polling), `IssuanceNeedsSupport`, `QrReady`, `Active_InUse`, `Used`, `Expired`, `Revoked_Refunded`.
- **Navigation**: → C-11 Request Ticket Exchange, → C-10 Refund Request.

#### **C-10: Order & Payment History + Refund Request**
- **User Role**: Passenger
- **Entry Point**: Primary nav "History" (Tabs: Orders | Payments)
- **API Dependencies**: `GET /api/v1/orders`, `GET /api/v1/payments`, `POST /api/v1/refunds`, `GET /api/v1/refunds/{id}`
- **Required Data**:
  - `OrderHistoryItem`: `id`, `code`, `version`, `status`, `totalMinor`, `currency`, `createdAt`, `paidAt`, `freeConfirmedAt`, `issuedAt`, `beneficiaryName`, `productType`, `versions[]`.
  - `PaymentHistoryItem`: `id`, `orderId`, `orderVersion`, `code`, `amountMinor`, `currency`, `status`, `reconciliationStatus`, `initiatedAt`, `succeededAt`, `refunds[]` (`id`, `amountMinor`, `status`).
  - `CreateRefundRequest`: `paymentId`, `ticketId`, `reasonType` (`SERVICE_DISRUPTION`/`SYSTEM_ERROR`/`OVERPAYMENT`/`OTHER`), `requestedAmountMinor`, `reason?`, `incidentId?`.
- **User Actions**: Filter by date range (`fromDate`, `toDate`, default 30 days); inspect order versions; cancel unpaid order; retry failed payment; open Refund Request modal; check submitted refund status by ID.
- **Validation Rules**: `fromDate <= toDate`; refund `requestedAmountMinor > 0` & `<= remainingRefundable`; payment must be `SUCCEEDED` or `PARTIALLY_REFUNDED`; only 1 active refund request per ticket.
- **Possible States**: `Loading`, `Empty`, `ListLoaded`, `RefundModalOpen`, `RefundSubmitted`, `Error_ActiveRefundExists (409)`.
- **Navigation**: → C-06 (resume unpaid draft), → C-08 (retry payment), → C-09 (view tickets).

#### **C-11: Request Ticket Exchange (Disruption)**
- **User Role**: Passenger
- **Entry Point**: "Change Ticket" button on unused ticket in C-09
- **API Dependencies**: `POST /api/v1/tickets/{id}/change-requests`, `GET /api/v1/ticket-change-requests/{id}`, `GET /api/v1/stations`
- **Required Data**: `CreateTicketChangeRequest` (`requestedServiceDate`, `newOriginStationId?`, `newDestinationStationId?`, `reasonType`: `SERVICE_DISRUPTION`/`SYSTEM_ERROR`/`OTHER`, `incidentId?`, `decisionReason?`) → `TicketChangeResponse` (`id`, `requestCode`, `status`, `originalServiceDate`, `requestedServiceDate`, `changeSequence`, `appliedAt?`).
- **User Actions**: Select new date (`>= today UTC+7`) and optionally same-fare origin/destination; submit; view request status (`REQUESTED`/`APPROVED`/`APPLIED`/`REJECTED`).
- **Validation Rules**: Max **1** change per ticket; ticket must be `ISSUED`/`ACTIVE` and unused (`firstUsedAt == null`, no open journey); route change requires identical fare (`409 ROUTE_FARE_MISMATCH`); no overlapping active ticket (`409 OVERLAPPING_VALIDITY_CONFLICT`).
- **Possible States**: `Form`, `Submitting`, `Submitted_PendingApproval`, `Error_LimitReached (409)`, `Error_RouteFareMismatch (409)`, `Error_OverlappingValidity (409)`.
- **Navigation**: ← C-09 My Tickets.

#### **C-12: Account Profile & Special Pass (Student / Elderly) Verification**
- **User Role**: Passenger (all authenticated roles)
- **Entry Point**: User avatar menu "Profile & Discounts"
- **API Dependencies**: `GET /api/v1/me`, `PUT /api/v1/me`, `GET /api/v1/me/eligibility`, `POST /api/v1/me/eligibility`, `POST /api/v1/me/eligibility/{id}/evidence`, `GET /api/v1/me/eligibility/{id}/evidence`
- **Required Data**:
  - `ProfileResponse`: `fullName`, `birthDate`, `locale`, `emailNotifications`, `citizenIdLast4?` (read-only), `bankCode?` (read-only), `bankAccountLast4?` (read-only), `bankHolderName?` (read-only), `status`, `email` (read-only), `phoneNumber?`, `identityFieldsLocked`.
  - `EvidenceResponse[]`: `id`, `category` (`STUDENT`/`ELDERLY`), `status` (`PENDING`/`NEEDS_INFO`/`VERIFIED`/`REJECTED`/`EXPIRED`), `validFrom`, `validTo`, `decisionReason`, `attachments[]`, `decisions[]`.
- **User Actions**: Edit profile (`fullName`, `birthDate` disabled when `identityFieldsLocked == true`, `locale`, `phoneNumber`, `emailNotifications`); submit new `STUDENT` or `ELDERLY` request; upload 1–3 evidence files (or replace an existing attachment when `PENDING`/`NEEDS_INFO`); download own uploaded evidence; view decision history timeline.
- **Validation Rules**: `phoneNumber` `^\+?[0-9]{9,15}$`; files JPG/PNG/PDF ≤5 MiB each, max 3 active files; `validTo >= today` & `>= validFrom`; max 1 open (`PENDING`/`NEEDS_INFO`) request per category.
- **Possible States**: `ProfileEditable`, `IdentityLockedBanner`, `Eligibility_None`, `Eligibility_PENDING`, `Eligibility_NEEDS_INFO` (prompts re-upload), `Eligibility_VERIFIED`, `Eligibility_REJECTED`, `Eligibility_EXPIRED`, `Error_FileTooLarge (413)`, `Error_ContentMismatch (400)`.
- **Navigation**: → C-06 Booking (to use verified discount).

---

### 2.2 Station Staff / Gate Screens (`StationStaff` & `Admin`)

#### **S-01: Gate Scanner Terminal**
- **User Role**: `StationStaff`, `Admin`
- **Entry Point**: Staff workspace default screen
- **API Dependencies**: `POST /api/v1/gate/scans`, `GET /api/v1/gate/scans/{requestId}`, `GET /api/v1/stations`, `GET /api/v1/trips/{id}/load`
- **Required Data**:
  - Setup context: `operatorCode`, `stationId`, `deviceCode` (≤80), `action` (`ENTRY`/`EXIT`), `plannedTripId` + `direction` (`0`/`1`) for `ENTRY`.
  - Scan payload: `requestId` (UUID, also sent as `Idempotency-Key`), `qrTokens[]` (1 token, or 2 tokens for guardian+child pair with `pairPresentConfirmed: true`).
  - Result (`GateResult`): `requestId`, `decision` (`Allow`/`Deny`/`Pending`), `reasonCode`, `processedAt`, `passages[]`.
- **User Actions**: Configure station/gate/trip; scan 1 QR or toggle "Guardian + Child Pair" mode (2 QRs + physical presence confirmation); view big color-coded `ALLOW` / `DENY` / `PENDING` decision; click "Recover Result" on `Pending (202)` before scanning next passenger; open S-02 Resolution on denied/exception scans.
- **Validation Rules**: Online-only; `Idempotency-Key == requestId`; `ENTRY` requires `plannedTripId` + `direction`; displays live `TripLoadResponse` (`observedLoadKg / maxLoadKg`, `loadStatus`).
- **Possible States**: `SetupRequired`, `ReadyToScan`, `Scanning`, `Decision_Allow` (green), `Decision_Deny` (red + exact `reasonCode` e.g. `LOAD_FULL`, `QR_REVOKED`, `GUARDIAN_PAIR_REQUIRED`, `MISSING_ENTRY_OR_NEEDS_SUPPORT`), `Decision_Pending_202` (amber — blocks new scan until recovered).
- **Navigation**: → S-02 Gate Exception Resolution, → S-03 Ticket Lookup & QR Support, → S-04 Ticket Change Approval.

#### **S-02: Gate Exception Resolution Modal/Drawer**
- **User Role**: `StationStaff`, `Admin`
- **Entry Point**: "Resolve Exception" from a `Deny` result in S-01 (carries `sourceRequestId`)
- **API Dependencies**: `POST /api/v1/gate/resolutions`
- **Required Data**: `GateResolutionRequest`: `requestId`, `sourceRequestId`, `action` (`CLOSE_JOURNEY` | `SUPPLY_ENTRY_AND_EXIT` | `UNDO_SCAN` | `ESCALATE` | `CLOSE_SUPPORT`), `stationId`, `reason` (≤1000), `evidenceReference` (≤1000), `identityVerified` (bool), `pairPresentConfirmed`, `passengerHasNotTravelled`, plus for `SUPPLY_ENTRY_AND_EXIT`: `provenEnteredAt`, `entryStationId`, `entryPlannedTripId`, `entryDirection`.
- **User Actions**: Choose resolution action; check mandatory verification boxes; enter internal `evidenceReference` & `reason`; submit.
- **Validation Rules**: `identityVerified` required for non-escalation actions; `passengerHasNotTravelled` required for `UNDO_SCAN`; full entry evidence required for `SUPPLY_ENTRY_AND_EXIT`.
- **Possible States**: `Form`, `Submitting`, `Resolved_Allow`, `Escalated`, `Pending_202`, `ValidationError (400)`.
- **Navigation**: ← S-01 Gate Scanner.

#### **S-03: Audited Ticket Lookup & Verified QR Support**
- **User Role**: `StationStaff`, `Admin`
- **Entry Point**: Staff nav "Ticket & QR Support"
- **API Dependencies**: `POST /api/v1/gate/lookup`, `POST /api/v1/gate/tickets/{ticketId}/qr-challenges`, `POST /api/v1/gate/tickets/{ticketId}/qr-support`, `GET /api/v1/gate/qr-requests/{requestId}`, `GET /api/v1/gate/qr-requests/{requestId}/image`
- **Required Data**:
  - Lookup: `ticketCode` XOR `phone` (9–10 digits), `reason` → `GateTicketLookup` (`ticketId`, `ticketCode`, `status`, `productType`, `effectiveFrom`, `expiresAt`, `openJourneyId`, `pairedJourneyId`, `passengerName`).
  - QR Support: `operationId`, `action` (`DISPLAY`/`REPLACE`), `fullName`, `birthDate`, `reason`, `verificationMethod` (`EMAIL` with `challengeId` + 6-digit `emailCode` OR `DOCUMENT` with `noEmailAccess=true`, `documentMatchesProfile=true`, `evidenceReference`).
- **User Actions**: Search ticket (audited, never shows QR yet) → start QR Support (`DISPLAY` or `REPLACE`) → either queue Email OTP (`POST /qr-challenges`, OTP sent to passenger's email, never shown to staff) and enter passenger-provided 6-digit code, OR select Document proof → submit `POST /qr-support` → view verified QR image (`GET /qr-requests/{id}/image`, `no-store`).
- **Validation Rules**: Exact XOR on `ticketCode` vs `phone`; staff session must match; OTP expires in 5 min, max 5 tries, rate-limited (`429 EMAIL_CODE_RATE_LIMIT`); `REPLACE` atomically revokes old QR.
- **Possible States**: `LookupForm`, `TicketSummary`, `QrSupport_IdentityStep`, `QrSupport_EmailOtpQueued (202)`, `QrSupport_DocumentProof`, `QrSupport_Ready_ImageVisible`, `Error_IdentityMismatch`, `Error_RateLimited (429)`.
- **Navigation**: ← S-01 Gate Scanner.

#### **S-04: Ticket Change Approval (Staff / Admin)**
- **User Role**: `StationStaff`, `Admin`
- **Entry Point**: Staff nav "Approve Ticket Change"
- **API Dependencies**: `GET /api/v1/ticket-change-requests/{id}`, `POST /api/v1/ticket-change-requests/{id}/approve`
- **Required Data**: `TicketChangeResponse` (`requestCode`, `ticketId`, `reasonType`, `originalServiceDate`, `requestedServiceDate`, `originalOriginStationId`, `newOriginStationId`, `status`, `changeSequence`); `ApproveTicketChangeRequest` (`decisionReason`).
- **User Actions**: Enter Change Request ID → inspect details → enter `decisionReason` → Approve & Apply (revokes old QR, issues new QR if date == today).
- **Validation Rules**: Request must be `REQUESTED`; `decisionReason` required; max 1 change/ticket. *(Note: No list queue endpoint in backend; lookup is by ID.)*
- **Possible States**: `LookupById`, `DetailLoaded`, `Approved_Applied`, `Error_NotApprovable (409)`.

---

### 2.3 Back-Office Admin Screens (`Admin` Only)

#### **A-01: Admin Dashboard — Revenue & Ticket Reports**
- **User Role**: `Admin`
- **Entry Point**: Admin default landing screen
- **API Dependencies**: `GET /api/v1/reports/revenue`, `GET /api/v1/reports/tickets`, `GET /api/v1/reports/revenue/export`, `GET /api/v1/admin/lines`, `GET /api/v1/admin/products`
- **Required Data**:
  - `RevenueReportResponse`: `totals` (`actualCollectedMinor`, `validPaidOrderValueMinor`, `incorrectOrExcessCollectedMinor`, `successfulRefundMinor`, `pendingRefundMinor`, `netCashflowMinor`, `paymentCount`), `rows[]` (daily `DailyRevenueRow`), `timezone="Asia/Ho_Chi_Minh"`, `dataAsOf`.
  - `TicketReportResponse`: `totals` (`readyTicketCount`, `pendingIssuanceTicketCount`, `freeOrderCount`, `paidOrderCount`), `rows[]` (`ticketCode`, `issuedAt`, `ticketProductId`, `lineId`, `ticketStatus`, `issuanceStatus`, `isFreeOrder`).
- **User Actions**: Select date range (max 31 days UTC+7), filter by Line, Product, PaymentStatus, TicketStatus, IssuanceStatus; view Recharts daily cashflow chart & tables; open "Export CSV" modal (requires audit `purpose`) and download CSV.
- **Validation Rules**: `from..to` ≤ 31 inclusive days; `purpose` required for CSV export; max 10,000 grouped rows (`422 REPORT_EXPORT_LIMIT_EXCEEDED`).
- **Possible States**: `Loading`, `Loaded`, `EmptyRange`, `ExportPurposeModal`, `Error_RangeExceeded (400)`, `Error_ExportLimit (422)`.

#### **A-02: Special Pass Verification Queue & Reviewer Workspace**
- **User Role**: `Admin`
- **Entry Point**: Admin nav "Concession Verification"
- **API Dependencies**: `GET /api/v1/eligibility?status=&page=&pageSize=`, `GET /api/v1/eligibility/{id}`, `GET /api/v1/eligibility/{id}/evidence`, `POST /api/v1/eligibility/{id}/decision`, `PUT /api/v1/eligibility/{id}/hold`
- **Required Data**: Queue `items[]` (`EvidenceResponse` with `category`, `status`, `validFrom`, `validTo`, `attachments[]`, `decisions[]`).
- **User Actions**: Filter queue (`PENDING`, `NEEDS_INFO`, `VERIFIED`, `REJECTED`, `REVOKED`, `EXPIRED`); preview/download evidence PDF/image; decide `VERIFIED` (set `validFrom`/`validTo` ≤12 months & ≤ doc expiry; for `ELDERLY` confirm `documentBirthDate`), `NEEDS_INFO`, `REJECTED`, or `REVOKED` with `reason` (≤1000); toggle legal `evidenceHold` with `reason`.
- **Validation Rules**: Cannot self-review (`409 SELF_REVIEW_NOT_ALLOWED`); evidence required before `VERIFIED`; `documentBirthDate` must match profile for `ELDERLY` (`400 BIRTH_DATE_MISMATCH`).
- **Possible States**: `QueueLoaded`, `EmptyQueue`, `ReviewDrawerOpen`, `EvidencePreview`, `DecisionSuccess`, `Error_SelfReview (409)`, `Error_BirthDateMismatch (400)`.

#### **A-03: User Accounts, Roles & Purpose-Gated Passenger Detail**
- **User Role**: `Admin`
- **Entry Point**: Admin nav "Accounts & Roles"
- **API Dependencies**: `GET /api/v1/admin/accounts`, `GET /api/v1/admin/roles`, `PUT /api/v1/admin/accounts/{userId}/roles`, `PUT /api/v1/admin/accounts/{userId}/status`, `GET /api/v1/admin/passengers/{userId}?purpose=`, `PUT /api/v1/admin/passengers/{userId}`
- **Required Data**: `AccountPage` (`items[]`: `userId`, `email`, `fullName`, `status`, `roles[]`), `AdministrationRole[]`, `PassengerDetails` (masked `phoneNumber`, `citizenId`, `bankAccount`, `bankCode`, `eligibility[]`).
- **User Actions**: Search/filter accounts by keyword, role, status; edit roles (with `reason`, enforces `Admin` XOR `StationStaff`, always keeps `Passenger`); Lock/Unlock account (`ACTIVE`/`LOCKED`, with `reason`); open Passenger Detail after selecting mandatory audit `purpose` (`SUPPORT_CASE` | `ELIGIBILITY_REVIEW` | `ACCOUNT_MAINTENANCE`); edit passenger `fullName`/`birthDate` (shows warning that `VERIFIED` eligibility will reset to `NEEDS_INFO`).
- **Validation Rules**: Cannot demote or lock the last active Admin (`409 LAST_ACTIVE_ADMIN`); `reason` ≤1000 required for all mutations.
- **Possible States**: `ListLoaded`, `PurposeGateModal`, `PassengerDetailOpen`, `RoleEditModal`, `StatusToggleModal`, `Error_LastActiveAdmin (409)`.

#### **A-04: Network Manager (Lines, Stations, Stops & Map Geometry)**
- **User Role**: `Admin`
- **Entry Point**: Admin nav "Network & Map"
- **API Dependencies**: `GET/POST/PUT/DELETE /api/v1/admin/lines*`, `PUT /api/v1/admin/lines/{id}/stations`, `GET/POST/PUT/DELETE /api/v1/admin/stations*`, `PUT /api/v1/admin/metro/lines/{lineId}/geometry`, `PUT /api/v1/admin/metro/lines/{lineId}/color`
- **Required Data**: `AdminLineResponse` (with `stops[]`: `sequenceNo`, `distanceFromOriginM`, `travelTimeSeconds`), `AdminStationResponse` (`code`, `name`, `stationType`, `latitude`, `longitude`, `minTransferSeconds`, `status`), `MetroMapGeometry`, `#RRGGBB` color.
- **User Actions**: CRUD lines & stations (delete only `PLANNED` unreferenced); configure ordered stops per direction (`0`/`1`) with distances & travel times; upload/paste verified GeoJSON `LineString` (`VERIFIED_IMPORT` / `MANUAL_VALIDATED`); set line hex color (`#RRGGBB`).
- **Validation Rules**: Contiguous `sequenceNo` from 1; non-decreasing `distanceFromOriginM`; `latitude` `[-90, 90]`, `longitude` `[-180, 180]`; `LineString` 2–5,000 `[lng, lat]` pairs; hex `#RRGGBB`.
- **Possible States**: `LinesTab`, `StationsTab`, `StopSequenceEditor`, `MapGeometryEditor`, `Error_DeleteReferenced (409)`.

#### **A-05: Ticketing Catalog, Fare Matrix & Eligibility Policies**
- **User Role**: `Admin`
- **Entry Point**: Admin nav "Products & Fares"
- **API Dependencies**: `GET/POST/PUT /api/v1/admin/products*`, `GET/POST/DELETE /api/v1/admin/fares*`, `GET/POST /api/v1/admin/eligibility-policies*`
- **Required Data**: `AdminTicketProductResponse[]`, `AdminFarePolicyVersionResponse` (with `entries[]`), `AdminEligibilityPolicyResponse[]`.
- **User Actions**: Create/update ticket products (`SINGLE_TRIP`, `DAY`, `WEEK`, `MONTH`; no hard delete); create `DRAFT` fare policy version → add/delete matrix entries → Approve (maker-checker: different admin) → Publish (checks non-overlapping effective window); create/approve/publish eligibility policies (`STUDENT`, `ELDERLY`, `CHILD_UNDER_6`).
- **Validation Rules**: No 3-day passes; `capacityControlled = false`; fare bounds `1,000..50,000,000` VND; maker-checker (`409 MAKER_CHECKER_VIOLATION`); ≥1 matrix entry before approve; no overlapping published windows (`409`).
- **Possible States**: `ProductsTab`, `FareVersionsTab`, `FareMatrixEditor_Draft`, `FareMatrixReadOnly_Published`, `EligibilityPoliciesTab`, `Error_MakerChecker (409)`, `Error_Overlap (409)`.

#### **A-06: Schedules, Planned Trips, Trainsets & Load Profiles**
- **User Role**: `Admin`
- **Entry Point**: Admin nav "Schedules & Fleet"
- **API Dependencies**: `GET/POST /api/v1/admin/schedules/calendars`, `GET/POST /api/v1/admin/schedules*`, `GET/POST/PUT /api/v1/admin/trips*`, `POST /api/v1/admin/trips/{id}/allocations`, `GET/POST/PUT /api/v1/admin/trip-load/trainsets*`, `GET/POST /api/v1/admin/trip-load/profiles*`
- **Required Data**: `AdminServiceCalendarResponse`, `AdminScheduleVersionResponse`, `AdminTripResponse` (with `stopTimes[]`, `activeAllocation`), `AdminTrainsetResponse` (with `cars[]` & `totalCarMaxLoadKg`), `AdminLoadProfileResponse`.
- **User Actions**: Manage service calendars (`WEEKDAY`/`WEEKEND`/`HOLIDAY`/`EVENT`/`DISRUPTION`, `daysOfWeek` 1..7); create/approve/publish schedule versions (maker-checker); create/update planned trips & allocate trainsets (blocks time overlap `409`); manage trainsets/cars & versioned `maxLoadKg` load profiles (maker-checker).
- **Validation Rules**: `maxLoadKg > 0` with ≤1 decimal place; stop times monotonic within `[plannedStartAt, plannedEndAt]`; terminal trip statuses (`COMPLETED`/`CANCELLED`) immutable.
- **Possible States**: `CalendarsTab`, `SchedulesTab`, `TripsTab`, `TrainsetsTab`, `LoadProfilesTab`, `Error_AllocationConflict (409)`.

#### **A-07: Operations Control Center (Manual ETA, Load kg, Disruptions & Notices)**
- **User Role**: `Admin`
- **Entry Point**: Admin nav "Operations & Notices"
- **API Dependencies**: `GET /api/v1/admin/trip-load`, `POST /api/v1/admin/trips/{id}/eta`, `POST /api/v1/admin/trips/{id}/load`, `PUT /api/v1/admin/trips/{id}/status`, `GET /api/v1/admin/trips/{id}/operations`, `GET/POST /api/v1/admin/disruptions*`, `GET/POST/PUT /api/v1/admin/notices*`
- **Required Data**: `AdminTripLoadStatusResponse[]`, `TripOperationsHistory` (`etaUpdates[]`, `loadObservations[]`), `DisruptionResponse[]`, `AdminServiceNoticeResponse[]`.
- **User Actions**: Record manual `observedLoadKg` (1 decimal) & manual station ETA; update trip operational/boarding status; view trip ETA/load audit history; create disruption draft (targets 1 line, station, or trip) → publish → resolve; create/edit/approve/publish/cancel service notices (`emergencyTemplate` bypasses maker-checker).
- **Validation Rules**: `reason` ≤1000 required; `observedLoadKg >= 0` (1 decimal); `observedAt <= now` on trip's `serviceDate`; cannot publish expired notice (`422 NOTICE_EXPIRED`).
- **Possible States**: `TripLoadMonitor`, `ManualEtaLoadDrawer`, `DisruptionsTab`, `NoticesTab`, `Error_NoticeExpired (422)`.

#### **A-08: Gate Escalations Queue & Refund Approval**
- **User Role**: `Admin`
- **Entry Point**: Admin nav "Escalations & Refunds"
- **API Dependencies**: `GET /api/v1/gate/escalations`, `POST /api/v1/gate/resolutions`, `GET /api/v1/refunds/{id}`, `POST /api/v1/refunds/{id}/approve`
- **Required Data**: `GateEscalationPage` (`items[]`: `requestId`, `sourceRequestId`, `actorUserId`, `createdAt`, `reason`, `evidenceReference`, `status`); `RefundResponse` (`requestCode`, `ticketId`, `paymentId`, `reasonType`, `requestedAmountMinor`, `approvedAmountMinor`, `status`, `transactionStatus`).
- **User Actions**: Review open gate escalations and close support cases (`CLOSE_SUPPORT` — never grants gate passage); look up a refund request by ID, verify amount, enter `decisionReason`, and approve (`POST /refunds/{id}/approve`).
- **Validation Rules**: `approvedAmountMinor > 0`, `<= requestedAmountMinor`, `<= remainingRefundable`; `decisionReason` required.
- **Possible States**: `EscalationsQueue`, `RefundLookupById`, `RefundApproved_Completed`, `Error_RefundNotApprovable (409)`.

---

## 3. Screens & Features That MUST NOT Be Designed (Unsupported by Backend)

To keep the Figma design 100% faithful to the actual backend at commit `e629d26`, **DO NOT design** any of the following:

1. **Forgot Password / Reset Password / Change Password / Resend Verification Email** — Zero endpoints in `AuthEndpoints.cs` or `ProfileEndpoints.cs`.
2. **Notification Center / Bell Dropdown / Read-Unread Inbox** — `metro.notifications` is a DB-only write outbox with zero read/list/mark-read API endpoints.
3. **Seat Selection / Coach Seat Map / Guaranteed Boarding Slot** — Explicitly forbidden by SRS v1.2 (`FareRules.cs`: `capacityControlled` rejected; `BookingContracts.cs`: `"Gợi ý chuyến — không giữ chỗ"`).
4. **3-Day Passes or Multi-Month Passes** — Explicitly rejected by `FareRules.ValidateProductSpec`.
5. **Offline Gate Scanner Mode** — `GateEndpoints.cs` explicitly specifies online-only validation; transient failures return `Pending (202)` and require recovery via `GET /gate/scans/{requestId}`.
6. **Guardian-Child Link Self-Service / Upload Birth Certificate for Child** — `metro.guardian_links` has no API endpoints for creation, upload, or approval.
7. **Passenger Tap-In / Tap-Out Journey History Page** — `metro.journeys` and `metro.afc_events` have no passenger-facing read endpoints.
8. **Self-Service Citizen ID or Bank Account Editing in Profile** — `PUT /api/v1/me` does not accept `citizenId` or bank fields (they are read-only masked fields in `GET /api/v1/me`).
9. **Lost & Found Portal** — Tables exist in DB, zero API endpoints.
10. **Accessibility Assistance Booking** — Tables exist in DB, zero API endpoints.
11. **Customer Support Chat / Support Tickets** — Tables exist in DB, zero API endpoints.
12. **Admin Audit Log Viewer / Employee Shift & Maintenance Management** — Tables exist in DB, zero API endpoints.
13. **Admin Reject Button for Refunds or Ticket Change Requests** — Only `/approve` endpoints exist (`RefundEndpoints.cs`, `TicketChangeEndpoints.cs`); no `/reject` endpoints exist.
14. **Public Passenger Timetable Browser** — `GET /api/v1/admin/trips` is `Admin`-only; passengers only see trip suggestions attached to orders/tickets and manual ETA updates in `/api/v1/service-status`.

> **Design Note on Known Backend Integration Dependency**: Because `GET /api/v1/admin/products` is Admin-only and no public `GET /api/v1/products` exists yet, Customer screens **C-04** and **C-06** should present the four SRS-mandated product types (`SINGLE_TRIP`, `DAY`, `WEEK`, `MONTH`) using their stable `productCode`s (which `GET /api/v1/fares/quote?productCode=...` already accepts) and note `ticketProductId` resolution for `POST /api/v1/orders` as a minor backend handoff item.
