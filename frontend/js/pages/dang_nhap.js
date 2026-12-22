/* Authentication Page Logic */

import {
  login,
  register,
  verifyRegistrationOtp,
  resendRegistrationOtp,
  getCurrentUser,
  getProfile,
  request,
  getGoogleConfig,
  loginWithGoogle
} from '../services/auth.js';
import { showToast } from '../components/toast.js';
import { escapeHtml } from '../utils/format.js';

document.addEventListener('DOMContentLoaded', () => {
  const tabLogin    = document.getElementById('tab-login');
  const tabRegister = document.getElementById('tab-register');
  const formLogin   = document.getElementById('form-login');
  const formRegister = document.getElementById('form-register');

  const panelTitle = document.getElementById('form-panel-title');
  const panelSub   = document.getElementById('form-panel-sub');

  let currentRegisterRole = 'KHACH_HANG';
  let pendingOtpEmail = '';
  let otpCooldownTimer = null;
  let otpCooldownRemaining = 0;

  // Check if user is already logged in
  (async () => {
    try {
      const session = await getProfile();
      if (session?.user) {
        redirectUser(session.user.role);
      }
    } catch (_) {}
  })();

  // ── Switch tabs ──
  function setTab(tab) {
    if (tab === 'register') {
      tabRegister.classList.add('active');
      tabRegister.setAttribute('aria-selected', 'true');
      tabLogin.classList.remove('active');
      tabLogin.setAttribute('aria-selected', 'false');
      formRegister.classList.remove('hidden');
      formLogin.classList.add('hidden');
      if (panelTitle) panelTitle.textContent = 'Tạo tài khoản mới';
      if (panelSub)   panelSub.textContent   = 'Đăng ký để tiếp tục sử dụng Badmi Booking.';
      window.location.hash = 'register';
    } else {
      tabLogin.classList.add('active');
      tabLogin.setAttribute('aria-selected', 'true');
      tabRegister.classList.remove('active');
      tabRegister.setAttribute('aria-selected', 'false');
      formLogin.classList.remove('hidden');
      formRegister.classList.add('hidden');
      if (panelTitle) panelTitle.textContent = 'Chào mừng trở lại!';
      if (panelSub)   panelSub.textContent   = 'Đăng nhập để tiếp tục sử dụng Badmi Booking.';
      window.location.hash = '';
    }
  }

  tabLogin.addEventListener('click', () => setTab('login'));
  tabRegister.addEventListener('click', () => setTab('register'));

  if (window.location.hash === '#register') {
    setTab('register');
  }

  // ── Elements for Owner and Customer Registration ──
  const ownerFields = document.getElementById('owner-fields');
  const venueAreaSelect = document.getElementById('reg-venue-area');
  const venueAddrInput = document.getElementById('reg-venue-address');
  const previewWrap = document.getElementById('venue-address-preview-wrap');
  const previewText = document.getElementById('venue-address-preview-text');

  const inputRegIdentifier = document.getElementById('reg-identifier');
  const inputRegVenuePhone = document.getElementById('reg-venue-phone');

  function updateAddressPreview() {
    if (!venueAddrInput || !venueAreaSelect || !previewWrap || !previewText) return;
    const rawAddr = venueAddrInput.value.trim();
    const areaText = venueAreaSelect.options[venueAreaSelect.selectedIndex]?.text?.trim() || '';
    const hasArea = areaText && !areaText.includes('Chọn xã') && !areaText.includes('Chọn khu vực');

    if (!rawAddr && !hasArea) {
      previewWrap.classList.add('hidden');
      return;
    }

    let full = rawAddr;
    if (hasArea) {
      if (!full) {
        full = `${areaText}, TP. Đà Nẵng`;
      } else {
        if (!full.toLowerCase().includes(areaText.toLowerCase())) {
          full = `${full}, ${areaText}`;
        }
        if (!full.toLowerCase().includes('đà nẵng') && !full.toLowerCase().includes('da nang')) {
          full = `${full}, TP. Đà Nẵng`;
        }
      }
    } else if (full) {
      if (!full.toLowerCase().includes('đà nẵng') && !full.toLowerCase().includes('da nang')) {
        full = `${full}, TP. Đà Nẵng`;
      }
    }

    previewText.textContent = full;
    previewWrap.classList.remove('hidden');
  }

  venueAddrInput?.addEventListener('input', updateAddressPreview);
  venueAreaSelect?.addEventListener('change', updateAddressPreview);

  request('/api/areas', { skipAuth: true }).then(areas => {
    if (!venueAreaSelect || !Array.isArray(areas)) return;
    for (const area of areas) {
      const option = document.createElement('option');
      option.value = String(area.id ?? area.MaKhuVuc);
      option.textContent = area.name ?? area.TenKhuVuc;
      venueAreaSelect.append(option);
    }
  }).catch(() => {
    const note = document.getElementById('owner-note-text');
    if (note) {
      note.textContent = 'Không tải được danh sách khu vực. Kiểm tra kết nối API trước khi đăng ký chủ sân.';
      note.style.color = '#ef4444';
    }
  });

  // ── Sync UI with Role Selection ──
  function syncRegistrationUI() {
    clearRegisterErrors();
    const isOwner = currentRegisterRole === 'CHU_SAN';

    if (isOwner) {
      // Chủ sân: Bắt buộc điền thông tin cơ sở sân
      if (ownerFields) {
        ownerFields.hidden = false;
        ownerFields.classList.remove('hidden');
        ownerFields.querySelectorAll('input, select').forEach(field => {
          field.required = true;
        });
      }
    } else {
      // Khách hàng: Không yêu cầu thông tin cơ sở sân
      if (ownerFields) {
        ownerFields.hidden = true;
        ownerFields.classList.add('hidden');
        ownerFields.querySelectorAll('input, select').forEach(field => {
          field.required = false;
        });
      }
    }
  }

  // ── Register role selector ──
  const regRolePills = document.querySelectorAll('#register-role-selector .role-pill');
  regRolePills.forEach(pill => {
    pill.addEventListener('click', () => {
      regRolePills.forEach(p => p.classList.remove('active'));
      pill.classList.add('active');
      currentRegisterRole = pill.dataset.role;
      syncRegistrationUI();
    });
  });

  // Initial sync
  syncRegistrationUI();

  // ── Forgot password ──
  const linkForgot = document.getElementById('link-forgot');
  if (linkForgot) {
    linkForgot.addEventListener('click', (e) => {
      e.preventDefault();
      const currentEmail = document.getElementById('login-username')?.value?.trim();
      const targetUrl = currentEmail
        ? `khoi_phuc_mat_khau.html?email=${encodeURIComponent(currentEmail)}`
        : 'khoi_phuc_mat_khau.html';
      window.location.href = targetUrl;
    });
  }

  // ── Google Fast Sign-in Flow (Chỉ dành cho Khách hàng) ──
  const btnGoogleLogin = document.getElementById('btn-google-login');

  let googleClientId = '';
  let googleTokenClient = null;

  function createGoogleTokenClient(clientId) {
    if (!window.google?.accounts?.oauth2 || !clientId) return null;
    try {
      return window.google.accounts.oauth2.initTokenClient({
        client_id: clientId,
        scope: 'openid email profile https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/userinfo.profile',
        callback: async (tokenResponse) => {
          if (tokenResponse.error) {
            if (tokenResponse.error === 'popup_closed_by_user') {
              showToast('Đã đóng hộp thoại đăng nhập Google.', 'info');
            } else {
              const desc = tokenResponse.error_description || tokenResponse.error;
              showToast(`Đăng nhập Google không thành công: ${desc}`, 'error');
            }
            return;
          }
          try {
            showToast('Đang xác thực với tài khoản Google...', 'info');
            const remember = document.getElementById('remember-login')?.checked ?? true;
            // Luồng 3: Google Sign-in CHỈ dành cho khách hàng
            const res = await loginWithGoogle({
              accessToken: tokenResponse.access_token,
              role: 'KHACH_HANG',
              rememberMe: remember
            });
            showToast(res.message || 'Đăng nhập Google thành công!', 'success');
            setTimeout(() => redirectUser(res.role), 500);
          } catch (err) {
            console.error('Lỗi xác thực đăng nhập Google:', err);
            const msg = err.message || 'Đăng nhập Google thất bại.';
            showToast(msg, 'error');
          }
        },
        error_callback: (err) => {
          console.warn('Google Identity Services error:', err);
          const msg = err?.message || err?.type || 'Không thể mở cửa sổ xác thực Google.';
          showToast(`Lỗi xác thực Google: ${msg}`, 'error');
        }
      });
    } catch (e) {
      console.warn('Lỗi khởi tạo Google Identity Services:', e);
      return null;
    }
  }

  async function initGoogleAuth() {
    googleClientId = await getGoogleConfig();

    if (googleClientId) {
      const checkGisInterval = setInterval(() => {
        if (window.google?.accounts?.oauth2) {
          clearInterval(checkGisInterval);
          googleTokenClient = createGoogleTokenClient(googleClientId);
        }
      }, 300);

      setTimeout(() => clearInterval(checkGisInterval), 15000);
    }
  }

  initGoogleAuth();

  function handleGoogleBtnClick() {
    if (!googleClientId) {
      showToast('Tính năng đăng nhập Google cần cấu hình Google Client ID trong backend/appsettings.json.', 'error');
      return;
    }
    if (!googleTokenClient) {
      if (window.google?.accounts?.oauth2) {
        googleTokenClient = createGoogleTokenClient(googleClientId);
      }
    }
    if (!googleTokenClient) {
      showToast('Đang tải dịch vụ xác thực Google, vui lòng thử lại sau giây lát...', 'info');
      return;
    }
    googleTokenClient.requestAccessToken({ prompt: 'select_account' });
  }

  btnGoogleLogin?.addEventListener('click', handleGoogleBtnClick);

  // ── Luồng Đăng nhập truyền thống (Email + Mật khẩu) ──
  formLogin.addEventListener('submit', async (e) => {
    e.preventDefault();
    const username   = document.getElementById('login-username').value.trim();
    const password   = document.getElementById('login-password').value;
    const rememberMe = document.getElementById('remember-login').checked;
    const btnSubmit  = document.getElementById('btn-login-submit');

    if (!username || !password) {
      showToast('Vui lòng điền đầy đủ email và mật khẩu.', 'error');
      return;
    }

    try {
      btnSubmit.disabled = true;
      btnSubmit.innerHTML = '<span>Đang đăng nhập...</span>';

      const res = await login(username, password, rememberMe);
      showToast('Đăng nhập thành công!', 'success');
      setTimeout(() => redirectUser(res.role), 500);
    } catch (err) {
      const errMsg = err.message || '';

      // Trường hợp tài khoản chỉ mới liên kết Google (chưa có mật khẩu nội bộ)
      if (errMsg.includes('chưa có mật khẩu nội bộ') || errMsg.includes('GOOGLE_ACCOUNT_NO_PASSWORD') || errMsg.includes('Đăng nhập nhanh với Google')) {
        showToast(errMsg, 'warning');
        if (btnGoogleLogin) {
          btnGoogleLogin.classList.remove('pulse-highlight');
          void btnGoogleLogin.offsetWidth; // trigger reflow
          btnGoogleLogin.classList.add('pulse-highlight');
          setTimeout(() => btnGoogleLogin.classList.remove('pulse-highlight'), 3600);
        }
      } else {
        showToast(errMsg || 'Email hoặc mật khẩu không chính xác.', 'error');
      }
      btnSubmit.disabled = false;
      btnSubmit.innerHTML = '<span>Đăng nhập</span><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M12 5l7 7-7 7"/></svg>';
    }
  });

  // ── Register field error helpers ──
  function clearRegisterErrors() {
    formRegister.querySelectorAll('.auth-input').forEach(input => input.classList.remove('is-error'));
    formRegister.querySelectorAll('.auth-field-error').forEach(err => {
      err.textContent = '';
      err.classList.remove('visible');
    });
  }

  function setRegisterFieldError(inputId, errorId, message) {
    const input = document.getElementById(inputId);
    const errEl = document.getElementById(errorId);
    if (input) {
      input.classList.add('is-error');
      input.focus();
    }
    if (errEl) {
      errEl.textContent = message;
      errEl.classList.add('visible');
    }
    showToast(message, 'error');
  }

  // Clear field errors as soon as user types/modifies
  formRegister.querySelectorAll('.auth-input').forEach(input => {
    input.addEventListener('input', () => {
      input.classList.remove('is-error');
      const errEl = document.getElementById(`err-${input.id}`);
      if (errEl) {
        errEl.textContent = '';
        errEl.classList.remove('visible');
      }
    });
  });

  inputRegVenuePhone?.addEventListener('input', (e) => {
    e.target.value = e.target.value.replace(/[^0-9+\s-]/g, '');
  });

  // ── OTP Modal Setup ──
  const regOtpModal = document.getElementById('reg-otp-modal');
  const formRegOtp = document.getElementById('form-reg-otp');
  const inputRegOtp = document.getElementById('reg-otp-code');
  const errRegOtp = document.getElementById('err-reg-otp');
  const btnVerifyRegOtp = document.getElementById('btn-verify-reg-otp');
  const btnCancelRegOtp = document.getElementById('btn-cancel-reg-otp');
  const btnResendRegOtp = document.getElementById('btn-resend-reg-otp');
  const lblRegOtpTargetEmail = document.getElementById('reg-otp-target-email');
  const lblRegOtpDesc = document.getElementById('reg-otp-desc');

  function startOtpCooldown(seconds = 60) {
    otpCooldownRemaining = seconds;
    if (otpCooldownTimer) clearInterval(otpCooldownTimer);
    if (btnResendRegOtp) {
      btnResendRegOtp.disabled = true;
      btnResendRegOtp.style.opacity = '0.5';
      btnResendRegOtp.style.cursor = 'not-allowed';
      btnResendRegOtp.textContent = `Gửi lại mã (${otpCooldownRemaining}s)`;
    }

    otpCooldownTimer = setInterval(() => {
      otpCooldownRemaining--;
      if (otpCooldownRemaining <= 0) {
        clearInterval(otpCooldownTimer);
        otpCooldownTimer = null;
        if (btnResendRegOtp) {
          btnResendRegOtp.disabled = false;
          btnResendRegOtp.style.opacity = '1';
          btnResendRegOtp.style.cursor = 'pointer';
          btnResendRegOtp.textContent = 'Gửi lại mã';
        }
      } else if (btnResendRegOtp) {
        btnResendRegOtp.textContent = `Gửi lại mã (${otpCooldownRemaining}s)`;
      }
    }, 1000);
  }

  function resetRegOtpSubmitButton() {
    if (btnVerifyRegOtp) {
      btnVerifyRegOtp.disabled = false;
      btnVerifyRegOtp.innerHTML = '<span>Xác nhận &amp; Đăng nhập</span>';
    }
  }

  function openRegOtpModal(email, registrationType, message) {
    pendingOtpEmail = email;
    const safeEmail = escapeHtml(email);
    if (lblRegOtpTargetEmail) lblRegOtpTargetEmail.textContent = email;
    if (inputRegOtp) inputRegOtp.value = '';
    if (errRegOtp) {
      errRegOtp.textContent = '';
      errRegOtp.classList.remove('visible');
    }
    resetRegOtpSubmitButton();

    if (lblRegOtpDesc) {
      if (registrationType === 'LINK_GOOGLE_ACCOUNT') {
        lblRegOtpDesc.innerHTML = `Email này đã liên kết với tài khoản Google.<br>Hệ thống đã gửi mã OTP gồm 6 số tới Gmail:<br><strong style="color: #0284c7;">${safeEmail}</strong><br><small style="color: #64748b;">(Nhập OTP để xác thực chính chủ và hoàn tất thiết lập mật khẩu)</small>`;
      } else {
        lblRegOtpDesc.innerHTML = `Mã xác thực gồm 6 số đã được gửi tới Gmail:<br><strong style="color: #0284c7;">${safeEmail}</strong>`;
      }
    }

    startOtpCooldown(60);

    if (regOtpModal) {
      if (typeof regOtpModal.showModal === 'function') {
        if (!regOtpModal.open) regOtpModal.showModal();
      } else {
        regOtpModal.setAttribute('open', '');
      }
      setTimeout(() => inputRegOtp?.focus(), 100);
    }
  }

  regOtpModal?.addEventListener('cancel', () => {
    resetRegOtpSubmitButton();
  });

  btnCancelRegOtp?.addEventListener('click', () => {
    resetRegOtpSubmitButton();
    if (regOtpModal) {
      if (typeof regOtpModal.close === 'function') {
        if (regOtpModal.open) regOtpModal.close();
      } else {
        regOtpModal.removeAttribute('open');
      }
    }
  });

  btnResendRegOtp?.addEventListener('click', async () => {
    if (otpCooldownRemaining > 0 || !pendingOtpEmail) return;
    try {
      btnResendRegOtp.disabled = true;
      btnResendRegOtp.textContent = 'Đang gửi...';
      const res = await resendRegistrationOtp(pendingOtpEmail);
      showToast(res.message || 'Đã gửi lại mã OTP mới tới Gmail của bạn.', 'info');
      startOtpCooldown(60);
    } catch (err) {
      showToast(err.message || 'Không thể gửi lại mã OTP. Vui lòng thử lại sau.', 'error');
      btnResendRegOtp.disabled = false;
      btnResendRegOtp.textContent = 'Gửi lại mã';
    }
  });

  formRegOtp?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const otp = inputRegOtp?.value.trim() || '';
    if (!otp || otp.length !== 6 || !/^[0-9]{6}$/.test(otp)) {
      if (errRegOtp) {
        errRegOtp.textContent = 'Mã OTP phải gồm 6 chữ số.';
        errRegOtp.classList.add('visible');
      }
      inputRegOtp?.focus();
      return;
    }

    try {
      btnVerifyRegOtp.disabled = true;
      btnVerifyRegOtp.innerHTML = '<span>Đang xác nhận...</span>';
      if (errRegOtp) {
        errRegOtp.textContent = '';
        errRegOtp.classList.remove('visible');
      }

      const res = await verifyRegistrationOtp(pendingOtpEmail, otp, true);

      if (regOtpModal) {
        if (typeof regOtpModal.close === 'function') {
          regOtpModal.close();
        } else {
          regOtpModal.removeAttribute('open');
        }
      }

      showToast(res.message || 'Xác thực OTP thành công! Đang đăng nhập...', 'success');
      setTimeout(() => redirectUser(res.role), 500);
    } catch (err) {
      const msg = err.message || 'Mã OTP không chính xác hoặc đã hết hạn.';
      if (errRegOtp) {
        errRegOtp.textContent = msg;
        errRegOtp.classList.add('visible');
      }
      showToast(msg, 'error');
      btnVerifyRegOtp.disabled = false;
      btnVerifyRegOtp.innerHTML = '<span>Xác nhận &amp; Đăng nhập</span>';
      inputRegOtp?.focus();
    }
  });

  // ── Register Form Submit (Chỉ 1 ô duy nhất cho Gmail / Số điện thoại) ──
  formRegister.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearRegisterErrors();

    const rawFullName    = document.getElementById('reg-name')?.value || '';
    const fullName       = rawFullName.trim().replace(/\s+/g, ' ');
    const rawIdentifier = inputRegIdentifier?.value?.trim() || '';
    const password       = document.getElementById('reg-password')?.value || '';
    const repassword     = document.getElementById('reg-repassword')?.value || '';
    const btnSubmit      = document.getElementById('btn-register-submit');
    const originalBtnContent = btnSubmit.innerHTML;

    // 1. Kiểm tra Họ và tên
    if (!fullName) {
      setRegisterFieldError('reg-name', 'err-reg-name', 'Vui lòng nhập họ và tên.');
      return;
    }
    if (fullName.length < 2 || fullName.length > 120) {
      setRegisterFieldError('reg-name', 'err-reg-name', 'Họ và tên phải có từ 2 đến 120 ký tự.');
      return;
    }
    if (/[<>]/.test(fullName)) {
      setRegisterFieldError('reg-name', 'err-reg-name', 'Họ và tên chứa ký tự không hợp lệ.');
      return;
    }

    // 2. Kiểm tra địa chỉ Gmail đăng ký
    if (!rawIdentifier) {
      setRegisterFieldError('reg-identifier', 'err-reg-identifier', 'Vui lòng nhập địa chỉ Gmail.');
      return;
    }

    const cleanEmail = rawIdentifier.trim().toLowerCase();
    const GMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@gmail\.com$/;
    if (!GMAIL_REGEX.test(cleanEmail)) {
      setRegisterFieldError('reg-identifier', 'err-reg-identifier', 'Hệ thống chỉ hỗ trợ đăng ký tài khoản bằng Gmail có đuôi @gmail.com (ví dụ: yourname@gmail.com).');
      return;
    }
    const email = cleanEmail;
    let phone = null;

    // 3. Kiểm tra Mật khẩu & Nhập lại mật khẩu
    if (!password) {
      setRegisterFieldError('reg-password', 'err-reg-password', 'Vui lòng nhập mật khẩu.');
      return;
    }
    if (password.trim().length < 8) {
      setRegisterFieldError('reg-password', 'err-reg-password', 'Mật khẩu cần tối thiểu 8 ký tự và không được chỉ chứa khoảng trắng.');
      return;
    }
    if (password.length > 128) {
      setRegisterFieldError('reg-password', 'err-reg-password', 'Mật khẩu không được vượt quá 128 ký tự.');
      return;
    }
    if (!repassword) {
      setRegisterFieldError('reg-repassword', 'err-reg-repassword', 'Vui lòng nhập lại mật khẩu xác nhận.');
      return;
    }
    if (password !== repassword) {
      setRegisterFieldError('reg-repassword', 'err-reg-repassword', 'Mật khẩu nhập lại không khớp với mật khẩu đã nhập.');
      return;
    }

    // 4. Kiểm tra thông tin bổ sung cho Chủ sân
    const isOwner = currentRegisterRole === 'CHU_SAN';
    let venue = null;

    if (isOwner) {
      const venueName = document.getElementById('reg-venue-name')?.value.trim();
      const venueArea = document.getElementById('reg-venue-area')?.value;
      const venueAddress = document.getElementById('reg-venue-address')?.value.trim();
      const rawVenuePhone = inputRegVenuePhone?.value?.trim() || phone || '';

      if (!venueName || venueName.length < 2 || venueName.length > 180) {
        setRegisterFieldError('reg-venue-name', 'err-reg-venue-name', 'Tên cơ sở phải từ 2 đến 180 ký tự.');
        return;
      }

      let cleanVenuePhone = rawVenuePhone.replace(/[\s().-]/g, '');
      if (cleanVenuePhone.startsWith('+84')) cleanVenuePhone = '0' + cleanVenuePhone.slice(3);
      else if (cleanVenuePhone.startsWith('84') && cleanVenuePhone.length === 11) cleanVenuePhone = '0' + cleanVenuePhone.slice(2);
      const VN_PHONE_REGEX = /^0(3|5|7|8|9)[0-9]{8}$/;

      if (!cleanVenuePhone || !VN_PHONE_REGEX.test(cleanVenuePhone)) {
        setRegisterFieldError('reg-venue-phone', 'err-reg-venue-phone', 'Số điện thoại liên hệ cơ sở phải là số di động 10 chữ số tại Việt Nam.');
        return;
      }

      if (!venueArea || Number(venueArea) <= 0) {
        setRegisterFieldError('reg-venue-area', 'err-reg-venue-area', 'Vui lòng chọn khu vực (Xã / Phường) của cơ sở.');
        return;
      }
      if (!venueAddress) {
        setRegisterFieldError('reg-venue-address', 'err-reg-venue-address', 'Vui lòng nhập địa chỉ cụ thể của cơ sở.');
        return;
      }
      if (venueAddress.length > 300) {
        setRegisterFieldError('reg-venue-address', 'err-reg-venue-address', 'Địa chỉ cụ thể không được vượt quá 300 ký tự.');
        return;
      }

      const venueAreaId = Number(venueArea);
      const areaSelectEl = document.getElementById('reg-venue-area');
      const areaText = areaSelectEl?.options[areaSelectEl.selectedIndex]?.text?.trim() || '';
      const cleanArea = (areaText && !areaText.includes('Chọn xã') && !areaText.includes('Chọn khu vực')) ? areaText : '';

      let fullAddress = venueAddress;
      if (cleanArea) {
        if (!fullAddress) {
          fullAddress = `${cleanArea}, TP. Đà Nẵng`;
        } else {
          if (!fullAddress.toLowerCase().includes(cleanArea.toLowerCase())) {
            fullAddress = `${fullAddress}, ${cleanArea}`;
          }
          if (!fullAddress.toLowerCase().includes('đà nẵng') && !fullAddress.toLowerCase().includes('da nang')) {
            fullAddress = `${fullAddress}, TP. Đà Nẵng`;
          }
        }
      } else if (fullAddress) {
        if (!fullAddress.toLowerCase().includes('đà nẵng') && !fullAddress.toLowerCase().includes('da nang')) {
          fullAddress = `${fullAddress}, TP. Đà Nẵng`;
        }
      }

      venue = {
        name: venueName,
        areaId: venueAreaId,
        address: fullAddress,
        phoneNumber: cleanVenuePhone
      };

      if (!phone) {
        phone = cleanVenuePhone;
      }
    }

    try {
      btnSubmit.disabled = true;
      btnSubmit.innerHTML = '<span>Đang xử lý đăng ký...</span>';

      const payload = {
        fullName,
        email,
        password,
        role: currentRegisterRole,
        phoneNumber: phone,
        rememberMe: true,
        venue
      };

      const res = await register(payload);

      // Đăng ký bằng Gmail: Xác thực OTP
      if (res?.requiresOtp) {
        showToast(res.message || 'Mã xác thực OTP đã được gửi tới Gmail của bạn.', 'info');
        openRegOtpModal(res.email || email, res.registrationType, res.message);
        btnSubmit.disabled = false;
        btnSubmit.innerHTML = originalBtnContent;
        return;
      }

      showToast(res?.message || 'Tạo tài khoản thành công!', 'success');
      setTimeout(() => redirectUser(res.role), 500);

    } catch (err) {
      const msg = err.message || 'Đăng ký thất bại. Vui lòng thử lại.';
      btnSubmit.disabled = false;
      btnSubmit.innerHTML = originalBtnContent;

      // Xử lý các trường hợp tài khoản đã tồn tại -> Báo lỗi rõ ràng và chuyển sang Đăng nhập
      if (
        msg.includes('đã có mật khẩu nội bộ') ||
        msg.includes('đã được đăng ký') ||
        msg.includes('ACCOUNT_EXISTS_WITH_PASSWORD') ||
        msg.includes('đã được sử dụng') ||
        msg.includes('Google')
      ) {
        showToast(msg, 'warning');
        setRegisterFieldError('reg-identifier', 'err-reg-identifier', msg);

        setTimeout(() => {
          setTab('login');
          const loginUserInput = document.getElementById('login-username');
          if (loginUserInput) {
            loginUserInput.value = rawIdentifier;
            const loginPwInput = document.getElementById('login-password');
            loginPwInput?.focus();
          }
          if (msg.includes('Google') && btnGoogleLogin) {
            btnGoogleLogin.classList.remove('pulse-highlight');
            void btnGoogleLogin.offsetWidth;
            btnGoogleLogin.classList.add('pulse-highlight');
            setTimeout(() => btnGoogleLogin.classList.remove('pulse-highlight'), 3600);
          }
        }, 1500);
        return;
      }

      showToast(msg, 'error');
      setRegisterFieldError('reg-identifier', 'err-reg-identifier', msg);
    }
  });

  function redirectUser(role) {
    const params = new URLSearchParams(window.location.search);
    const redirectUrl = params.get('redirect') || params.get('returnUrl');
    if (redirectUrl && !redirectUrl.startsWith('//') && !redirectUrl.includes('://')) {
      const target = redirectUrl.toLowerCase();
      const isCustomerPage = target.includes('lich_dat_cua_toi') ||
                             target.includes('dat_lich') ||
                             target.includes('ghep_san') ||
                             target.includes('xac_nhan_thanh_toan') ||
                             target.includes('dat_lich_thanh_cong');
      const isOwnerPage = target.includes('trang_chu_san') || target.includes('ho_so_chu_san');
      const isAdminPage = target.includes('trang_admin') || target.includes('duyet_tai_lieu');

      if (role === 'ADMIN' && !isCustomerPage && !isOwnerPage) {
        window.location.href = redirectUrl;
        return;
      }
      if (role === 'CHU_SAN' && !isCustomerPage && !isAdminPage) {
        window.location.href = redirectUrl;
        return;
      }
      if (role === 'KHACH_HANG' && !isOwnerPage && !isAdminPage) {
        window.location.href = redirectUrl;
        return;
      }
    }
    if (role === 'CHU_SAN') {
      window.location.href = 'trang_chu_san.html';
    } else if (role === 'ADMIN') {
      window.location.href = 'trang_admin.html';
    } else {
      window.location.href = 'trang_chu.html';
    }
  }
});
