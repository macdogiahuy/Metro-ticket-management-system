export type Me = {
  userId: string;
  email: string;
  fullName: string;
  roles: string[];
  profileStatus: string;
};
export type Tokens = {
  accessToken: string;
  refreshToken: string;
  expiresAt: string;
};
export type Account = {
  userId: string;
  email: string;
  fullName: string;
  status: string;
  roles: string[];
};
export type AccountPage = {
  items: Account[];
  total: number;
  page: number;
  pageSize: number;
};
export type Passenger = Account & {
  birthDate: string;
  phoneNumber?: string;
  citizenId?: string;
  bankAccount?: string;
  bankCode?: string;
  eligibility: {
    id: string;
    category: string;
    status: string;
    validFrom?: string;
    validTo?: string;
  }[];
};
export type Stop = {
  id?: string;
  stationId: string;
  stationCode?: string;
  stationName?: string;
  direction: number;
  sequenceNo: number;
  distanceFromOriginM: number;
  travelTimeSeconds: number;
};
export type FareEntry = {
  id: string;
  ticketProductId: string;
  lineId?: string;
  originStationId?: string;
  destinationStationId?: string;
  paymentChannel: string;
  eligibilityGroup: string;
  amountMinor: number;
  sellable: boolean;
};
export type TripStop = {
  id: string;
  stationId: string;
  stationName: string;
  sequenceNo: number;
  plannedArrivalAt: string;
  plannedDepartureAt: string;
  dwellSeconds: number;
};
export type Entity = {
  id: string;
  code?: string;
  name?: string;
  status: string;
  version?: number;
  title?: string;
  content?: string;
  tripCode?: string;
  createdByUserId?: string;
  emergencyTemplate?: boolean;
  isCurrentlyEffective?: boolean;
  stops?: Stop[];
  entries?: FareEntry[];
  stopTimes?: TripStop[];
  activeAllocation?: {
    trainsetCode: string;
    allocatedFrom: string;
    allocatedTo: string;
  };
  [key: string]: unknown;
};
export type Values = Record<string, unknown>;
