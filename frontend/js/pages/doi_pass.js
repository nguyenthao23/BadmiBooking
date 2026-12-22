/* Change Password Page Logic - Connected to Real Backend API */

import { getToken, setToken, changePassword, getProfile, enforceRoleAccess } from '../services/auth.js';
import { showToast } from '../components/toast.js';
import { initNav } from '../components/nav.js';

function setupPasswordToggles() {
  document.querySelectorAll('.btn-toggle-pw').forEach(btn => {
    btn.addEventListener('click', () => {
      const targetId = btn.getAttribute('data-target');
      const input = document.getElementById(targetId);
      if (!input) return;

      const isPassword = input.type === 'password';
      input.type = isPassword ? 'text' : 'password';

      btn.innerHTML = isPassword
        ? `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path><line x1="1" y1="1" x2="23" y2="23"></line></svg>`
        : `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>`;
    });
  });
}

async function initChangePassword() {
  // 1. Initialize navigation header
  await initNav().catch(() => {});

  // 2. Setup password eye toggles
  setupPasswordToggles();

  // 3. Check login status via getProfile()
  const session = await getProfile().catch(() => null);
  const user = session?.user;
  if (!user) {
    showToast('Vui lòng đăng nhập trước.', 'info');
    setTimeout(() => {
      window.location.href = 'dang_nhap.html';
    }, 500);
    return;
  }

  if (!enforceRoleAccess(user)) {
    return;
  }

  const hasPassword = user.hasPassword !== false;
  const pageTitle = document.getElementById('page-title');
  const pageDesc = document.getElementById('page-desc');
  const fieldCurrentPwd = document.getElementById('field-current-pwd');
  const inputCurrent = document.getElementById('pwd-current');
  const btnSubmit = document.getElementById('btn-submit-pwd');

  if (!hasPassword) {
    if (pageTitle) pageTitle.textContent = 'Thiết lập mật khẩu lần đầu';
    if (pageDesc) pageDesc.textContent = 'Tài khoản của bạn được tạo qua Google và chưa có mật khẩu nội bộ. Hãy thiết lập mật khẩu để có thể đăng nhập bằng cả Google lẫn Email/Mật khẩu.';
    if (fieldCurrentPwd) fieldCurrentPwd.style.display = 'none';
    if (inputCurrent) inputCurrent.removeAttribute('required');
    if (btnSubmit) btnSubmit.textContent = 'Thiết lập mật khẩu';
  }

  // 4. Bind form submit
  const form = document.getElementById('form-password');
  if (!form) return;

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const current = hasPassword ? (document.getElementById('pwd-current')?.value || '') : '';
    const newPwd = document.getElementById('pwd-new')?.value || '';
    const confirmPwd = document.getElementById('pwd-confirm')?.value || '';

    if (hasPassword && !current) {
      showToast('Vui lòng nhập mật khẩu hiện tại.', 'error');
      return;
    }

    if (!newPwd || !confirmPwd) {
      showToast('Vui lòng nhập đầy đủ mật khẩu mới và xác nhận mật khẩu.', 'error');
      return;
    }

    if (newPwd.length < 8) {
      showToast('Mật khẩu mới phải có ít nhất 8 ký tự.', 'error');
      return;
    }

    if (newPwd !== confirmPwd) {
      showToast('Mật khẩu xác nhận không khớp.', 'error');
      return;
    }

    if (hasPassword && current === newPwd) {
      showToast('Mật khẩu mới không được trùng mật khẩu cũ.', 'error');
      return;
    }

    try {
      if (btnSubmit) {
        btnSubmit.disabled = true;
        btnSubmit.textContent = 'Đang lưu...';
      }

      const res = await changePassword(current, newPwd, confirmPwd);
      if (res?.accessToken) {
        setToken(res.accessToken);
      }
      showToast(res?.message || (hasPassword ? 'Mật khẩu của bạn đã được thay đổi thành công!' : 'Thiết lập mật khẩu lần đầu thành công!'), 'success');
      form.reset();
      setTimeout(() => {
        window.location.href = 'thong_tin_ca_nhan.html';
      }, 1000);
    } catch (err) {
      showToast(err.message || 'Không thể cập nhật mật khẩu. Vui lòng kiểm tra lại.', 'error');
    } finally {
      if (btnSubmit) {
        btnSubmit.disabled = false;
        btnSubmit.textContent = hasPassword ? 'Cập nhật mật khẩu' : 'Thiết lập mật khẩu';
      }
    }
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initChangePassword);
} else {
  initChangePassword();
}
