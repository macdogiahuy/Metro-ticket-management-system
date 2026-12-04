import type { ReactNode } from 'react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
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

    const okPdf = new File(['%PDF-1.4'], 'student-card.pdf', { type: 'application/pdf' });
    const badExe = new File(['MZ'], 'virus.exe', { type: 'application/octet-stream' });
    const huge = new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'huge.png', { type: 'image/png' });
    expect(validateEvidenceFiles([okPdf], 0)).toBeNull();
    expect(validateEvidenceFiles([badExe], 0)).toContain('JPG, PNG hoặc PDF');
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
});

describe('FE-02 Auth screens (UC01–UC04)', () => {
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
            { id: 'att-1', fileName: 'the-sv.pdf', contentType: 'application/pdf', size: 20480 },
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

    fireEvent.change(screen.getByLabelText('Hiệu lực từ (tuỳ chọn)'), { target: { value: '2026-09-01' } });
    fireEvent.change(screen.getByLabelText('Hiệu lực đến (tuỳ chọn)'), { target: { value: '2027-08-31' } });
    fireEvent.click(screen.getByRole('button', { name: 'Tạo yêu cầu' }));

    await waitFor(() => expect(createSpy).toHaveBeenCalledWith({
      category: 'STUDENT',
      validFrom: '2026-09-01',
      validTo: '2027-08-31',
    }));

    expect(await screen.findByText('the-sv.pdf (20 KB)')).toBeTruthy();
    expect(screen.getByText(/Lịch sử xét duyệt/i)).toBeTruthy();
    expect(screen.getAllByText(/Ảnh thẻ sinh viên bị mờ/).length).toBeGreaterThan(0);

    const replaceInput = screen.getByLabelText('Thay thế tệp the-sv.pdf');
    const badFile = new File(['abc'], 'bad.exe', { type: 'application/octet-stream' });
    fireEvent.change(replaceInput, { target: { files: [badFile] } });
    expect(await screen.findByText(/không thuộc định dạng JPG, PNG hoặc PDF/i)).toBeTruthy();
    expect(uploadSpy).not.toHaveBeenCalled();

    const goodFile = new File(['%PDF-1.4'], 'the-sv-ro.pdf', { type: 'application/pdf' });
    fireEvent.change(replaceInput, { target: { files: [goodFile] } });
    await waitFor(() => expect(uploadSpy).toHaveBeenCalledWith('elig-1', [goodFile], 'att-1'));
  });
});
