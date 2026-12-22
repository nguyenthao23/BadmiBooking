/* Authentication Service (No DOM manipulation) */

const defaultHost = (typeof window !== 'undefined' && window.location.hostname === '127.0.0.1')
  ? 'http://127.0.0.1:5000'
  : 'http://localhost:5000';
const API_BASE = String(window.BADMI_API_BASE || localStorage.getItem('badmi_api_base') || defaultHost).replace(/\/$/, '');
const TOKEN_KEY = 'badmi_api_token';
const USER_KEY = 'badmi_api_user';
const AUTH_STORAGE_KEYS = [
  TOKEN_KEY,
  USER_KEY,
  'badmi_user_name',
  'badmi_user_email',
  'badmi_auth_user',
  'badmi_auth_provider',
  'badmi_api_expires_at',
  'badmibook_logged_in',
  'badmibook_role',
  'badmi_owner_selected_venue'
];

function safeStorageGet(key) {
  try { return localStorage.getItem(key) || sessionStorage.getItem(key); } catch (_) { return null; }
}

function safeStorageSet(key, value) {
  try {
    localStorage.setItem(key, value);
    sessionStorage.removeItem(key);
  } catch (_) {}
}

function safeStorageRemove(key) {
  try {
    localStorage.removeItem(key);
    sessionStorage.removeItem(key);
  } catch (_) {}
}

let cachedUser = null;
try {
  const raw = safeStorageGet(USER_KEY);
  if (raw) cachedUser = JSON.parse(raw);
} catch (_) {}

let currentSession = {
  user: cachedUser,
  roles: cachedUser?.role ? [cachedUser.role] : [],
  verified: false
};

function persistUserSession(user, role) {
  if (!user) return;
  const primaryRole = String(role || user.role || 'KHACH_HANG').toUpperCase();
  const roleSlug = primaryRole === 'CHU_SAN' ? 'owner' : (primaryRole === 'ADMIN' ? 'admin' : 'customer');
  safeStorageSet(USER_KEY, JSON.stringify(user));
  safeStorageSet('badmi_user_name', user.fullName || '');
  safeStorageSet('badmi_user_email', user.email || '');
  safeStorageSet('badmibook_role', roleSlug);
  safeStorageSet('badmibook_logged_in', 'true');
  safeStorageSet('badmi_auth_user', 'true');
}

export function getToken() {
  return safeStorageGet(TOKEN_KEY);
}

export function resolveApiUrl(path) {
  if (!path) return '';
  const value = String(path);
  if (/^https?:\/\//i.test(value)) return value;
  return `${API_BASE}${value.startsWith('/') ? value : `/${value}`}`;
}

export function setToken(token) {
  safeStorageRemove(TOKEN_KEY);
  if (token) {
    safeStorageSet(TOKEN_KEY, token);
  }
}

export function clearSession() {
  AUTH_STORAGE_KEYS.forEach(safeStorageRemove);
  try {
    sessionStorage.removeItem('badmi_pending_booking');
    sessionStorage.removeItem('badmi_pending_booking_idempotency');
    sessionStorage.removeItem('badmi_last_booking_success');
    sessionStorage.removeItem('badmi_last_vnpay_reference');
    localStorage.removeItem('badmi_favorites');
  } catch (_) {}
  currentSession = { user: null, roles: [], verified: false };
  window.dispatchEvent(new CustomEvent('badmi:auth-changed', { detail: { ...currentSession } }));
}

export function getHomeUrlForRole(role) {
  if (role === 'ADMIN') return 'trang_admin.html';
  if (role === 'CHU_SAN') return 'trang_chu_san.html';
  return 'trang_chu.html';
}

export function getRoleHome(role) {
  return getHomeUrlForRole(role);
}

export function enforceRoleAccess(user = getCurrentUser()) {
  const path = window.location.pathname.toLowerCase();
  const role = user?.role || null;

  const isAdminPage = path.includes('trang_admin') || path.includes('duyet_tai_lieu');
  const isOwnerPage = path.includes('trang_chu_san') || path.includes('ho_so_chu_san');
  const isSharedAuthProfilePage = path.includes('thong_tin_ca_nhan') || path.includes('doi_pass');
  const isAuthPage = path.includes('dang_nhap') || path.includes('khoi_phuc_mat_khau');

  // 1. Chưa đăng nhập mà truy cập trang nội bộ yêu cầu đăng nhập
  if (!role && (isOwnerPage || isAdminPage || isSharedAuthProfilePage || path.includes('lich_dat_cua_toi') || path.includes('xac_nhan_thanh_toan'))) {
    window.location.replace('dang_nhap.html');
    return false;
  }

  // 2. Đã đăng nhập mà truy cập trang đăng nhập / khôi phục mật khẩu
  if (isAuthPage) {
    if (role === 'ADMIN') {
      window.location.replace('trang_admin.html');
      return false;
    }
    if (role === 'CHU_SAN') {
      window.location.replace('trang_chu_san.html');
      return false;
    }
    if (role === 'KHACH_HANG') {
      window.location.replace('trang_chu.html');
      return false;
    }
  }

  // 3. Phân quyền trang Admin: Chỉ tài khoản ADMIN được truy cập
  if (isAdminPage && role !== 'ADMIN') {
    if (role === 'CHU_SAN') {
      window.location.replace('trang_chu_san.html');
    } else {
      window.location.replace('trang_chu.html');
    }
    return false;
  }

  // 4. Phân quyền trang Chủ sân: Chỉ tài khoản CHU_SAN được truy cập
  if (isOwnerPage && role !== 'CHU_SAN') {
    if (role === 'ADMIN') {
      window.location.replace('trang_admin.html');
    } else {
      window.location.replace('trang_chu.html');
    }
    return false;
  }

  return true;
}

export function isCustomerOnlyPage(path = window.location.pathname) {
  const p = String(path).toLowerCase();
  return p.includes('lich_dat_cua_toi') ||
         p.includes('dat_lich') ||
         p.includes('ghep_san') ||
         p.includes('xac_nhan_thanh_toan') ||
         p.includes('dat_lich_thanh_cong');
}

export function isOwnerOnlyPage(path = window.location.pathname) {
  const p = String(path).toLowerCase();
  return p.includes('trang_chu_san') || p.includes('ho_so_chu_san');
}

export function isAdminOnlyPage(path = window.location.pathname) {
  const p = String(path).toLowerCase();
  return p.includes('trang_admin') || p.includes('duyet_tai_lieu');
}

export async function request(path, options = {}) {
  const headers = Object.assign({ Accept: 'application/json' }, options.headers || {});
  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
  if (options.body && !isFormData && !Object.keys(headers).some(k => k.toLowerCase() === 'content-type')) {
    headers['Content-Type'] = 'application/json';
  }

  const token = options.skipAuth ? null : getToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const timeoutMs = Number(options.timeoutMs ?? 30000);
  const controller = !options.signal && typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timerId = controller && timeoutMs > 0 ? setTimeout(() => controller.abort(), timeoutMs) : null;

  const fetchOptions = {
    ...options,
    headers,
    credentials: 'include',
    ...(controller ? { signal: controller.signal } : {})
  };
  delete fetchOptions.skipAuth;
  delete fetchOptions.timeoutMs;

  let response;
  try {
    response = await fetch(API_BASE + path, fetchOptions);
  } catch (err) {
    if (err?.name === 'AbortError') {
      const abortErr = new Error('Yêu cầu bị gián đoạn hoặc quá thời gian phản hồi. Vui lòng thử lại.');
      abortErr.isAborted = true;
      throw abortErr;
    }
    throw new Error(`Không kết nối được máy chủ tại ${API_BASE}. Hãy kiểm tra API đang chạy.`);
  } finally {
    if (timerId) clearTimeout(timerId);
  }

  const raw = await response.text();
  let data = null;
  try { data = raw ? JSON.parse(raw) : null; } catch (_) { data = raw; }

  if (!response.ok) {
    let message = data && typeof data === 'object' ? (data.message || '') : '';
    if (!message && data && typeof data === 'object' && data.errors) {
      message = Object.values(data.errors).flat().join(' ');
    }
    if (!message && data && typeof data === 'object' && data.title && data.title !== 'One or more validation errors occurred.') {
      message = data.title;
    }
    const error = new Error(message || `Yêu cầu thất bại (HTTP ${response.status})`);
    error.status = response.status;
    throw error;
  }

  return data;
}

export async function login(email, password, rememberMe = true, role = null) {
  const payload = { email, password, rememberMe };
  if (role) payload.role = role;

  const data = await request('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(payload),
    skipAuth: true
  });

  if (data?.accessToken) {
    clearSession();
    setToken(data.accessToken);
    currentSession.user = {
      userId: data.userId,
      fullName: data.fullName,
      email: data.email,
      role: data.role
    };
    currentSession.roles = [data.role];
    currentSession.verified = true;
    safeStorageSet(USER_KEY, JSON.stringify(currentSession.user));
    persistUserSession(currentSession.user, data.role);
    window.dispatchEvent(new CustomEvent('badmi:auth-changed', { detail: { ...currentSession } }));
  }

  return data;
}

export async function getGoogleConfig() {
  try {
    const data = await request('/api/auth/google-config', { skipAuth: true });
    return data?.clientId || '';
  } catch (_) {
    return '';
  }
}

export async function loginWithGoogle(credentialOrPayload, rememberMe = true) {
  let body;
  if (typeof credentialOrPayload === 'string') {
    body = { credential: credentialOrPayload, rememberMe };
  } else {
    body = { ...credentialOrPayload };
    if (body.rememberMe === undefined) {
      body.rememberMe = rememberMe;
    }
  }

  const data = await request('/api/auth/google', {
    method: 'POST',
    body: JSON.stringify(body),
    skipAuth: true
  });

  if (data?.accessToken) {
    clearSession();
    setToken(data.accessToken);
    currentSession.user = {
      userId: data.userId,
      fullName: data.fullName,
      email: data.email,
      role: data.role
    };
    currentSession.roles = [data.role];
    currentSession.verified = true;
    safeStorageSet(USER_KEY, JSON.stringify(currentSession.user));
    persistUserSession(currentSession.user, data.role);
    window.dispatchEvent(new CustomEvent('badmi:auth-changed', { detail: { ...currentSession } }));
  }

  return data;
}

export async function register(fullNameOrPayload, email, password, role = 'KHACH_HANG', phoneNumber = '', venue = null) {
  let body;
  if (typeof fullNameOrPayload === 'object' && fullNameOrPayload !== null) {
    body = { ...fullNameOrPayload };
    if (body.rememberMe === undefined) body.rememberMe = true;
  } else {
    body = {
      fullName: fullNameOrPayload,
      email,
      password,
      role,
      phoneNumber,
      rememberMe: true,
      venue
    };
  }

  const data = await request('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify(body),
    skipAuth: true
  });

  if (data?.accessToken) {
    clearSession();
    setToken(data.accessToken);
    currentSession.user = {
      userId: data.userId,
      fullName: data.fullName,
      email: data.email,
      role: data.role,
      hasPassword: true
    };
    currentSession.roles = [data.role];
    currentSession.verified = true;
    safeStorageSet(USER_KEY, JSON.stringify(currentSession.user));
    persistUserSession(currentSession.user, data.role);
    window.dispatchEvent(new CustomEvent('badmi:auth-changed', { detail: { ...currentSession } }));
  }

  return data;
}

export async function verifyRegistrationOtp(email, otp, rememberMe = true) {
  const data = await request('/api/auth/register/verify-otp', {
    method: 'POST',
    body: JSON.stringify({ email, otp, rememberMe }),
    skipAuth: true
  });

  if (data?.accessToken) {
    clearSession();
    setToken(data.accessToken);
    currentSession.user = {
      userId: data.userId,
      fullName: data.fullName,
      email: data.email,
      role: data.role,
      hasPassword: true
    };
    currentSession.roles = [data.role];
    currentSession.verified = true;
    safeStorageSet(USER_KEY, JSON.stringify(currentSession.user));
    persistUserSession(currentSession.user, data.role);
    window.dispatchEvent(new CustomEvent('badmi:auth-changed', { detail: { ...currentSession } }));
  }

  return data;
}

export async function resendRegistrationOtp(email) {
  return await request('/api/auth/register/resend-otp', {
    method: 'POST',
    body: JSON.stringify({ email }),
    skipAuth: true
  });
}

export async function getProfile() {
  try {
    const data = await request('/api/auth/me');
    const profile = data?.data || {};
    currentSession.user = {
      userId: data.userId ?? profile.userId ?? profile.id,
      fullName: data.fullName ?? profile.fullName,
      email: data.email ?? profile.email,
      role: data.role ?? profile.role,
      phoneNumber: profile.phoneNumber ?? data.phoneNumber ?? '',
      avatarUrl: profile.avatarUrl ?? data.avatarUrl ?? null,
      skillLevel: profile.level ?? data.skillLevel ?? null,
      hasPassword: data.hasPassword ?? profile.hasPassword ?? true,
      isGoogleLinked: data.isGoogleLinked ?? profile.isGoogleLinked ?? false
    };
    currentSession.roles = data.roles || data.data?.roles || [currentSession.user.role];
    currentSession.verified = true;
    safeStorageSet(USER_KEY, JSON.stringify(currentSession.user));
    persistUserSession(currentSession.user, currentSession.user.role);
    window.dispatchEvent(new CustomEvent('badmi:auth-changed', { detail: { ...currentSession } }));
    return currentSession;
  } catch (err) {
    if (err.status === 401 || err.status === 403 || err.status === 423) {
      clearSession();
      return null;
    }
    // Preserve credentials during a temporary SQL/network outage; expose the actual error.
    throw err;
  }
}

export async function logout() {
  try {
    await request('/api/auth/logout', { method: 'POST' });
  } catch (_) {
    // Ignore error on logout endpoint
  } finally {
    clearSession();
  }
}

export async function changePassword(oldPassword, newPassword, confirmPassword) {
  const data = await request('/api/auth/change-password', {
    method: 'POST',
    body: JSON.stringify({ oldPassword, newPassword, confirmPassword })
  });
  if (data?.accessToken) {
    setToken(data.accessToken);
  }
  return data;
}

export async function forgotPassword(email) {
  return await request('/api/auth/forgot-password', {
    method: 'POST',
    body: JSON.stringify({ email }),
    skipAuth: true
  });
}

export async function resetPassword(email, otp, newPassword, confirmPassword) {
  return await request('/api/auth/reset-password', {
    method: 'POST',
    body: JSON.stringify({ email, otp, newPassword, confirmPassword }),
    skipAuth: true
  });
}

export function getCurrentUser() {
  return currentSession.user;
}

export function updateCurrentSessionUser(updates = {}) {
  if (currentSession && currentSession.user) {
    currentSession.user = { ...currentSession.user, ...updates };
    safeStorageSet(USER_KEY, JSON.stringify(currentSession.user), true);
    persistUserSession(currentSession.user, currentSession.user.role);
    window.dispatchEvent(new CustomEvent('badmi:auth-changed', { detail: { ...currentSession } }));
  }
}

export function hasRole(role) {
  if (!currentSession.verified) return false;
  return currentSession.roles.includes(String(role).toUpperCase());
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (!event.key || event.key === TOKEN_KEY || event.key === USER_KEY || event.key === 'badmibook_role') {
      window.location.reload();
    }
  });
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) {
      window.location.reload();
    }
  });
}
