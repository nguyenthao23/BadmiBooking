import { request } from '../services/auth.js';

// DOM elements
const formSend = document.getElementById('send');
const formReset = document.getElementById('reset');
const emailInput = document.getElementById('email');
const otpInput = document.getElementById('otp');
const newPwInput = document.getElementById('new-password');
const confirmPwInput = document.getElementById('confirm-password');
const btnSendOtp = document.getElementById('btn-send-otp');
const btnReset = document.getElementById('btn-reset');
const statusEl = document.getElementById('status');

// Modals
const errorModal = document.getElementById('otp-error-modal');
const errorModalText = document.getElementById('otp-error-text');
const btnCloseErrorModal = document.getElementById('btn-close-error-modal');
const btnResendNewOtp = document.getElementById('btn-resend-new-otp');

const successModal = document.getElementById('success-modal');
const redirectCountdownEl = document.getElementById('redirect-countdown');

let resendTimer = null;
let resendSeconds = 0;

// Pre-fill email from query param if available
try {
  const urlParams = new URLSearchParams(window.location.search);
  const paramEmail = urlParams.get('email');
  if (paramEmail && emailInput) {
    emailInput.value = paramEmail.trim();
  }
} catch (_) {}

// Status message helper
function showStatus(message, type = 'info') {
  if (!statusEl) return;
  statusEl.className = `status active status--${type}`;
  statusEl.textContent = message;
}

function clearStatus() {
  if (!statusEl) return;
  statusEl.className = 'status';
  statusEl.textContent = '';
}

// Modal open/close helpers
function openModal(modal) {
  if (modal) modal.classList.add('active');
}

function closeModal(modal) {
  if (modal) modal.classList.remove('active');
}

// Close error modal on outside click
if (errorModal) {
  errorModal.addEventListener('click', (e) => {
    if (e.target === errorModal) closeModal(errorModal);
  });
}

// Password toggle view/hide
document.querySelectorAll('.pw-toggle').forEach((btn) => {
  btn.addEventListener('click', () => {
    const targetId = btn.getAttribute('data-target');
    const input = document.getElementById(targetId);
    if (!input) return;
    const isPw = input.type === 'password';
    input.type = isPw ? 'text' : 'password';
    btn.innerHTML = isPw
      ? `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24M1 1l22 22"/></svg>`
      : `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>`;
  });
});

// Resend countdown handler
function startResendCountdown(duration = 60) {
  if (resendTimer) clearInterval(resendTimer);
  resendSeconds = duration;
  btnSendOtp.disabled = true;
  btnSendOtp.textContent = `Gửi lại mã (${resendSeconds}s)`;

  resendTimer = setInterval(() => {
    resendSeconds -= 1;
    if (resendSeconds <= 0) {
      clearInterval(resendTimer);
      btnSendOtp.disabled = false;
      btnSendOtp.textContent = 'Gửi lại mã khôi phục';
    } else {
      btnSendOtp.textContent = `Gửi lại mã (${resendSeconds}s)`;
    }
  }, 1000);
}

// 1. Send OTP to Gmail
async function handleSendOtp() {
  const email = emailInput.value.trim();
  if (!email) {
    showStatus('Vui lòng nhập địa chỉ email.', 'error');
    emailInput.focus();
    return;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    showStatus('Địa chỉ email không đúng định dạng.', 'error');
    emailInput.focus();
    return;
  }

  btnSendOtp.disabled = true;
  const originalText = btnSendOtp.textContent;
  btnSendOtp.textContent = 'Đang gửi mã...';
  clearStatus();

  try {
    const res = await request('/api/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email }),
      skipAuth: true
    });

    showStatus(
      res.message || 'Mã xác thực 6 chữ số đã được gửi về Gmail của bạn. Vui lòng kiểm tra hộp thư đến (hoặc thư rác).',
      'success'
    );
    startResendCountdown(60);
    otpInput.focus();
  } catch (err) {
    btnSendOtp.disabled = false;
    btnSendOtp.textContent = originalText;
    showStatus(err.message || 'Không thể gửi mã khôi phục. Vui lòng thử lại.', 'error');
  }
}

formSend.addEventListener('submit', async (e) => {
  e.preventDefault();
  await handleSendOtp();
});

// 2. Submit Reset Password
formReset.addEventListener('submit', async (e) => {
  e.preventDefault();

  const email = emailInput.value.trim();
  if (!email) {
    showStatus('Vui lòng nhập email ở Bước 1 trước khi đặt lại mật khẩu.', 'error');
    emailInput.focus();
    return;
  }

  const otp = otpInput.value.trim();
  if (!otp || otp.length !== 6 || !/^\d{6}$/.test(otp)) {
    showStatus('Mã OTP phải gồm chính xác 6 chữ số.', 'error');
    otpInput.focus();
    return;
  }

  const newPassword = newPwInput.value;
  const confirmPassword = confirmPwInput.value;

  if (newPassword.length < 8 || newPassword.length > 128 || !newPassword.trim()) {
    showStatus('Mật khẩu mới phải từ 8 đến 128 ký tự và không được chỉ chứa khoảng trắng.', 'error');
    newPwInput.focus();
    return;
  }

  if (newPassword !== confirmPassword) {
    showStatus('Mật khẩu xác nhận không khớp. Vui lòng kiểm tra lại.', 'error');
    confirmPwInput.focus();
    return;
  }

  btnReset.disabled = true;
  btnReset.textContent = 'Đang đặt lại mật khẩu...';
  clearStatus();

  try {
    const res = await request('/api/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({
        email,
        otp,
        newPassword,
        confirmPassword
      }),
      skipAuth: true
    });

    // Case 1: Đúng OTP -> Đổi mật khẩu thành công, chuyển hướng về trang đăng nhập
    btnReset.textContent = 'Đặt lại mật khẩu thành công!';
    openModal(successModal);

    let redirectSec = 2;
    if (redirectCountdownEl) redirectCountdownEl.textContent = redirectSec;

    const interval = setInterval(() => {
      redirectSec -= 1;
      if (redirectCountdownEl) redirectCountdownEl.textContent = Math.max(0, redirectSec);
      if (redirectSec <= 0) {
        clearInterval(interval);
        window.location.href = 'dang_nhap.html';
      }
    }, 1000);

  } catch (err) {
    btnReset.disabled = false;
    btnReset.textContent = 'Đặt lại mật khẩu';

    // Case 2: Sai OTP -> Hiện popup thông báo, cho gửi lại OTP khác
    const errorMsg = err.message || 'Mã OTP không hợp lệ, đã dùng, quá số lần thử hoặc đã hết hạn.';
    if (errorModalText) {
      errorModalText.textContent = `${errorMsg} Bạn có muốn nhận mã OTP mới qua email không?`;
    }
    openModal(errorModal);
  }
});

// Close error modal button
if (btnCloseErrorModal) {
  btnCloseErrorModal.addEventListener('click', () => {
    closeModal(errorModal);
    otpInput.select();
    otpInput.focus();
  });
}

// Resend new OTP button in error popup
if (btnResendNewOtp) {
  btnResendNewOtp.addEventListener('click', async () => {
    closeModal(errorModal);
    otpInput.value = '';
    await handleSendOtp();
  });
}
