import apiClient from '../lib/axios';
import { unwrap } from './endpoints';
import type { AccountPage, Passenger, Line, LineInput, LineStopInput, Station, StationInput, Product, ProductInput,
  Fare, FareInput, FareEntryInput, Policy, PolicyInput, Calendar, CalendarInput, Schedule, ScheduleInput,
  Trip, TripInput, TripUpdate, Trainset, TrainsetInput, LoadProfile, LoadProfileInput, TripLoad, Notice, NoticeInput } from './admin-types';

type Params = Record<string, string | number | boolean | undefined>;
const operatorCode = import.meta.env.VITE_OPERATOR_CODE?.trim() || undefined;
const config = (params: Params = {}) => ({ params: { ...params, operatorCode } });
const get = <T,>(path: string, params?: Params) => unwrap<T>(apiClient.get(`/api/v1/admin/${path}`, config(params)));
const post = <T,>(path: string, body: unknown, key: string) => unwrap<T>(apiClient.post(`/api/v1/admin/${path}`, body, { ...config(), headers: { 'Idempotency-Key': key } }));
const put = <T,>(path: string, body: unknown, key: string) => unwrap<T>(apiClient.put(`/api/v1/admin/${path}`, body, { ...config(), headers: { 'Idempotency-Key': key } }));
const remove = (path: string, reason: string, key: string) => unwrap<void>(apiClient.delete(`/api/v1/admin/${path}`, { ...config({ reason }), headers: { 'Idempotency-Key': key } }));

export const admin = {
  accounts: (params: { search?: string; role?: string; status?: string; page: number }) => get<AccountPage>('accounts', { ...params, pageSize: 20 }),
  roles: () => get<{ code: string; name: string; permissions: string[] }[]>('roles'),
  updateRoles: (id: string, roles: string[], reason: string) => unwrap<void>(apiClient.put(`/api/v1/admin/accounts/${encodeURIComponent(id)}/roles`, { roles, reason })),
  updateStatus: (id: string, status: string, reason: string) => unwrap<void>(apiClient.put(`/api/v1/admin/accounts/${encodeURIComponent(id)}/status`, { status, reason })),
  passenger: (id: string, purpose: string) => get<Passenger>(`passengers/${encodeURIComponent(id)}`, { purpose }),
  updatePassenger: (id: string, body: { fullName: string; birthDate: string; reason: string }) => unwrap<void>(apiClient.put(`/api/v1/admin/passengers/${encodeURIComponent(id)}`, body)),
  lines: () => get<Line[]>('lines'),
  saveLine: (id: string | undefined, body: LineInput, key: string) => id ? put<Line>(`lines/${id}`, { name: body.name, status: body.status, openedOn: body.openedOn, reason: body.reason }, key) : post<Line>('lines', body, key),
  deleteLine: (id: string, reason: string, key: string) => remove(`lines/${id}`, reason, key),
  setLineStops: (id: string, direction: number, stops: LineStopInput[], reason: string, key: string) => put<Line>(`lines/${id}/stations`, { direction, stops, reason }, key),
  stations: () => get<Station[]>('stations'),
  saveStation: (id: string | undefined, body: StationInput, key: string) => {
    const { code, ...update } = body;
    return id ? put<Station>(`stations/${id}`, update, key) : post<Station>('stations', { code, ...update }, key);
  },
  deleteStation: (id: string, reason: string, key: string) => remove(`stations/${id}`, reason, key),
  products: () => get<Product[]>('products'),
  saveProduct: (id: string | undefined, body: ProductInput, key: string) => {
    const { code, productType, capacityControlled, ...update } = body;
    return id ? put<Product>(`products/${id}`, update, key) : post<Product>('products', { code, productType, capacityControlled, ...update }, key);
  },
  fares: () => get<Fare[]>('fares'),
  createFare: (body: FareInput, key: string) => post<Fare>('fares', body, key),
  addFareEntry: (id: string, body: FareEntryInput, key: string) => post(`fares/${id}/entries`, body, key),
  deleteFareEntry: (id: string, entryId: string, reason: string, key: string) => remove(`fares/${id}/entries/${entryId}`, reason, key),
  policies: () => get<Policy[]>('eligibility-policies'),
  createPolicy: (body: PolicyInput, key: string) => post<Policy>('eligibility-policies', body, key),
  calendars: () => get<Calendar[]>('schedules/calendars'),
  createCalendar: (body: CalendarInput, key: string) => post<Calendar>('schedules/calendars', body, key),
  schedules: () => get<Schedule[]>('schedules'),
  createSchedule: (body: ScheduleInput, key: string) => post<Schedule>('schedules', body, key),
  trips: (params: Params = {}) => get<Trip[]>('trips', params),
  createTrip: (body: TripInput, key: string) => post<Trip>('trips', body, key),
  updateTrip: (id: string, body: TripUpdate, key: string) => put<Trip>(`trips/${id}`, body, key),
  allocate: (id: string, body: { trainsetId: string; allocatedFrom: string | null; allocatedTo: string | null; loadProfileId: string | null; reason: string }, key: string) => post(`trips/${id}/allocations`, body, key),
  trainsets: () => get<Trainset[]>('trip-load/trainsets'),
  saveTrainset: (id: string | undefined, body: TrainsetInput, key: string) => {
    const { code, ...update } = body;
    return id ? put<Trainset>(`trip-load/trainsets/${id}`, update, key) : post<Trainset>('trip-load/trainsets', { code, ...update }, key);
  },
  loadProfiles: () => get<LoadProfile[]>('trip-load/profiles'),
  createLoadProfile: (body: LoadProfileInput, key: string) => post<LoadProfile>('trip-load/profiles', body, key),
  tripLoad: () => get<TripLoad[]>('trip-load'),
  recordLoad: (body: { plannedTripId: string; observedLoadKg: number; observedAt: string | null; note: string }, key: string) => post('trip-load/observations', body, key),
  recordEta: (body: { plannedTripId: string; stationId: string; expectedArrivalAt: string | null; expectedDepartureAt: string | null; note: string }, key: string) => post('trip-load/eta', body, key),
  notices: () => get<Notice[]>('notices'),
  saveNotice: (id: string | undefined, body: NoticeInput, key: string) => {
    const { code, ...update } = body;
    return id ? put<Notice>(`notices/${id}`, update, key) : post<Notice>('notices', { code, ...update }, key);
  },
  decide: (path: string, action: 'approve' | 'publish' | 'cancel', reason: string, key: string, expire = false) => post(`${path}/${action}`, { reason, expire }, key),
};
