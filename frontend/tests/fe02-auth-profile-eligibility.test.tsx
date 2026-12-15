import type { ReactNode } from 'react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import axios from 'axios';
import { authApi, profileApi, type ApiError } from '../src/api/endpoints';
import apiClient from '../src/lib/axios';
import { useSessionStore } from '../src/app/session-store';
import { AccessGate } from '../src/app/AccessGate';
import { AppShell } from '../src/layouts/AppShell';
import { FigmaLoginPage } from '../src/features/metro/FigmaPublicPages';
import { EligibilityWorkspace, ProfileWorkspace } from '../src/features/bookings/PassengerWorkspaces';
import { parseApiFieldErrors, resolvePostLoginPath, validateEvidenceFiles } from '../src/features/auth/authProblem';

beforeAll(() => {
  if (!window.matchMedia) {
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });
  }
  if (!globalThis.ResizeObserver) {
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
});

function makeApiError(status: number, code?: string, detail?: string, errors?: Record<string, string[]>): ApiError {
  const err = new Error(detail || 'Request failed') as ApiError;
  err.status = status;
  err.code = code;
  err.problem = { status, code, detail, errors };
  return err;
}

function renderWithProviders(ui: ReactNode, initialEntries: Array<string | { pathname: string; state?: unknown }> = ['/']) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={initialEntries}>{ui}</MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.restoreAllMocks();
  useSessionStore.getState().clearSession();
  localStorage.clear();
  sessionStorage.clear();
});

describe('FE-02 helpers & in-memory token refresh', () => {
  it('maps 400 ValidationProblem fields and BE-03/BE-04 error codes to exact fields', () => {
    const err = makeApiError(400, undefined, 'Validation failed', {
      Email: ['Email is invalid'],
      BirthDate: ['BirthDate must be in the past'],
    });
    const parsed = parseApiFieldErrors(err, ['email', 'password', 'fullName', 'birthDate'] as const);
    expect(parsed.fieldErrors.email).toBe('Email is invalid');
    expect(parsed.fieldErrors.birthDate).toBe('BirthDate must be in the past');

    const dup = parseApiFieldErrors(makeApiError(400, 'EMAIL_ALREADY_EXISTS'), ['email', 'password'] as const);
    expect(dup.fieldErrors.email).toContain('đã được đăng ký');

    const locked = parseApiFieldErrors(makeApiError(409, 'IDENTITY_FIELDS_LOCKED'), ['fullName', 'birthDate'] as const);
    expect(locked.fieldErrors.fullName).toContain('đã khóa');
  });

  it('validates role-safe returnTo paths and evidence upload rules', () => {
    expect(resolvePostLoginPath(['Passenger'], '/app/profile')).toBe('/app/profile');
    expect(resolvePostLoginPath(['Passenger'], '/admin/accounts')).toBe('/app/tickets');
    expect(resolvePostLoginPath(['Admin'], '//evil.example')).toBe('/admin');
    expect(resolvePostLoginPath(['Passenger', 'StationStaff'], '/app/tickets')).toBe('/staff');
    expect(resolvePostLoginPath(['Passenger', 'StationStaff'], '/staff/lookup')).toBe('/staff/lookup');
    expect(resolvePostLoginPath(['Passenger', 'Admin'], '/staff/gate')).toBe('/admin');
    expect(resolvePostLoginPath([], '/app/tickets')).toBe('/unauthorized');
    expect(resolvePostLoginPath(['Passenger'], '/booking?product=DAY')).toBe('/booking?product=DAY');
    for (const destination of ['/app/../admin/accounts', '/app/%2e%2e/admin/accounts', '/staffing', '/\\evil.example', 'https://evil.example']) {
      expect(resolvePostLoginPath(['Passenger'], destination)).toBe('/app/tickets');
    }

    const okPdf = new File(['photo'], 'student-card.png', { type: 'image/png' });
    const badExe = new File(['MZ'], 'virus.exe', { type: 'application/octet-stream' });
    const huge = new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'huge.png', { type: 'image/png' });
    expect(validateEvidenceFiles([okPdf], 0)).toBeNull();
    expect(validateEvidenceFiles([badExe], 0)).toContain('JPG hoặc PNG');
    expect(validateEvidenceFiles([new File(['%PDF'], 'card.pdf', { type: 'application/pdf' })], 0)).toContain('JPG hoặc PNG');
    expect(validateEvidenceFiles([huge], 0)).toContain('5 MiB');
    expect(validateEvidenceFiles([okPdf, okPdf], 2)).toContain('Tối đa 3');
    expect(validateEvidenceFiles([okPdf, okPdf], 1, true)).toContain('đúng 1 tệp');
  });

  it('refreshes tokens in memory on 401 and retries request once without touching browser storage', async () => {
    useSessionStore.getState().establishSession(
      { accessToken: 'old-access', refreshToken: 'old-refresh', expiresAt: '2026-12-03T10:00:00Z' },
      { userId: 'u1', email: 'a@metro.vn', fullName: 'An', roles: ['Passenger'], profileStatus: 'ACTIVE' },
    );

    const postSpy = vi.spyOn(axios, 'post').mockResolvedValueOnce({
      data: { accessToken: 'new-access', refreshToken: 'new-refresh', expiresAt: '2026-12-03T10:15:00Z' },
    });

    let calls = 0;
    const origAdapter = apiClient.defaults.adapter;
    apiClient.defaults.adapter = async (config) => {
      calls += 1;
      if (calls === 1) {
        throw new axios.AxiosError('Unauthorized', 'ERR_BAD_REQUEST', config, undefined, {
          status: 401,
          statusText: 'Unauthorized',
          headers: {},
          config,
          data: { status: 401, code: 'UNAUTHENTICATED' },
        });
      }
      return {
        status: 200,
        statusText: 'OK',
        headers: {},
        config,
        data: { ok: true, auth: config.headers.Authorization },
      };
    };

    try {
      const res = await apiClient.get('/api/v1/me');
      expect(res.data).toEqual({ ok: true, auth: 'Bearer new-access' });
      expect(postSpy).toHaveBeenCalledWith(expect.stringMatching(/\/api\/v1\/auth\/refresh$/), { refreshToken: 'old-refresh' }, expect.any(Object));
      expect(useSessionStore.getState().accessToken).toBe('new-access');
      expect(useSessionStore.getState().refreshToken).toBe('new-refresh');
      expect(localStorage.length).toBe(0);
      expect(sessionStorage.length).toBe(0);
    } finally {
      apiClient.defaults.adapter = origAdapter;
    }
  });

  it.each([true, false])('keeps the new account session when an old token refresh finishes (success=%s)', async (succeeds) => {
    useSessionStore.getState().establishSession(
      { accessToken: 'old-access', refreshToken: 'old-refresh' },
      { userId: 'old-user', email: 'old@example.invalid', fullName: 'Old', roles: ['Passenger'], profileStatus: 'ACTIVE' },
    );
    let finishRefresh: () => void = () => {};
    const postSpy = vi.spyOn(axios, 'post').mockImplementation(() => new Promise((resolve, reject) => {
      finishRefresh = () => succeeds
        ? resolve({ data: { accessToken: 'stale-access', refreshToken: 'stale-refresh' } })
        : reject(new Error('Old refresh failed'));
    }));
    const originalAdapter = apiClient.defaults.adapter;
    let calls = 0;
    apiClient.defaults.adapter = async (config) => {
      calls++;
      throw new axios.AxiosError('Unauthorized', 'ERR_BAD_REQUEST', config, undefined, {
        status: 401, statusText: 'Unauthorized', headers: {}, config, data: {},
      });
    };
    try {
      const oldRequest = apiClient.get('/api/v1/me').catch((error: unknown) => error);
      await waitFor(() => expect(postSpy).toHaveBeenCalledTimes(1));
      useSessionStore.getState().clearSession();
      useSessionStore.getState().establishSession(
        { accessToken: 'staff-access', refreshToken: 'staff-refresh' },
        { userId: 'staff-user', email: 'staff@example.invalid', fullName: 'Staff', roles: ['StationStaff'], profileStatus: 'ACTIVE' },
      );
      finishRefresh();
      await oldRequest;
      expect(useSessionStore.getState().user?.userId).toBe('staff-user');
      expect(useSessionStore.getState().accessToken).toBe('staff-access');
      expect(useSessionStore.getState().refreshToken).toBe('staff-refresh');
      expect(calls).toBe(1);
    } finally { apiClient.defaults.adapter = originalAdapter; }
  });
});

describe('FE-02 Auth screens (UC01–UC04)', () => {
  it.each([
    { granted: ['Passenger'] as const, required: ['StationStaff', 'Admin'] as const, allowed: false },
    { granted: ['Passenger'] as const, required: ['Admin'] as const, allowed: false },
    { granted: ['StationStaff'] as const, required: ['Admin'] as const, allowed: false },
    { granted: ['StationStaff'] as const, required: ['Passenger'] as const, allowed: false },
    { granted: ['Passenger', 'StationStaff'] as const, required: ['Passenger'] as const, allowed: true },
    { granted: ['StationStaff'] as const, required: ['StationStaff', 'Admin'] as const, allowed: true },
    { granted: ['Admin'] as const, required: ['StationStaff', 'Admin'] as const, allowed: true },
    { granted: ['Admin'] as const, required: ['Admin'] as const, allowed: true },
    { granted: [] as const, required: ['Passenger'] as const, allowed: false },
  ])('checks direct route access for $granted against $required', async ({ granted, required, allowed }) => {
    useSessionStore.getState().establishSession(
      { accessToken: 'route-access', refreshToken: 'route-refresh' },
      { userId: 'route-user', email: 'route@example.invalid', fullName: 'Route', roles: [...granted], profileStatus: 'ACTIVE', operatorMember: true },
    );
    renderWithProviders(<Routes>
      <Route path="/protected" element={<AccessGate roles={[...required]}><div>Protected workspace</div></AccessGate>} />
      <Route path="/unauthorized" element={<div>Access denied</div>} />
    </Routes>, ['/protected']);
    expect(await screen.findByText(allowed ? 'Protected workspace' : 'Access denied')).toBeTruthy();
    expect(screen.queryByText(allowed ? 'Access denied' : 'Protected workspace')).toBeNull();
  });

  it('removes private pages immediately while the logout request is still pending', async () => {
    let finishLogout: () => void = () => {};
    vi.spyOn(authApi, 'logout').mockImplementation(() => new Promise<void>((resolve) => { finishLogout = resolve; }));
    useSessionStore.getState().establishSession(
      { accessToken: 'logout-access', refreshToken: 'logout-refresh' },
      { userId: 'logout-user', email: 'logout@example.invalid', fullName: 'Logout', roles: ['Passenger'], profileStatus: 'ACTIVE' },
    );
    renderWithProviders(<Routes>
      <Route path="/login" element={<div>Signed out</div>} />
      <Route path="/app" element={<AccessGate roles={['Passenger']}><AppShell kind="passenger" /></AccessGate>}>
        <Route path="tickets" element={<div>Private tickets</div>} />
      </Route>
    </Routes>, ['/app/tickets']);
    expect(await screen.findByText('Private tickets')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Đăng xuất/i }));
    expect(await screen.findByText('Signed out')).toBeTruthy();
    expect(useSessionStore.getState().accessToken).toBeNull();
    expect(screen.queryByText('Private tickets')).toBeNull();
    await act(async () => finishLogout());
  });

  it('shows server 400 field errors on exact inputs during registration', async () => {
    vi.spyOn(authApi, 'register').mockRejectedValueOnce(
      makeApiError(400, undefined, 'Validation failed', {
        Email: ['Email không hợp lệ từ server'],
        Password: ['Mật khẩu quá yếu từ server'],
        FullName: ['Họ tên không hợp lệ'],
        BirthDate: ['Ngày sinh không hợp lệ'],
      }),
    );

    renderWithProviders(<FigmaLoginPage />, ['/login']);
    fireEvent.click(screen.getByRole('tab', { name: 'Đăng ký' }));
    fireEvent.change(screen.getByPlaceholderText('Nguyễn Văn An'), { target: { value: 'Nguyen Van A' } });
    fireEvent.change(screen.getByLabelText('Ngày sinh'), { target: { value: '2000-01-01' } });
    fireEvent.change(screen.getByPlaceholderText('email@vidu.vn'), { target: { value: 'user@metro.vn' } });
    fireEvent.change(screen.getByPlaceholderText('••••••••'), { target: { value: 'Password123!' } });
    fireEvent.click(screen.getByRole('button', { name: /Tạo tài khoản/i }));

    expect(await screen.findByText('Email không hợp lệ từ server')).toBeTruthy();
    expect(screen.getByText('Mật khẩu quá yếu từ server')).toBeTruthy();
    expect(screen.getByText('Họ tên không hợp lệ')).toBeTruthy();
    expect(screen.getByText('Ngày sinh không hợp lệ')).toBeTruthy();
    expect(screen.getByPlaceholderText('email@vidu.vn').getAttribute('aria-invalid')).toBe('true');
  });

  it('completes register -> verify email -> login and redirects to safe returnTo without storing tokens in storage', async () => {
    vi.spyOn(authApi, 'register').mockResolvedValueOnce({ userId: 'u-1', devVerificationCode: '654321' });
    const verifySpy = vi.spyOn(authApi, 'verifyEmail').mockResolvedValueOnce(undefined);
    vi.spyOn(authApi, 'login').mockResolvedValueOnce({ accessToken: 'tok-1', refreshToken: 'ref-1', expiresAt: '2026-12-03T12:00:00Z' });
    vi.spyOn(authApi, 'me').mockResolvedValueOnce({ userId: 'u-1', email: 'an@metro.vn', fullName: 'Nguyễn An', roles: ['Passenger'], profileStatus: 'ACTIVE' });

    renderWithProviders(
      <Routes>
        <Route path="/login" element={<FigmaLoginPage />} />
        <Route path="/app/profile" element={<div>Profile Destination</div>} />
      </Routes>,
      [{ pathname: '/login', state: { returnTo: '/app/profile' } }],
    );

    fireEvent.click(screen.getByRole('tab', { name: 'Đăng ký' }));
    fireEvent.change(screen.getByPlaceholderText('Nguyễn Văn An'), { target: { value: 'Nguyễn An' } });
    fireEvent.change(screen.getByLabelText('Ngày sinh'), { target: { value: '2002-05-10' } });
    fireEvent.change(screen.getByPlaceholderText('email@vidu.vn'), { target: { value: 'an@metro.vn' } });
    fireEvent.change(screen.getByPlaceholderText('••••••••'), { target: { value: 'Metro@2026!' } });
    fireEvent.click(screen.getByRole('button', { name: /Tạo tài khoản/i }));

    expect(await screen.findByText(/654321/)).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText('123456'), { target: { value: '654321' } });
    fireEvent.click(screen.getByRole('button', { name: /Xác minh email/i }));

    await waitFor(() => expect(verifySpy).toHaveBeenCalledWith({ email: 'an@metro.vn', code: '654321' }));
    expect(await screen.findByText(/Xác minh email thành công/i)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /^Đăng nhập/i }));
    expect(await screen.findByText('Profile Destination')).toBeTruthy();
    expect(useSessionStore.getState().accessToken).toBe('tok-1');
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });

  it('offers verify CTA on EMAIL_NOT_VERIFIED and shows UC04 info without calling uncontracted endpoints', async () => {
    vi.spyOn(authApi, 'login').mockRejectedValueOnce(makeApiError(403, 'EMAIL_NOT_VERIFIED', 'Email not verified'));
    renderWithProviders(<FigmaLoginPage />, ['/login']);

    fireEvent.click(screen.getByRole('button', { name: 'Quên mật khẩu?' }));
    expect(screen.getByText(/chưa mở API trong phiên bản BE-03/i)).toBeTruthy();

    fireEvent.change(screen.getByPlaceholderText('email@vidu.vn'), { target: { value: 'unverified@metro.vn' } });
    fireEvent.change(screen.getByPlaceholderText('••••••••'), { target: { value: 'Metro@2026!' } });
    fireEvent.click(screen.getByRole('button', { name: /^Đăng nhập/i }));

    const verifyCta = await screen.findByRole('button', { name: /Nhập mã xác minh email ngay/i });
    fireEvent.click(verifyCta);
    expect(screen.getByPlaceholderText('123456')).toBeTruthy();
    expect((screen.getByPlaceholderText('email@vidu.vn') as HTMLInputElement).value).toBe('unverified@metro.vn');
  });

  it('redirects unauthenticated AccessGate to /login and logs out from AppShell (UC03)', async () => {
    renderWithProviders(
      <Routes>
        <Route path="/login" element={<div>Login Screen</div>} />
        <Route path="/app" element={<AccessGate roles={['Passenger']}><AppShell kind="passenger" /></AccessGate>}>
          <Route path="profile" element={<div>Inside Profile</div>} />
        </Route>
      </Routes>,
      ['/app/profile'],
    );
    expect(await screen.findByText('Login Screen')).toBeTruthy();

    const logoutSpy = vi.spyOn(authApi, 'logout').mockResolvedValueOnce(undefined);
    useSessionStore.getState().establishSession(
      { accessToken: 'a-1', refreshToken: 'r-1' },
      { userId: 'u-1', email: 'an@metro.vn', fullName: 'Nguyễn An', roles: ['Passenger'], profileStatus: 'ACTIVE' },
    );

    renderWithProviders(
      <Routes>
        <Route path="/login" element={<div>Logged Out Screen</div>} />
        <Route path="/app" element={<AccessGate roles={['Passenger']}><AppShell kind="passenger" /></AccessGate>}>
          <Route path="profile" element={<div>Inside Profile</div>} />
        </Route>
      </Routes>,
      ['/app/profile'],
    );

    expect(await screen.findByText('Inside Profile')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Đăng xuất/i }));
    await waitFor(() => expect(logoutSpy).toHaveBeenCalledWith('r-1'));
    expect(await screen.findByText('Logged Out Screen')).toBeTruthy();
    expect(useSessionStore.getState().accessToken).toBeNull();
  });
});

describe('FE-02 Profile & Eligibility workspaces (UC05–UC06)', () => {
  it('renders error retry, locks identity fields when verified, and shows field error on 400 (UC05)', async () => {
    const getMeSpy = vi.spyOn(profileApi, 'getMe')
      .mockRejectedValueOnce(makeApiError(500, undefined, 'Tạm thời lỗi máy chủ'))
      .mockResolvedValueOnce({
        email: 'an@metro.vn',
        fullName: 'Nguyễn An',
        birthDate: '2001-03-15',
        locale: 'vi-VN',
        phoneNumber: '+84901234567',
        emailNotifications: true,
        citizenIdLast4: '4321',
        bankCode: 'VCB',
        bankAccountLast4: '9876',
        bankHolderName: 'NGUYEN AN',
        status: 'ACTIVE',
        updatedAt: '2026-12-03T07:00:00Z',
        identityFieldsLocked: true,
      });
    vi.spyOn(profileApi, 'listMyEligibility').mockResolvedValue([
      { id: 'el-1', category: 'STUDENT', status: 'VERIFIED', validFrom: '2026-09-01', validTo: '2027-08-31' },
    ]);
    vi.spyOn(profileApi, 'updateMe').mockRejectedValueOnce(
      makeApiError(400, 'INVALID_PROFILE', 'PhoneNumber must be 9-15 digits'),
    );

    renderWithProviders(<ProfileWorkspace />);
    expect(await screen.findByText('Không tải được hồ sơ')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));

    expect(await screen.findByText('Trường định danh đang được khóa')).toBeTruthy();
    expect(getMeSpy).toHaveBeenCalledTimes(2);
    expect((screen.getByLabelText('Họ và tên') as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByLabelText('Ngày sinh') as HTMLInputElement).disabled).toBe(true);
    expect(screen.getByText(/••••••••4321/)).toBeTruthy();
    expect(screen.getByText(/VCB ••••9876 \(NGUYEN AN\)/)).toBeTruthy();
    expect(await screen.findByText('Đã xác minh')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Quản lý ưu đãi' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));
    expect(await screen.findByText('PhoneNumber must be 9-15 digits')).toBeTruthy();
  });

  it('renders empty/error/success states, creates request, validates & uploads/replaces evidence, and displays decisions (UC06)', async () => {
    vi.spyOn(profileApi, 'listMyEligibility')
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        {
          id: 'elig-1',
          category: 'STUDENT',
          status: 'NEEDS_INFO',
          validFrom: '2026-09-01',
          validTo: '2027-08-31',
          decisionReason: 'Ảnh thẻ sinh viên bị mờ',
          updatedAt: '2026-12-03T07:00:00Z',
          attachments: [
            { id: 'att-1', fileName: 'the-sv.png', contentType: 'image/png', size: 20480 },
          ],
          decisions: [
            { id: 'dec-1', status: 'NEEDS_INFO', reason: 'Ảnh thẻ sinh viên bị mờ', occurredAt: '2026-12-03T07:00:00Z' },
          ],
        },
      ]);
    const createSpy = vi.spyOn(profileApi, 'createEligibility').mockResolvedValueOnce({
      id: 'elig-1',
      category: 'STUDENT',
      status: 'PENDING',
    });
    const uploadSpy = vi.spyOn(profileApi, 'uploadEvidence').mockResolvedValueOnce({
      id: 'elig-1',
      category: 'STUDENT',
      status: 'PENDING',
    });

    renderWithProviders(<EligibilityWorkspace />);
    expect(await screen.findByText('Chưa có hồ sơ ưu tiên')).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Hiệu lực từ *'), { target: { value: '2026-09-01' } });
    fireEvent.change(screen.getByLabelText('Hiệu lực đến *'), { target: { value: '2027-08-31' } });
    fireEvent.change(screen.getByLabelText('CCCD *'), { target: { value: '001200123456' } });
    const image = new File(['image'], 'card.png', { type: 'image/png' });
    fireEvent.change(screen.getByLabelText('Ảnh thẻ học sinh/sinh viên *'), { target: { files: [image] } });
    fireEvent.click(screen.getByRole('button', { name: 'Tạo yêu cầu' }));

    await waitFor(() => expect(createSpy).toHaveBeenCalledWith({
      category: 'STUDENT',
      validFrom: '2026-09-01',
      validTo: '2027-08-31',
      citizenId: '001200123456',
    }, [image]));

    expect(await screen.findByText('the-sv.png')).toBeTruthy();
    expect(screen.getByText(/Lịch sử xét duyệt/i)).toBeTruthy();
    expect(screen.getAllByText(/Ảnh thẻ sinh viên bị mờ/).length).toBeGreaterThan(0);

    const replaceInput = screen.getByLabelText('Thay ảnh the-sv.png');
    const badFile = new File(['abc'], 'bad.exe', { type: 'application/octet-stream' });
    fireEvent.change(replaceInput, { target: { files: [badFile] } });
    expect(await screen.findByText(/không thuộc định dạng JPG hoặc PNG/i)).toBeTruthy();
    expect(uploadSpy).not.toHaveBeenCalled();

    const goodFile = new File(['image'], 'the-sv-ro.png', { type: 'image/png' });
    fireEvent.change(replaceInput, { target: { files: [goodFile] } });
    await waitFor(() => expect(uploadSpy).toHaveBeenCalledWith('elig-1', [goodFile], 'att-1'));
  });

  it('requires missing fields before submitting and hides end date and evidence for elderly passengers', async () => {
    vi.spyOn(profileApi, 'listMyEligibility').mockResolvedValue([]);
    const create = vi.spyOn(profileApi, 'createEligibility').mockResolvedValue({ id: 'elderly-1', category: 'ELDERLY', status: 'PENDING' });
    renderWithProviders(<EligibilityWorkspace />);
    await screen.findByText('Chưa có hồ sơ ưu tiên');
    fireEvent.click(screen.getByRole('button', { name: 'Tạo yêu cầu' }));
    expect(await screen.findByText('Vui lòng chọn hiệu lực từ.')).toBeTruthy();
    expect(screen.getByText('Vui lòng nhập CCCD.')).toBeTruthy();
    expect(create).not.toHaveBeenCalled();
    fireEvent.mouseDown(screen.getByRole('combobox'));
    fireEvent.click(await screen.findByText('Người cao tuổi ≥ 60 tuổi (−20%)'));
    expect(screen.queryByLabelText('Hiệu lực đến *')).toBeNull();
    expect(screen.queryByLabelText('Ảnh thẻ học sinh/sinh viên *')).toBeNull();
    fireEvent.change(screen.getByLabelText('Hiệu lực từ *'), { target: { value: '2026-12-14' } });
    fireEvent.change(screen.getByLabelText('CCCD *'), { target: { value: '001200123456' } });
    fireEvent.click(screen.getByRole('button', { name: 'Tạo yêu cầu' }));
    await waitFor(() => expect(create).toHaveBeenCalledWith({ category: 'ELDERLY', validFrom: '2026-12-14', validTo: undefined, citizenId: '001200123456' }, []));
  });

  it('submits child birth certificate without CCCD for manual review', async () => {
    vi.spyOn(profileApi, 'listMyEligibility').mockResolvedValue([]);
    const create = vi.spyOn(profileApi, 'createEligibility').mockResolvedValue({ id: 'child-1', category: 'CHILD_UNDER_6', status: 'PENDING' });
    renderWithProviders(<EligibilityWorkspace />);
    await screen.findByText('Chưa có hồ sơ ưu tiên');
    fireEvent.mouseDown(screen.getByRole('combobox'));
    fireEvent.click(await screen.findByText('Trẻ dưới 6 tuổi (Vé lượt miễn phí)'));
    fireEvent.change(screen.getByLabelText('Hiệu lực từ *'), { target: { value: '2026-12-14' } });
    fireEvent.change(screen.getByLabelText('Hiệu lực đến *'), { target: { value: '2099-01-01' } });
    const image = new File(['birth certificate'], 'birth.png', { type: 'image/png' });
    fireEvent.change(screen.getByLabelText('Ảnh giấy khai sinh *'), { target: { files: [image] } });
    fireEvent.click(screen.getByRole('button', { name: 'Tạo yêu cầu' }));
    await waitFor(() => expect(create).toHaveBeenCalledWith({ category: 'CHILD_UNDER_6', validFrom: '2026-12-14', validTo: '2099-01-01', citizenId: undefined }, [image]));
  });

  it('blocks another request while approved and lets owner delete it before creating another', async () => {
    vi.spyOn(profileApi, 'listMyEligibility').mockResolvedValueOnce([{ id: 'approved-1', category: 'ELDERLY', status: 'VERIFIED', validFrom: '2026-01-01', validTo: null }]).mockResolvedValue([]);
    const remove = vi.spyOn(profileApi, 'deleteEligibility').mockResolvedValue(undefined);
    renderWithProviders(<EligibilityWorkspace />);
    await screen.findByRole('button', { name: 'Xóa yêu cầu' });
    expect(screen.getByRole('button', { name: 'Tạo yêu cầu' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Xóa yêu cầu' }));
    const buttons = await screen.findAllByRole('button', { name: 'Xóa yêu cầu' });
    fireEvent.click(buttons[buttons.length - 1]);
    await waitFor(() => expect(remove).toHaveBeenCalledWith('approved-1'));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Tạo yêu cầu' })).not.toBeDisabled());
  });

  it('keeps dates, CCCD and image selection editable while the profile list is loading', async () => {
    let resolveList!: (items: []) => void;
    vi.spyOn(profileApi, 'listMyEligibility').mockImplementation(() => new Promise<[]>(resolve => { resolveList = resolve; }));
    renderWithProviders(<EligibilityWorkspace />);
    const start = screen.getByLabelText('Hiệu lực từ *');
    const end = screen.getByLabelText('Hiệu lực đến *');
    const citizen = screen.getByLabelText('CCCD *');
    expect(start).not.toBeDisabled();
    expect(end).not.toBeDisabled();
    expect(citizen).not.toBeDisabled();
    expect(screen.getByRole('button', { name: 'Chọn ảnh minh chứng' })).not.toBeDisabled();
    expect(screen.getByRole('button', { name: 'Tạo yêu cầu' })).toBeDisabled();
    fireEvent.change(start, { target: { value: '2026-12-14' } });
    fireEvent.change(end, { target: { value: '2099-01-01' } });
    fireEvent.change(citizen, { target: { value: '001200123456' } });
    resolveList([]);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Tạo yêu cầu' })).not.toBeDisabled());
    expect(start).toHaveValue('2026-12-14');
    expect(end).toHaveValue('2099-01-01');
    expect(citizen).toHaveValue('001200123456');
  });

  it('allows filling and choosing images after list failure, preserves the draft on retry and submits once recovered', async () => {
    vi.spyOn(profileApi, 'listMyEligibility').mockRejectedValueOnce(makeApiError(500, undefined, 'Server unavailable')).mockResolvedValue([]);
    const create = vi.spyOn(profileApi, 'createEligibility').mockResolvedValue({ id: 'new-1', category: 'STUDENT', status: 'PENDING' });
    const upload = vi.spyOn(profileApi, 'uploadEvidence');
    renderWithProviders(<EligibilityWorkspace />);
    await screen.findByText('Chưa tải được danh sách hồ sơ ưu tiên');
    const start = screen.getByLabelText('Hiệu lực từ *');
    const end = screen.getByLabelText('Hiệu lực đến *');
    const citizen = screen.getByLabelText('CCCD *');
    const fileInput = screen.getByLabelText('Ảnh thẻ học sinh/sinh viên *');
    for (const input of [start, end, citizen, fileInput]) expect(input).not.toBeDisabled();
    fireEvent.change(start, { target: { value: '2026-12-14' } });
    fireEvent.change(end, { target: { value: '2099-01-01' } });
    fireEvent.change(citizen, { target: { value: '001200123456' } });
    const openPicker = vi.spyOn(fileInput as HTMLInputElement, 'click');
    fireEvent.click(screen.getByRole('button', { name: 'Chọn ảnh minh chứng' }));
    expect(openPicker).toHaveBeenCalledOnce();
    const image = new File(['image'], 'student-card.png', { type: 'image/png' });
    fireEvent.change(fileInput, { target: { files: [image] } });
    expect(screen.getByRole('list', { name: 'Ảnh đã chọn' })).toHaveTextContent('student-card.png');
    fireEvent.click(screen.getByRole('button', { name: 'Bỏ ảnh student-card.png' }));
    expect(screen.queryByRole('list', { name: 'Ảnh đã chọn' })).toBeNull();
    fireEvent.change(fileInput, { target: { files: [image] } });
    expect(screen.getByRole('button', { name: 'Tạo yêu cầu' })).toBeDisabled();
    fireEvent.submit(start.closest('form')!);
    expect(create).not.toHaveBeenCalled();
    expect(upload).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Tạo yêu cầu' })).not.toBeDisabled());
    expect(start).toHaveValue('2026-12-14');
    expect(end).toHaveValue('2099-01-01');
    expect(citizen).toHaveValue('001200123456');
    expect(screen.getByRole('list', { name: 'Ảnh đã chọn' })).toHaveTextContent('student-card.png');
    fireEvent.click(screen.getByRole('button', { name: 'Tạo yêu cầu' }));
    await waitFor(() => expect(create).toHaveBeenCalledWith({ category: 'STUDENT', validFrom: '2026-12-14', validTo: '2099-01-01', citizenId: '001200123456' }, [image]));
  });
});
