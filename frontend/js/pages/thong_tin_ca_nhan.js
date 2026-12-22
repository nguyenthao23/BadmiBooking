/* Customer profile: update SQL profile and upload a validated avatar to the API. */
import { getToken, resolveApiUrl, getProfile, updateCurrentSessionUser, enforceRoleAccess } from '../services/auth.js';
import { fetchUserProfile, updateUserProfile, updateUserAvatar } from '../services/api.js';
import { showToast } from '../components/toast.js';
import { initNav, updateNavAvatar } from '../components/nav.js';
import { bindPhoneInput, validatePhoneDetailed } from '../utils/format.js';

async function initProfile() {
  await initNav();
  const session = await getProfile().catch(() => null);
  const user = session?.user;
  if (!user) {
    showToast('Vui lòng đăng nhập để xem thông tin.', 'info');
    window.location.href = 'dang_nhap.html';
    return;
  }

  if (!enforceRoleAccess(user)) {
    return;
  }

  const nameInput = document.getElementById('prof-name');
  const emailInput = document.getElementById('prof-email');
  const phoneInput = document.getElementById('prof-phone');
  const roleBadge = document.getElementById('profile-role');
  const form = document.getElementById('form-profile');
  const btnSubmit = document.getElementById('btn-save-profile');
  const avatarInput = document.getElementById('profile-avatar-file');
  const avatarPreview = document.getElementById('profile-avatar-preview');
  const defaultAvatar = '../assets/images/avatar.png';
  const phoneHint = document.getElementById('prof-phone-hint');

  bindPhoneInput(phoneInput, phoneHint, {
    defaultHint: 'Số điện thoại được lưu lại để tự động sử dụng khi mở phiên ghép hoặc đăng ký ghép sân.'
  });

  if (avatarPreview && avatarInput) {
    avatarPreview.style.cursor = 'pointer';
    avatarPreview.title = 'Nhấn để thay đổi ảnh đại diện';
    avatarPreview.addEventListener('click', () => avatarInput.click());
  }

  try {
    const user = await fetchUserProfile();
    nameInput.value = user.fullName || '';
    emailInput.value = user.email || '';
    phoneInput.value = user.phoneNumber || '';
    roleBadge.textContent = user.role === 'CHU_SAN' ? 'Chủ sân' : user.role === 'ADMIN' ? 'Quản trị viên' : 'Khách hàng';
    const hasCustomAvatar = user.avatarUrl && !/user_avatar\.png|\/assets\/images\/avatar\.png/i.test(user.avatarUrl);
    const initialAvatarSrc = hasCustomAvatar ? resolveApiUrl(user.avatarUrl) : defaultAvatar;
    avatarPreview.src = initialAvatarSrc;

    if (hasCustomAvatar) {
      updateNavAvatar(initialAvatarSrc);
      updateCurrentSessionUser({ avatarUrl: user.avatarUrl, fullName: user.fullName });
    }
  } catch (error) {
    showToast(error.message || 'Không thể tải thông tin cá nhân.', 'error');
  }

  avatarInput?.addEventListener('change', async () => {
    const file = avatarInput.files?.[0];
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 2 * 1024 * 1024) {
      avatarInput.value = '';
      showToast('Ảnh phải là JPG, PNG hoặc WebP và không quá 2 MB.', 'error');
      return;
    }

    const previousSrc = avatarPreview.src;
    avatarPreview.src = URL.createObjectURL(file);

    try {
      showToast('Đang cập nhật ảnh đại diện…', 'info');
      const data = new FormData();
      data.append('file', file);
      const result = await updateUserAvatar(data);

      const newAvatarUrl = result.avatarUrl;
      const resolvedUrl = resolveApiUrl(newAvatarUrl);
      avatarPreview.src = resolvedUrl;
      avatarInput.value = '';

      // Upload/cập nhật ảnh lên thanh nav ngay lập tức
      updateNavAvatar(resolvedUrl);
      updateCurrentSessionUser({ avatarUrl: newAvatarUrl });
      await getProfile().catch(() => {});

      showToast('Cập nhật ảnh đại diện thành công!', 'success');
    } catch (err) {
      avatarPreview.src = previousSrc;
      avatarInput.value = '';
      showToast(err.message || 'Không thể tải ảnh đại diện lên.', 'error');
    }
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const fullName = nameInput.value.trim();
    const rawPhone = phoneInput.value.trim();
    if (fullName.length < 2 || fullName.length > 120) {
      showToast('Họ tên phải có từ 2 đến 120 ký tự.', 'error');
      nameInput.focus();
      return;
    }

    let phoneNumber = '';
    if (rawPhone) {
      const check = validatePhoneDetailed(rawPhone);
      if (!check.valid) {
        showToast(check.message, 'error');
        phoneInput.focus();
        return;
      }
      phoneNumber = check.phone;
    }

    btnSubmit.disabled = true;
    btnSubmit.textContent = 'Đang lưu…';
    try {
      await updateUserProfile({ fullName, phoneNumber });
      const file = avatarInput?.files?.[0];
      let newAvatarUrl = null;
      if (file) {
        const data = new FormData();
        data.append('file', file);
        const result = await updateUserAvatar(data);
        newAvatarUrl = result.avatarUrl;
        const resolvedUrl = resolveApiUrl(newAvatarUrl);
        avatarPreview.src = resolvedUrl;
        avatarInput.value = '';
        updateNavAvatar(resolvedUrl);
      }

      const sessionUpdates = { fullName, phoneNumber };
      if (newAvatarUrl) sessionUpdates.avatarUrl = newAvatarUrl;
      updateCurrentSessionUser(sessionUpdates);
      await getProfile().catch(() => {});

      showToast('Thông tin cá nhân đã được lưu trên hệ thống.', 'success');
    } catch (error) {
      showToast(error.message || 'Không thể cập nhật hồ sơ.', 'error');
    } finally {
      btnSubmit.disabled = false;
      btnSubmit.textContent = 'Lưu thay đổi';
    }
  });
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initProfile);
else initProfile();
