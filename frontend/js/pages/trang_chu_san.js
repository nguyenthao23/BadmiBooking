/* Court Owner Dashboard */

import {
  fetchOwnerVenue,
  fetchOwnerCourts,
  createOwnerCourt,
  updateOwnerCourt,
  deleteOwnerCourt,
  toggleLockCourt,
  emergencyLockCourts,
  fetchOwnerSchedule,
  fetchOwnerBookings,
  approveOwnerBooking,
  rejectOwnerBooking,
  checkInOwnerBooking,
  createManualBooking,
  fetchOwnerBill,
  fetchPricePolicy,
  updatePricePolicy,
  fetchOwnerRevenueReports,
  updateOwnerVenueSettings,
  updateOwnerVenueStatus,
  fetchOwnerSettings,
  updateOwnerSettings,
  uploadOwnerVenueImage,
  fetchOwnerVenueDocuments,
  uploadOwnerVenueDocument,
  submitOwnerVenueForApproval,
  fetchNotifications,
  fetchUnreadNotificationCount,
  markNotificationAsRead,
  markAllNotificationsAsRead
} from '../services/api.js';
import { getProfile, logout, enforceRoleAccess } from '../services/auth.js';
import { formatCurrency, escapeHtml } from '../utils/format.js';
import { showToast } from '../components/toast.js';
import { showConfirmModal, showPromptModal, showAlertModal } from '../components/modal.js';
import { formatVenueImageUrl } from '../utils/venue-images.js';

document.addEventListener('DOMContentLoaded', async () => {
  // 1. Check Authentication & Role
  let user = null;
  try {
    const session = await getProfile();
    user = session?.user;
  } catch (_) {}

  if (!enforceRoleAccess(user)) {
    return;
  }

  // Update header and profile display immediately with verified owner details
  document.querySelectorAll('.owner-display-name').forEach(el => { el.textContent = user.fullName || 'Chủ sân'; });
  document.querySelectorAll('.owner-display-email').forEach(el => { el.textContent = user.email || ''; });
  const nameParts = (user.fullName || 'Chủ sân').trim().split(/\s+/);
  const initials = nameParts.length > 1
    ? (nameParts[0][0] + nameParts[nameParts.length - 1][0]).toUpperCase()
    : (user.fullName || 'CS').slice(0, 2).toUpperCase();
  document.querySelectorAll('.owner-avatar-text').forEach(el => { el.textContent = initials; });

  // Logout handler
  const handleLogout = async (e) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    try {
      await logout();
    } catch (_) {}
    showToast('Đã đăng xuất tài khoản thành công!', 'info');
    setTimeout(() => {
      window.location.href = 'dang_nhap.html';
    }, 350);
  };

  document.querySelectorAll('#minton-logout-button, [data-auth-logout], #header-logout-btn').forEach(btn => {
    btn.addEventListener('click', handleLogout);
  });
  window.handleOwnerLogout = handleLogout;

  // 2. Load Owner's Venue
  let currentVenue = null;
  try {
    currentVenue = await fetchOwnerVenue();
  } catch (err) {
    console.error('Không thể tải thông tin cơ sở sân:', err);
    showToast('Không tải được thông tin sân của bạn: ' + (err.message || 'Lỗi hệ thống'), 'error');
    return;
  }

  const venueId = currentVenue?.id;

  // Update venue headers and names across dashboard
  const venueName = currentVenue.name || 'Cơ sở sân';
  document.querySelectorAll('.owner-venue-name').forEach(el => {
    el.textContent = venueName;
  });
  const headerVenue = document.getElementById('owner-header-venue-name') || document.getElementById('header-venue-name') || document.querySelector('header .text-xs.font-bold.text-slate-800');
  if (headerVenue) {
    headerVenue.textContent = venueName;
  }
  const dashboardVenueName = document.getElementById('dashboard-venue-name');
  if (dashboardVenueName) {
    dashboardVenueName.textContent = venueName;
  }
  const venueRawImg = (currentVenue.imageUrl || currentVenue.HinhAnh || '').trim();
  const dashboardVenueAvatar = document.getElementById('dashboard-venue-avatar');
  const dashboardVenueAvatarEmpty = document.getElementById('dashboard-venue-avatar-empty');
  if (venueRawImg) {
    if (dashboardVenueAvatar) {
      dashboardVenueAvatar.src = formatVenueImageUrl(venueRawImg);
      dashboardVenueAvatar.classList.remove('hidden');
    }
    if (dashboardVenueAvatarEmpty) {
      dashboardVenueAvatarEmpty.classList.add('hidden');
    }
  } else {
    // Sân mới tạo chưa có ảnh: để trống phần hình ảnh, không sử dụng ảnh từ data cũ
    if (dashboardVenueAvatar) {
      dashboardVenueAvatar.removeAttribute('src');
      dashboardVenueAvatar.classList.add('hidden');
    }
    if (dashboardVenueAvatarEmpty) {
      dashboardVenueAvatarEmpty.classList.remove('hidden');
    }
  }
  function formatFullAddress(rawAddress, areaName) {
    const addr = (rawAddress || '').trim();
    const area = (areaName || '').trim();
    const isDefaultOrEmpty = !addr || addr.toLowerCase() === 'chưa cập nhật địa chỉ' || addr.toLowerCase() === 'đà nẵng';

    if (isDefaultOrEmpty) {
      if (area && area.toLowerCase() !== 'đà nẵng') {
        return `${area}, TP. Đà Nẵng`;
      }
      return addr && addr.toLowerCase() !== 'chưa cập nhật địa chỉ' ? addr : (area || 'TP. Đà Nẵng');
    }

    let full = addr;
    if (area && area.toLowerCase() !== 'đà nẵng' && !full.toLowerCase().includes(area.toLowerCase())) {
      full = `${full}, ${area}`;
    }
    if (!full.toLowerCase().includes('đà nẵng') && !full.toLowerCase().includes('da nang')) {
      full = `${full}, TP. Đà Nẵng`;
    }
    return full;
  }

  const fullAddress = formatFullAddress(currentVenue.address, currentVenue.areaName);
  const addrText = document.getElementById('dashboard-venue-address-text') || document.getElementById('dashboard-venue-address');
  if (addrText) {
    if (addrText.id === 'dashboard-venue-address-text') {
      addrText.textContent = fullAddress;
    } else {
      addrText.innerHTML = `<span class="material-symbols-outlined text-base text-primary">location_on</span> ${escapeHtml(fullAddress)}`;
    }
  }

    function updateVenueOperatingStatusUI(operatingStatus) {
    const statusBadge = document.getElementById('dashboard-venue-status');
    const toggleBtn = document.getElementById('btn-toggle-venue-status');
    const toggleIcon = document.getElementById('btn-toggle-venue-status-icon');
    const toggleText = document.getElementById('btn-toggle-venue-status-text');

    const op = String(operatingStatus || currentVenue?.operatingStatus || 'HOAT_DONG').toUpperCase();
    const isPaused = op === 'TAM_NGUNG' || op === 'NGUNG_HOAT_DONG';

    if (statusBadge) {
      if (currentVenue.approvalStatus === 'CHO_DUYET') {
        statusBadge.className = 'inline-flex items-center px-3 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200 font-label-sm text-xs font-semibold';
        statusBadge.innerHTML = '<span class="material-symbols-outlined text-xs mr-1">hourglass_top</span> Chờ duyệt';
      } else if (isPaused) {
        statusBadge.className = 'inline-flex items-center px-3 py-1 rounded-full bg-amber-100 text-amber-900 border border-amber-300 font-label-sm text-xs font-semibold';
        statusBadge.innerHTML = '<span class="material-symbols-outlined text-xs mr-1 text-amber-700">pause_circle</span> Tạm ngưng hoạt động';
      } else if (op === 'HOAT_DONG') {
        const opOpen = currentVenue.openTime || '05:00';
        const opClose = currentVenue.closeTime || '22:00';
        statusBadge.className = 'inline-flex items-center px-3 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 font-label-sm text-xs font-semibold';
        statusBadge.innerHTML = `<span class="material-symbols-outlined text-xs mr-1">check_circle</span> Đang mở cửa (${escapeHtml(opOpen)} - ${escapeHtml(opClose)})`;
      } else {
        statusBadge.className = 'inline-flex items-center px-3 py-1 rounded-full bg-slate-100 text-slate-700 border border-slate-200 font-label-sm text-xs font-semibold';
        statusBadge.textContent = 'Chưa mở cửa';
      }
    }

    if (toggleBtn) {
      if (isPaused) {
        if (toggleIcon) {
          toggleIcon.textContent = 'play_circle';
          toggleIcon.className = 'material-symbols-outlined text-lg text-emerald-600';
        }
        if (toggleText) toggleText.textContent = 'Mở lại hoạt động';
        toggleBtn.title = 'Kích hoạt lại cơ sở để tiếp tục nhận đặt lịch';
      } else {
        if (toggleIcon) {
          toggleIcon.textContent = 'pause_circle';
          toggleIcon.className = 'material-symbols-outlined text-lg text-amber-600';
        }
        if (toggleText) toggleText.textContent = 'Tạm ngưng cơ sở';
        toggleBtn.title = 'Tạm dừng nhận đặt lịch cho toàn bộ cơ sở';
      }
    }
  }

  updateVenueOperatingStatusUI(currentVenue.operatingStatus);

  const btnToggleVenue = document.getElementById('btn-toggle-venue-status');
  if (btnToggleVenue) {
    btnToggleVenue.addEventListener('click', async () => {
      const isCurrentlyPaused = (currentVenue.operatingStatus === 'TAM_NGUNG' || currentVenue.operatingStatus === 'NGUNG_HOAT_DONG');
      const targetStatus = isCurrentlyPaused ? 'HOAT_DONG' : 'TAM_NGUNG';
      const defaultReason = isCurrentlyPaused ? 'Mở lại hoạt động cơ sở sân' : 'Tạm ngưng đón khách';
      
      const promptMsg = isCurrentlyPaused 
        ? 'Bạn có chắc chắn muốn mở lại hoạt động cho cơ sở sân này? Nhập lý do (tùy chọn):'
        : 'Bạn có chắc muốn tạm ngưng nhận đặt lịch cho toàn bộ cơ sở sân này? Nhập lý do:';

      const reason = await showPromptModal({
        title: isCurrentlyPaused ? 'Kích hoạt lại cơ sở' : 'Tạm ngưng hoạt động cơ sở',
        message: promptMsg,
        defaultValue: defaultReason,
        confirmText: isCurrentlyPaused ? 'Kích hoạt' : 'Tạm ngưng',
        cancelText: 'Hủy bỏ',
        icon: isCurrentlyPaused ? 'play_arrow' : 'pause'
      });
      if (reason === null) return;

      try {
        btnToggleVenue.disabled = true;
        const res = await updateOwnerVenueStatus(venueId, {
          operatingStatus: targetStatus,
          reason: reason.trim() || defaultReason
        });
        currentVenue.operatingStatus = targetStatus;
        updateVenueOperatingStatusUI(targetStatus);
        showToast(res?.message || (targetStatus === 'TAM_NGUNG' ? 'Cơ sở đã được tạm ngưng thành công!' : 'Cơ sở đã hoạt động trở lại!'), 'success');
      } catch (err) {
        showToast(err.message || 'Không thể thay đổi trạng thái cơ sở sân.', 'error');
      } finally {
        btnToggleVenue.disabled = false;
      }
    });
  }

  const userVenue = document.getElementById('user-dropdown-venue-name');
  if (userVenue) userVenue.textContent = venueName;

  const settingName = document.getElementById('setting-venue-name');
  if (settingName) settingName.value = venueName;
  const settingAddr = document.getElementById('setting-venue-address');
  if (settingAddr) settingAddr.value = fullAddress;
  const settingPhone = document.getElementById('setting-venue-phone');
  if (settingPhone && currentVenue.phoneNumber) settingPhone.value = currentVenue.phoneNumber;

  // Update venue approval status badge (Đang chờ duyệt vs Đã xác minh)
  function updateVenueStatusBadge(approvalStatus) {
    const isApproved = approvalStatus === 'DA_DUYET';
    const isRejected = approvalStatus === 'TU_CHOI';

    const headerBadge = document.getElementById('owner-header-venue-status');
    if (headerBadge) {
      if (isApproved) {
        headerBadge.className = 'inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/90 text-[11px] font-bold shadow-2xs';
        headerBadge.innerHTML = '<span class="material-symbols-outlined text-xs text-emerald-600" style="font-size:13px;">verified</span><span>Đã xác minh</span>';
        headerBadge.title = 'Cơ sở đã được Ban quản trị duyệt và sẵn sàng nhận đặt lịch';
      } else if (isRejected) {
        headerBadge.className = 'inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200/90 text-[11px] font-bold shadow-2xs';
        headerBadge.innerHTML = '<span class="material-symbols-outlined text-xs text-rose-600" style="font-size:13px;">cancel</span><span>Bị từ chối</span>';
        headerBadge.title = 'Hồ sơ cơ sở đã bị từ chối xét duyệt';
      } else {
        headerBadge.className = 'inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200/90 text-[11px] font-bold shadow-2xs';
        headerBadge.innerHTML = '<span class="material-symbols-outlined text-xs text-amber-600" style="font-size:13px;">hourglass_top</span><span>Đang chờ duyệt</span>';
        headerBadge.title = 'Cơ sở đang chờ Ban quản trị duyệt';
      }
    }

    const approvalBanner = document.getElementById('owner-approval-banner');
    if (approvalBanner) {
      if (isApproved) {
        approvalBanner.classList.add('hidden');
      } else {
        approvalBanner.classList.remove('hidden');
      }
    }
  }

  updateVenueStatusBadge(currentVenue.approvalStatus);

  // Update user profile info in header if available
  if (user) {
    const displayName = user.fullName || user.email || 'Chủ sân';
    document.querySelectorAll('.owner-display-name').forEach(el => {
      el.textContent = displayName;
    });
    document.querySelectorAll('.owner-display-email').forEach(el => {
      el.textContent = user.email || '';
    });
    const words = displayName.trim().split(/\s+/);
    const initials = words.length >= 2
      ? (words[0][0] + words[words.length - 1][0]).toUpperCase()
      : displayName.slice(0, 2).toUpperCase();
    document.querySelectorAll('.owner-avatar-text').forEach(el => {
      el.textContent = initials || 'CS';
    });
    const profileSub = document.querySelector('#owner-profile-dropdown .mt-2 span');
    if (profileSub) {
      const isApproved = currentVenue.approvalStatus === 'DA_DUYET';
      profileSub.innerHTML = `<span class="w-1.5 h-1.5 rounded-full ${isApproved ? 'bg-emerald-600' : 'bg-amber-600'}"></span>Chủ Sân • ${escapeHtml(venueName)}`;
    }
  }

  // 3. Tab switching & sidebar handling
  window.switchTab = function(tabId) {
    document.querySelectorAll('.tab-content').forEach(tab => tab.classList.add('hidden'));
    const selectedTab = document.getElementById('tab-' + tabId);
    if (selectedTab) selectedTab.classList.remove('hidden');

    document.querySelectorAll('#sidebar-nav .nav-item').forEach(btn => {
      const dataTab = btn.getAttribute('data-tab');
      if (!dataTab) return;
      if (dataTab === tabId) {
        btn.className = (dataTab === 'don-dat-cho')
          ? 'nav-item flex items-center justify-between px-3.5 py-2.5 rounded-xl font-label-lg text-label-lg bg-primary text-on-primary shadow-sm transition-all text-left w-full'
          : 'nav-item flex items-center gap-3 px-3.5 py-2.5 rounded-xl font-label-lg text-label-lg bg-primary text-on-primary shadow-sm transition-all text-left w-full';
      } else {
        btn.className = (dataTab === 'don-dat-cho')
          ? 'nav-item flex items-center justify-between px-3.5 py-2.5 rounded-xl font-body-md text-body-md text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface transition-all text-left w-full'
          : 'nav-item flex items-center gap-3 px-3.5 py-2.5 rounded-xl font-body-md text-body-md text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface transition-all text-left w-full';
      }
    });

    if (tabId === 'don-dat-cho') loadBookings();
    if (tabId === 'danh-sach-san') loadCourts();
    if (tabId === 'bao-cao-doanh-thu') loadRevenue();
    if (tabId === 'cai-dat-he-thong') loadSettings();
    if (tabId === 'lich-dat-san') loadSchedule();
  };

  // Wire sidebar buttons
  document.querySelectorAll('#sidebar-nav .nav-item').forEach(btn => {
    btn.addEventListener('click', () => {
      const tab = btn.getAttribute('data-tab');
      if (tab) window.switchTab(tab);
    });
  });

  // Notification Management for Court Owner
  const notifBtn = document.getElementById('owner-notif-btn');
  const notifDropdown = document.getElementById('owner-notif-dropdown');
  const notifDot = document.getElementById('owner-notif-dot');
  const notifBadge = document.getElementById('owner-notif-count-badge');
  const notifList = document.getElementById('owner-notif-list-container');
  const btnMarkAll = document.getElementById('btn-owner-mark-all-read');

  async function refreshOwnerNotifications() {
    try {
      const res = await fetchUnreadNotificationCount();
      const count = res?.unreadCount || 0;
      if (notifDot) {
        if (count > 0) notifDot.classList.remove('hidden');
        else notifDot.classList.add('hidden');
      }
      if (notifBadge) {
        notifBadge.textContent = `${count} mới`;
      }
    } catch (_) {}
  }

  if (notifBtn && notifDropdown) {
    notifBtn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const isOpen = !notifDropdown.classList.contains('hidden');
      if (isOpen) {
        notifDropdown.classList.add('hidden');
        notifBtn.setAttribute('aria-expanded', 'false');
      } else {
        notifDropdown.classList.remove('hidden');
        notifBtn.setAttribute('aria-expanded', 'true');
        try {
          await markAllNotificationsAsRead();
        } catch (_) {}
        if (notifDot) notifDot.classList.add('hidden');
        if (notifBadge) notifBadge.classList.add('hidden');
        await loadOwnerNotifications();
      }
    });

    document.addEventListener('click', (e) => {
      if (!e.target.closest('#owner-notif-wrapper')) {
        notifDropdown.classList.add('hidden');
        notifBtn.setAttribute('aria-expanded', 'false');
      }
    });
  }

  async function loadOwnerNotifications() {
    if (!notifList) return;
    try {
      const list = await fetchNotifications() || [];
      if (!list.length) {
        notifList.innerHTML = '<div class="py-6 text-center text-slate-400 text-xs">Bạn chưa có thông báo mới.</div>';
        return;
      }
      notifList.innerHTML = list.map(item => `
        <div class="py-2.5 flex items-start gap-3 hover:bg-slate-50 px-2 rounded-xl cursor-pointer transition-colors owner-notif-entry" data-id="${item.id}" data-link="${item.link || ''}">
          <div class="w-8 h-8 rounded-full bg-slate-100 text-slate-500 flex items-center justify-center shrink-0">
            <span class="material-symbols-outlined text-base">notifications</span>
          </div>
          <div class="flex-1 min-w-0">
            <p class="text-xs text-slate-600 leading-snug">${escapeHtml(item.title)}: ${escapeHtml(item.content)}</p>
            <span class="text-[10px] text-slate-400 mt-0.5 block">${new Date(item.createdAt).toLocaleString('vi-VN')}</span>
          </div>
        </div>
      `).join('');

      notifList.querySelectorAll('.owner-notif-entry').forEach(entry => {
        entry.addEventListener('click', async () => {
          const id = parseInt(entry.dataset.id, 10);
          try {
            await markNotificationAsRead(id);
            await refreshOwnerNotifications();
          } catch (_) {}
          const link = entry.dataset.link;
          if (link && link !== '#') {
            window.location.href = link;
          }
        });
      });
    } catch (err) {
      notifList.innerHTML = '<div class="py-4 text-center text-rose-500 text-xs">Không thể tải thông báo.</div>';
    }
  }

  // 4. Tab 2: Bookings (Đơn đặt chỗ)
  let allBookings = [];
  let currentBookingFilter = 'all';

  async function loadBookings() {
    const tbody = document.getElementById('owner-bookings-tbody');
    if (!tbody) return;
    tbody.innerHTML = '<tr><td colspan="6" class="py-8 text-center text-slate-500 text-xs">Đang tải danh sách đơn đặt sân từ hệ thống...</td></tr>';

    try {
      const res = await fetchOwnerBookings({ venueId });
      allBookings = Array.isArray(res) ? res : (res?.items || []);
      renderBookings();
      updatePendingBadge();
      renderPendingSlips();
    } catch (err) {
      tbody.innerHTML = `<tr><td colspan="6" class="py-8 text-center text-rose-500 text-xs">Không tải được danh sách đơn: ${escapeHtml(err.message)}</td></tr>`;
    }
  }

  function updatePendingBadge() {
    const pendingCount = allBookings.filter(b => b.status === 'CHO_DUYET' || b.status === 'CHO_XAC_NHAN' || b.status === 'CHO_THANH_TOAN').length;
    const paidCount = allBookings.filter(b => b.status === 'DA_THANH_TOAN' || b.status === 'DA_XAC_NHAN' || b.status === 'DA_CHECKIN' || b.status === 'HOAN_THANH').length;

    const badge = document.getElementById('pending-count-badge');
    const navBadge = document.getElementById('badge-nav-pending');
    if (badge) {
      badge.textContent = pendingCount > 0 ? `${pendingCount} Yêu cầu mới` : 'Đã hoàn tất';
      badge.className = pendingCount > 0
        ? 'px-2.5 py-1 rounded-full bg-amber-100 text-amber-900 font-label-sm text-xs font-bold'
        : 'px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 font-label-sm text-xs font-bold';
    }
    if (navBadge) {
      navBadge.textContent = pendingCount;
      navBadge.className = pendingCount > 0
        ? 'px-2 py-0.5 rounded-full bg-amber-500 text-white font-label-sm text-[11px] font-semibold'
        : 'px-2 py-0.5 rounded-full bg-slate-100 text-slate-500 font-label-sm text-[11px] font-semibold';
    }

    const countAll = document.getElementById('count-filter-all');
    const countPending = document.getElementById('count-filter-pending');
    const countPaid = document.getElementById('count-filter-paid');
    if (countAll) countAll.textContent = `(${allBookings.length})`;
    if (countPending) countPending.textContent = `(${pendingCount})`;
    if (countPaid) countPaid.textContent = `(${paidCount})`;

    const kpiBookings = document.getElementById('owner-kpi-bookings');
    const kpiBreakdown = document.getElementById('owner-kpi-booking-breakdown');
    if (kpiBookings) kpiBookings.textContent = `${allBookings.length} đơn`;
    if (kpiBreakdown) {
      kpiBreakdown.innerHTML = `
        <span class="inline-flex items-center gap-1 text-slate-700 font-medium text-xs">${paidCount} Đã xác nhận</span>
        <span class="text-slate-300">•</span>
        <span class="inline-flex items-center gap-1 text-amber-700 font-medium text-xs">${pendingCount} Chờ duyệt</span>
      `;
    }
  }

  function renderPendingSlips() {
    const container = document.getElementById('pending-slips-container');
    if (!container) return;

    const pendingList = allBookings.filter(b => b.status === 'CHO_DUYET' || b.status === 'CHO_XAC_NHAN' || b.status === 'CHO_THANH_TOAN');
    if (pendingList.length === 0) {
      container.innerHTML = `
        <div class="py-6 text-center text-slate-400 text-xs font-medium bg-slate-50/60 rounded-xl border border-slate-200/60">
          Hiện không có đơn đặt sân nào đang chờ duyệt.
        </div>
      `;
      return;
    }

    container.innerHTML = pendingList.map(b => {
      const bId = b.id;
      const customer = b.customerName || 'Khách vãng lai';
      const courtName = b.courtName || 'Sân cầu lông';
      const timeStr = `${b.startTime || ''} - ${b.endTime || ''}`;
      const amount = formatCurrency(b.totalAmount || 0);
      const initials = customer.split(' ').map(w => w[0]).filter(Boolean).slice(-2).join('').toUpperCase() || 'KH';

      return `
        <div class="p-3.5 rounded-lg border border-slate-200/80 hover:bg-slate-50/70 transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-4" id="slip-item-${bId}">
          <div class="flex items-start gap-3">
            <div class="w-12 h-12 rounded-lg bg-surface-container-highest flex items-center justify-center shrink-0 text-primary font-headline-md font-bold">
              ${escapeHtml(initials)}
            </div>
            <div class="flex flex-col">
              <div class="flex items-center gap-2 flex-wrap">
                <span class="font-headline-md text-on-surface font-semibold">${escapeHtml(customer)}</span>
                <span class="text-xs text-slate-400">#BK-${bId}</span>
              </div>
              <div class="flex items-center gap-2 text-on-surface-variant font-body-sm text-body-sm mt-1">
                <span class="font-medium text-primary">${escapeHtml(courtName)}</span>
                <span>•</span>
                <span>${escapeHtml(timeStr)}</span>
                <span>•</span>
                <span class="font-bold text-on-surface">${amount}</span>
              </div>
            </div>
          </div>
          <div class="flex items-center gap-2 self-end sm:self-center">
            <button type="button" class="px-4 py-2 rounded-lg bg-secondary text-on-secondary font-label-md text-label-md hover:bg-secondary/90 transition-all flex items-center gap-1.5 btn-approve-slip" data-id="${bId}">
              <span class="material-symbols-outlined text-base">check</span>
              <span>Duyệt ngay</span>
            </button>
            <button type="button" class="p-2 rounded-lg bg-surface-container text-on-surface-variant hover:bg-error-container hover:text-on-error-container transition-all btn-reject-slip" data-id="${bId}" title="Từ chối">
              <span class="material-symbols-outlined text-lg">close</span>
            </button>
          </div>
        </div>
      `;
    }).join('');

    container.querySelectorAll('.btn-approve-slip').forEach(btn => {
      btn.addEventListener('click', async () => {
        const id = parseInt(btn.dataset.id, 10);
        await window.approveBooking(id);
      });
    });

    container.querySelectorAll('.btn-reject-slip').forEach(btn => {
      btn.addEventListener('click', async () => {
        const id = parseInt(btn.dataset.id, 10);
        await window.rejectBooking(id);
      });
    });
  }

  window.approveBooking = async function(id) {
    if (!id) return;
    try {
      await approveOwnerBooking(id);
      showToast(`Đã duyệt đơn #${id} thành công!`, 'success');
      await loadBookings();
      loadSchedule();
    } catch (err) {
      showToast(err.message || 'Không thể duyệt đơn.', 'error');
    }
  };

  window.rejectBooking = async function(id) {
    if (!id) return;
    const reason = await showPromptModal({
      title: 'Từ chối đơn đặt sân',
      message: `Nhập lý do từ chối đơn đặt sân #${id}:`,
      defaultValue: 'Hết sân hoặc bảo trì',
      confirmText: 'Từ chối đơn',
      cancelText: 'Hủy bỏ',
      icon: 'cancel'
    });
    if (reason !== null) {
      try {
        await rejectOwnerBooking(id, reason);
        showToast(`Đã từ chối đơn #${id}.`, 'info');
        await loadBookings();
        loadSchedule();
      } catch (err) {
        showToast(err.message || 'Không thể từ chối đơn.', 'error');
      }
    }
  };

  function renderBookings() {
    const tbody = document.getElementById('owner-bookings-tbody');
    if (!tbody) return;

    let filtered = allBookings;
    if (currentBookingFilter === 'pending') {
      filtered = allBookings.filter(b => b.status === 'CHO_DUYET' || b.status === 'CHO_XAC_NHAN');
    } else if (currentBookingFilter === 'paid') {
      filtered = allBookings.filter(b => b.status === 'DA_THANH_TOAN' || b.status === 'DA_XAC_NHAN' || b.status === 'DA_CHECKIN' || b.status === 'HOAN_THANH');
    } else if (currentBookingFilter === 'cancelled') {
      filtered = allBookings.filter(b => b.status === 'DA_HUY' || b.status === 'TU_CHOI');
    }

    if (filtered.length === 0) {
      tbody.innerHTML = '<tr><td colspan="6" class="py-8 text-center text-slate-500 text-xs">Không có đơn đặt sân nào trong mục này.</td></tr>';
      return;
    }

    tbody.innerHTML = filtered.map(b => {
      const code = b.code || `BK-${b.id}`;
      const customer = b.customerName || 'Khách vãng lai';
      const phone = b.customerPhone || '—';
      const court = b.courtName || `Sân con`;
      const time = `${b.startTime || ''} - ${b.endTime || ''}`;
      const date = b.useDate || '';
      const amount = formatCurrency(b.totalAmount || 0);

      let statusBadge = '<span class="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-slate-100 text-slate-700">Chờ</span>';
      let actionBtns = '';

      if (b.status === 'CHO_DUYET' || b.status === 'CHO_XAC_NHAN') {
        statusBadge = '<span class="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-amber-50 text-amber-700 border border-amber-200/80 whitespace-nowrap">Chờ duyệt</span>';
        actionBtns = `
          <button class="px-2.5 py-1 rounded-md bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200/80 text-xs font-medium transition-colors btn-approve-booking" data-id="${b.id}">Duyệt</button>
          <button class="p-1 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 border border-slate-200/60 hover:border-rose-200 transition-colors btn-reject-booking" data-id="${b.id}" title="Từ chối"><span class="material-symbols-outlined text-sm">close</span></button>
        `;
      } else if (b.status === 'DA_THANH_TOAN' || b.status === 'DA_XAC_NHAN') {
        statusBadge = '<span class="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200/80 whitespace-nowrap">Đã thanh toán</span>';
        actionBtns = `
          <button class="px-2.5 py-1 rounded-md bg-sky-50 text-sky-700 hover:bg-sky-100 border border-sky-200/80 text-xs font-medium transition-colors btn-checkin-booking" data-id="${b.id}">Check-in</button>
          <button class="p-1 rounded-md text-slate-400 hover:text-sky-600 hover:bg-sky-50 border border-slate-200/60 transition-colors btn-view-bill" data-id="${b.id}" title="Xem hóa đơn"><span class="material-symbols-outlined text-sm">receipt</span></button>
        `;
      } else if (b.status === 'DA_CHECKIN') {
        statusBadge = '<span class="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-sky-50 text-sky-700 border border-sky-200/80 whitespace-nowrap">Đang chơi</span>';
        actionBtns = `<button class="p-1 rounded-md text-slate-400 hover:text-sky-600 hover:bg-sky-50 border border-slate-200/60 transition-colors btn-view-bill" data-id="${b.id}" title="Xem hóa đơn"><span class="material-symbols-outlined text-sm">receipt</span></button>`;
      } else if (b.status === 'DA_HUY' || b.status === 'TU_CHOI') {
        statusBadge = '<span class="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-rose-50 text-rose-700 border border-rose-200/80 whitespace-nowrap">Đã hủy</span>';
        actionBtns = '<span class="text-xs text-rose-500 font-medium">Đã từ chối</span>';
      } else {
        statusBadge = '<span class="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-slate-100 text-slate-600 border border-slate-200 whitespace-nowrap">Đã hoàn tất</span>';
        actionBtns = `<button class="p-1 rounded-md text-slate-400 hover:text-sky-600 hover:bg-sky-50 border border-slate-200/60 transition-colors btn-view-bill" data-id="${b.id}" title="Xem hóa đơn"><span class="material-symbols-outlined text-sm">receipt</span></button>`;
      }

      return `
        <tr class="hover:bg-slate-50/60 transition-colors" id="order-row-${b.id}">
          <td class="py-3.5 px-4 font-mono font-semibold text-slate-700">#${escapeHtml(code)}</td>
          <td class="py-3.5 px-4">
            <div class="font-medium text-slate-900">${escapeHtml(customer)}</div>
            <div class="text-[11px] text-slate-500 mt-0.5">${escapeHtml(phone)}</div>
          </td>
          <td class="py-3.5 px-4">
            <div class="font-medium text-slate-800">${escapeHtml(court)}</div>
            <div class="text-[11px] text-slate-500 mt-0.5">${escapeHtml(time)} (${escapeHtml(date)})</div>
          </td>
          <td class="py-3.5 px-4 font-semibold text-slate-900">${amount}</td>
          <td class="py-3.5 px-4">${statusBadge}</td>
          <td class="py-3.5 px-4 text-right">
            <div class="inline-flex items-center gap-1.5 justify-end">${actionBtns}</div>
          </td>
        </tr>
      `;
    }).join('');
  }

  // Booking Filter tabs
  const bookingFilterTabs = document.querySelectorAll('.filter-tab-btn');
  bookingFilterTabs.forEach(btn => {
    btn.addEventListener('click', () => {
      bookingFilterTabs.forEach(b => b.className = 'px-3 py-1.5 rounded-md text-slate-600 hover:text-slate-900 transition-all filter-tab-btn');
      btn.className = 'px-3 py-1.5 rounded-md bg-white text-slate-900 font-semibold shadow-xs border border-slate-200/60 transition-all filter-tab-btn';
      currentBookingFilter = btn.getAttribute('data-filter') || 'all';
      renderBookings();
    });
  });

  // Booking Actions delegation
  const tbodyBookings = document.getElementById('owner-bookings-tbody');
  if (tbodyBookings) {
    tbodyBookings.addEventListener('click', async (e) => {
      const approveBtn = e.target.closest('.btn-approve-booking');
      if (approveBtn) {
        const id = parseInt(approveBtn.getAttribute('data-id'), 10);
        try {
          approveBtn.disabled = true;
          await approveOwnerBooking(id);
          showToast(`Đã duyệt đơn #${id} thành công!`, 'success');
          await loadBookings();
          loadSchedule();
        } catch (err) {
          showToast(err.message || 'Không thể duyệt đơn.', 'error');
        } finally {
          approveBtn.disabled = false;
        }
        return;
      }

      const rejectBtn = e.target.closest('.btn-reject-booking');
      if (rejectBtn) {
        const id = parseInt(rejectBtn.getAttribute('data-id'), 10);
        const reason = await showPromptModal({
          title: 'Từ chối đơn đặt sân',
          message: `Nhập lý do từ chối đơn đặt sân #${id}:`,
          defaultValue: 'Hết sân hoặc bảo trì đột xuất',
          confirmText: 'Từ chối đơn',
          cancelText: 'Hủy bỏ',
          icon: 'cancel'
        });
        if (reason !== null) {
          try {
            rejectBtn.disabled = true;
            await rejectOwnerBooking(id, reason);
            showToast(`Đã từ chối đơn #${id}.`, 'info');
            await loadBookings();
            loadSchedule();
          } catch (err) {
            showToast(err.message || 'Không thể từ chối đơn.', 'error');
          } finally {
            rejectBtn.disabled = false;
          }
        }
        return;
      }

      const checkinBtn = e.target.closest('.btn-checkin-booking');
      if (checkinBtn) {
        const id = parseInt(checkinBtn.getAttribute('data-id'), 10);
        try {
          checkinBtn.disabled = true;
          await checkInOwnerBooking(id);
          showToast(`Đã check-in khách vào sân thành công!`, 'success');
          await loadBookings();
          loadSchedule();
        } catch (err) {
          showToast(err.message || 'Không thể check-in.', 'error');
        } finally {
          checkinBtn.disabled = false;
        }
        return;
      }

      const billBtn = e.target.closest('.btn-view-bill');
      if (billBtn) {
        const id = parseInt(billBtn.getAttribute('data-id'), 10);
        try {
          const bill = await fetchOwnerBill(id);
          openBillModal(bill);
        } catch (err) {
          showToast('Không lấy được hóa đơn: ' + err.message, 'error');
        }
      }
    });
  }

  function openBillModal(bill) {
    const modal = document.getElementById('bill-modal');
    if (!modal) return;
    document.getElementById('modal-sender').textContent = bill.customerName || 'Khách hàng';
    document.getElementById('modal-amount').textContent = formatCurrency(bill.amount || bill.totalAmount || 0);
    document.getElementById('modal-bank-ref').textContent = `Mã đơn #${bill.code || bill.id}`;
    document.getElementById('modal-time').textContent = `${bill.startTime || ''} - ${bill.endTime || ''} (${bill.date || ''})`;
    const transferEl = document.getElementById('modal-transfer-content');
    if (transferEl) {
      const code = bill.code || bill.id || '';
      const vName = (currentVenue?.name || 'DAT SAN').toUpperCase().replace(/[^A-Z0-9 ]/gi, '').trim();
      transferEl.textContent = `DAT SAN ${vName} #${code}`.trim();
    }
    modal.classList.remove('hidden');
    modal.classList.add('flex');
  }

  window.closeSlipModal = function() {
    const modal = document.getElementById('bill-modal');
    if (modal) {
      modal.classList.add('hidden');
      modal.classList.remove('flex');
    }
  };

  // 5. Tab 3: Courts Management (Danh sách sân)
  let ownerCourts = [];

  async function loadCourts() {
    const container = document.getElementById('court-cards-container');
    if (!container) return;
    container.innerHTML = '<div class="col-span-full py-10 text-center text-slate-500 text-xs">Đang tải danh sách sân từ hệ thống...</div>';

    try {
      ownerCourts = await fetchOwnerCourts(venueId);
      renderCourtCards();
      updateCourtSummaryStats();
      updateEmergencyButtonUI();
    } catch (err) {
      container.innerHTML = `<div class="col-span-full py-10 text-center text-rose-500 text-xs">Không tải được danh sách sân: ${escapeHtml(err.message)}</div>`;
    }
  }

  function renderCourtCards() {
    const container = document.getElementById('court-cards-container');
    if (!container) return;

    if (!Array.isArray(ownerCourts) || ownerCourts.length === 0) {
      container.innerHTML = '<div class="col-span-full py-10 text-center text-slate-500 text-xs">Chưa có sân con nào. Bấm "Thêm sân mới" để tạo sân.</div>';
      return;
    }

    container.innerHTML = ownerCourts.map(c => {
      const courtId = c.id || c.courtId;
      const name = c.name || `Sân ${courtId}`;
      const rawType = (c.courtType || '').toUpperCase();
      const isVip = name.toUpperCase().includes('VIP') || rawType.includes('VIP');
      const isBanChuyen = rawType.includes('BAN_CHUYEN') || rawType.includes('CHUYEN') || rawType.includes('TAP');

      let badgeClass = 'px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200 font-label-sm text-xs';
      let typeText = 'Tiêu chuẩn';
      if (isVip) {
        badgeClass = 'px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200 font-label-sm text-xs font-semibold';
        typeText = 'VIP';
      } else if (isBanChuyen) {
        badgeClass = 'px-2.5 py-0.5 rounded-full bg-purple-50 text-purple-700 border border-purple-200 font-label-sm text-xs font-semibold';
        typeText = 'Tập luyện';
      }

      let statusBadgeClass = 'bg-emerald-50 text-emerald-700 border border-emerald-200';
      let statusText = 'Sân trống';
      if (c.status === 'Đang có khách' || c.status === 'DANG_CHOI') {
        statusBadgeClass = 'bg-sky-50 text-sky-700 border border-sky-200';
        statusText = 'Đang có khách';
      } else if (c.status === 'Khóa' || c.status === 'KHOA' || c.status === 'LOCKED' || c.status === 'BAO_TRI') {
        statusBadgeClass = 'bg-rose-50 text-rose-700 border border-rose-200';
        statusText = 'Khóa bảo trì';
      } else if (c.status === 'AN' || c.status === 'NGUNG_HOAT_DONG') {
        statusBadgeClass = 'bg-slate-100 text-slate-500 border border-slate-200';
        statusText = 'Ngừng hoạt động';
      }

      let surface = c.carpetType || 'Thảm tiêu chuẩn BWF';
      let lighting = c.lightingType || 'Hệ thống LED chống lóa';
      let extraNote = c.note || '';

      if (c.note && c.note.includes('•')) {
        const parts = c.note.split('|');
        const specPart = parts[0];
        extraNote = parts.slice(1).join('|').trim();
        const specs = specPart.split('•');
        if (specs[0]?.trim()) surface = specs[0].trim();
        if (specs[1]?.trim()) lighting = specs[1].trim();
      }

      const mPrice = formatCurrency(c.dayPrice || 80000);
      const ePrice = formatCurrency(c.nightPrice || 130000);

      return `
        <div class="bg-white rounded-xl p-5 border border-slate-200 flex flex-col justify-between hover:border-slate-300 hover:shadow-sm transition-all" id="court-card-${courtId}">
          <div>
            <div class="flex items-center justify-between">
              <span class="font-headline-lg text-headline-lg font-bold text-primary card-court-name">${escapeHtml(name)}</span>
              <span class="${badgeClass}">${typeText}</span>
            </div>
            <div class="mt-3 flex flex-col gap-2 text-xs text-on-surface-variant">
              <div class="flex items-center gap-1.5"><span class="material-symbols-outlined text-sm text-secondary">layers</span> Thảm: <strong class="text-on-surface">${escapeHtml(surface)}</strong></div>
              <div class="flex items-center gap-1.5"><span class="material-symbols-outlined text-sm text-primary">lightbulb</span> Chiếu sáng: <strong class="text-on-surface">${escapeHtml(lighting)}</strong></div>
              <div class="flex items-center gap-1.5"><span class="material-symbols-outlined text-sm text-outline">payments</span> Giá: <strong class="text-on-surface">${mPrice} / ${ePrice}</strong> (Sáng/Tối)</div>
              ${extraNote ? `<div class="text-[11px] text-slate-500 mt-1.5 p-2 bg-slate-50 rounded-lg border border-slate-100 italic">📌 ${escapeHtml(extraNote)}</div>` : ''}
            </div>
          </div>
          <div class="mt-4 pt-3 border-t border-surface-container flex items-center justify-between">
            <span class="inline-flex items-center px-2.5 py-1 rounded-full ${statusBadgeClass} text-xs font-medium">${statusText}</span>
            <div class="flex items-center gap-1.5">
              <button type="button" class="p-1.5 px-2.5 rounded-lg bg-surface-container-highest hover:bg-surface-container text-primary font-label-sm text-xs font-semibold flex items-center gap-1 transition-all btn-edit-court" data-id="${courtId}">
                <span class="material-symbols-outlined text-base">edit</span><span>Sửa</span>
              </button>
              <button type="button" class="p-1.5 rounded-lg text-slate-400 hover:text-amber-600 hover:bg-amber-50 transition-all btn-toggle-lock" data-id="${courtId}" title="${statusText.includes('Khóa') ? 'Mở khóa sân' : 'Khóa bảo trì'}">
                <span class="material-symbols-outlined text-base">${statusText.includes('Khóa') ? 'lock_open' : 'lock'}</span>
              </button>
              <button type="button" class="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-all btn-delete-court" data-id="${courtId}" title="Xóa sân">
                <span class="material-symbols-outlined text-base">delete</span>
              </button>
            </div>
          </div>
        </div>
      `;
    }).join('');
  }

  function updateCourtSummaryStats() {
    const statBadges = document.getElementById('court-summary-stats-pills');
    const total = ownerCourts.length;
    const active = ownerCourts.filter(c => c.status === 'Đang có khách' || c.status === 'DANG_CHOI').length;
    const locked = ownerCourts.filter(c => c.status === 'Khóa' || c.status === 'KHOA' || c.status === 'LOCKED' || c.status === 'BAO_TRI' || c.isLocked).length;
    const empty = Math.max(0, total - active - locked);

    if (statBadges) {
      statBadges.innerHTML = `
        <div class="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-surface-container font-semibold text-on-surface"><span class="material-symbols-outlined text-base text-primary">grid_view</span><span>Tất cả: <strong>${total} sân</strong></span></div>
        <div class="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-sky-50 text-sky-800 border border-sky-200/80 font-semibold"><span>Đang có khách: <strong>${active} sân</strong></span></div>
        <div class="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-emerald-50 text-emerald-800 border border-emerald-200/80 font-semibold"><span>Sân trống: <strong>${empty} sân</strong></span></div>
        <div class="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-100 text-slate-700 border border-slate-200 font-semibold"><span>Khóa: <strong>${locked} sân</strong></span></div>
      `;
    }

    const kpiCourts = document.getElementById('owner-kpi-courts');
    const kpiCourtsSub = document.getElementById('owner-kpi-courts-sub');
    if (kpiCourts) kpiCourts.textContent = `${total} Sân`;
    if (kpiCourtsSub) kpiCourtsSub.textContent = `${total - locked}/${total} Hoạt động`;
  }

  // Courts Actions delegation
  const containerCourts = document.getElementById('court-cards-container');
  if (containerCourts) {
    containerCourts.addEventListener('click', async (e) => {
      const editBtn = e.target.closest('.btn-edit-court');
      if (editBtn) {
        const id = parseInt(editBtn.getAttribute('data-id'), 10);
        const court = ownerCourts.find(c => (c.id || c.courtId) === id);
        if (court) openEditCourtModalWithData(court);
        return;
      }

      const lockBtn = e.target.closest('.btn-toggle-lock');
      if (lockBtn) {
        const id = parseInt(lockBtn.getAttribute('data-id'), 10);
        try {
          await toggleLockCourt(id);
          showToast('Đã thay đổi trạng thái khóa của sân!', 'success');
          await loadCourts();
          loadSchedule();
        } catch (err) {
          showToast(err.message || 'Không thể khóa sân.', 'error');
        }
        return;
      }

      const deleteBtn = e.target.closest('.btn-delete-court');
      if (deleteBtn) {
        const id = parseInt(deleteBtn.getAttribute('data-id'), 10);
        const court = ownerCourts.find(c => (c.id || c.courtId) === id);
        const courtName = court?.name || `Sân con #${id}`;
        openDeleteCourtModal(id, courtName);
        return;
      }
    });
  }

  // Delete Court Confirmation Modal Logic
  let courtIdPendingDelete = null;

  window.openDeleteCourtModal = function(courtId, courtName) {
    courtIdPendingDelete = courtId;
    const m = document.getElementById('delete-court-modal');
    const targetNameEl = document.getElementById('delete-court-target-name');
    if (targetNameEl) targetNameEl.textContent = courtName || `Sân con #${courtId}`;
    if (m) {
      m.classList.remove('hidden');
      m.classList.add('flex');
      m.style.display = 'flex';
    }
  };

  window.closeDeleteCourtModal = function() {
    courtIdPendingDelete = null;
    const m = document.getElementById('delete-court-modal');
    if (m) {
      m.classList.add('hidden');
      m.classList.remove('flex');
      m.style.display = 'none';
    }
  };

  const btnConfirmDelete = document.getElementById('btn-confirm-delete-court');
  if (btnConfirmDelete) {
    btnConfirmDelete.addEventListener('click', async () => {
      if (!courtIdPendingDelete) return;
      try {
        btnConfirmDelete.disabled = true;
        btnConfirmDelete.innerHTML = '<span class="material-symbols-outlined text-base animate-spin">progress_activity</span><span>Đang xóa sân...</span>';
        await deleteOwnerCourt(courtIdPendingDelete);
        showToast('Đã xóa hoàn toàn sân con khỏi hệ thống!', 'success');
        closeDeleteCourtModal();
        await loadCourts();
        if (typeof loadSchedule === 'function') await loadSchedule();
      } catch (err) {
        showToast(err.message || 'Không thể xóa sân.', 'error');
      } finally {
        btnConfirmDelete.disabled = false;
        btnConfirmDelete.innerHTML = '<span class="material-symbols-outlined text-base">delete</span><span>Xác nhận xóa</span>';
      }
    });
  }

  // Add Court Modal & Form
  window.openAddCourtModal = function() {
    const m = document.getElementById('add-court-modal');
    if (m) {
      m.classList.remove('hidden');
      m.classList.add('flex');
      m.style.display = 'flex';
      document.getElementById('new-court-name')?.focus();
    }
  };

  window.closeAddCourtModal = function() {
    const m = document.getElementById('add-court-modal');
    if (m) {
      m.classList.add('hidden');
      m.classList.remove('flex');
      m.style.display = 'none';
    }
  };

  // Format currency helpers for modal inputs
  function setupCurrencyInput(inputEl) {
    if (!inputEl) return;
    inputEl.addEventListener('input', () => {
      const cursor = inputEl.selectionStart;
      const clean = inputEl.value.replace(/[^0-9]/g, '');
      if (!clean) return;
      const formatted = new Intl.NumberFormat('vi-VN').format(parseInt(clean, 10));
      inputEl.value = formatted;
    });
  }

  setupCurrencyInput(document.getElementById('policy-morning-price'));
  setupCurrencyInput(document.getElementById('policy-evening-price'));
  setupCurrencyInput(document.getElementById('policy-vip-day-price'));
  setupCurrencyInput(document.getElementById('policy-vip-night-price'));

  const addCourtForm = document.getElementById('add-court-form');
  if (addCourtForm) {
    addCourtForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const name = document.getElementById('new-court-name')?.value.trim();
      if (!name) {
        showToast('Vui lòng nhập tên sân con.', 'error');
        document.getElementById('new-court-name')?.focus();
        return;
      }

      const courtType = document.getElementById('new-court-type')?.value || 'TIEU_CHUAN';
      const carpet = document.getElementById('new-court-surface')?.value || 'Enlio Tournament 4.5mm';
      const lighting = document.getElementById('new-court-lighting')?.value?.trim() || 'Đèn LED chống chói 450 Lux';
      let status = document.getElementById('new-court-status')?.value || 'HOAT_DONG';
      if (status === 'TAM_NGUNG') status = 'BAO_TRI';
      const userNote = document.getElementById('new-court-note')?.value?.trim() || '';
      const fullNote = userNote ? `${carpet} • ${lighting} | ${userNote}` : `${carpet} • ${lighting}`;

      const submitBtn = document.getElementById('btn-submit-add-court') || addCourtForm.querySelector('button[type="submit"]');
      try {
        if (submitBtn) {
          submitBtn.disabled = true;
          submitBtn.innerHTML = '<span class="material-symbols-outlined text-base animate-spin">progress_activity</span><span>Đang thêm sân...</span>';
        }
        await createOwnerCourt(venueId, {
          name,
          courtType,
          carpetType: carpet,
          lightingType: lighting,
          status,
          note: fullNote
        });
        showToast(`Đã thêm sân "${name}" vào cơ sở thành công!`, 'success');
        closeAddCourtModal();
        addCourtForm.reset();
        await loadCourts();
        if (typeof loadSchedule === 'function') await loadSchedule();
      } catch (err) {
        showToast(err.message || 'Không thể thêm sân mới. Vui lòng thử lại.', 'error');
      } finally {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.innerHTML = '<span class="material-symbols-outlined text-base">add_task</span><span>Xác nhận thêm sân</span>';
        }
      }
    });
  }

  // Edit Court Modal & Form
  function openEditCourtModalWithData(court) {
    const m = document.getElementById('edit-court-modal');
    if (!m) return;
    const courtId = court.id || court.courtId;
    const idInput = document.getElementById('edit-court-id');
    if (idInput) idInput.value = courtId;

    const nameInput = document.getElementById('edit-court-name');
    if (nameInput) nameInput.value = court.name || '';

    const typeSelect = document.getElementById('edit-court-type');
    if (typeSelect) {
      const ct = (court.courtType || '').toUpperCase();
      if (ct.includes('VIP')) typeSelect.value = 'VIP';
      else if (ct.includes('BAN_CHUYEN') || ct.includes('CHUYEN') || ct.includes('TAP')) typeSelect.value = 'BAN_CHUYEN';
      else typeSelect.value = 'TIEU_CHUAN';
    }

    const surfaceSelect = document.getElementById('edit-court-surface');
    if (surfaceSelect && court.carpetType) {
      surfaceSelect.value = court.carpetType;
    }

    const lightingInput = document.getElementById('edit-court-lighting');
    if (lightingInput && court.lightingType) {
      lightingInput.value = court.lightingType;
    }

    const mPriceInput = document.getElementById('edit-court-morning-price');
    if (mPriceInput) mPriceInput.value = new Intl.NumberFormat('vi-VN').format(court.dayPrice || 80000);

    const ePriceInput = document.getElementById('edit-court-evening-price');
    if (ePriceInput) ePriceInput.value = new Intl.NumberFormat('vi-VN').format(court.nightPrice || 130000);

    const statusSelect = document.getElementById('edit-court-status');
    if (statusSelect) {
      const raw = String(court.status || '').toUpperCase();
      if (raw.includes('TAM_NGUNG')) {
        statusSelect.value = 'TAM_NGUNG';
      } else if (raw.includes('BAO_TRI') || raw.includes('KHOA') || raw.includes('LOCK')) {
        statusSelect.value = 'BAO_TRI';
      } else if (raw.includes('AN') || raw.includes('NGUNG')) {
        statusSelect.value = 'AN';
      } else {
        statusSelect.value = 'HOAT_DONG';
      }
    }

    const noteInput = document.getElementById('edit-court-note');
    if (noteInput) {
      let cleanNote = court.note || '';
      if (cleanNote.includes('|')) cleanNote = cleanNote.split('|').slice(1).join('|').trim();
      noteInput.value = cleanNote;
    }

    const titleEl = document.getElementById('edit-court-modal-title');
    if (titleEl) titleEl.textContent = `Chỉnh sửa thông tin ${court.name || ''}`;

    m.classList.remove('hidden');
    m.classList.add('flex');
    m.style.display = 'flex';
  }

  window.openEditCourtModal = function(courtId) {
    const id = parseInt(courtId, 10);
    const court = ownerCourts.find(c => (c.id || c.courtId) === id);
    if (court) {
      openEditCourtModalWithData(court);
    } else {
      const card = document.getElementById('court-card-' + courtId);
      const m = document.getElementById('edit-court-modal');
      if (!m) return;
      document.getElementById('edit-court-id').value = courtId;
      if (card) {
        const cName = card.getAttribute('data-name') || ('Sân ' + courtId);
        document.getElementById('edit-court-name').value = cName;
        const st = (card.getAttribute('data-status') || '').toUpperCase();
        const statusSelect = document.getElementById('edit-court-status');
        if (statusSelect) {
          statusSelect.value = (st.includes('KHÓA') || st.includes('KHOA') || st.includes('BAO_TRI')) ? 'BAO_TRI' : 'HOAT_DONG';
        }
        document.getElementById('edit-court-note').value = card.getAttribute('data-note') || '';
        const titleEl = document.getElementById('edit-court-modal-title');
        if (titleEl) titleEl.textContent = 'Chỉnh sửa thông tin ' + cName;
      }
      m.classList.remove('hidden');
      m.classList.add('flex');
      m.style.display = 'flex';
    }
  };

  window.closeEditCourtModal = function() {
    const m = document.getElementById('edit-court-modal');
    if (m) {
      m.classList.add('hidden');
      m.classList.remove('flex');
      m.style.display = 'none';
    }
  };

  const editCourtForm = document.getElementById('edit-court-form');
  if (editCourtForm) {
    editCourtForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      e.stopImmediatePropagation();
      const courtId = parseInt(document.getElementById('edit-court-id').value, 10);
      const name = document.getElementById('edit-court-name').value.trim();
      if (!name) {
        showToast('Vui lòng nhập tên sân.', 'error');
        document.getElementById('edit-court-name')?.focus();
        return;
      }

      const courtType = document.getElementById('edit-court-type')?.value || 'TIEU_CHUAN';
      const carpet = document.getElementById('edit-court-surface')?.value || 'Enlio Tournament 4.5mm';
      const lighting = document.getElementById('edit-court-lighting')?.value?.trim() || 'Đèn LED chống chói 450 Lux';
      const rawStatus = document.getElementById('edit-court-status').value;
      let status = 'HOAT_DONG';
      if (rawStatus === 'BAO_TRI' || rawStatus === 'TAM_NGUNG' || rawStatus === 'Khóa' || rawStatus === 'KHOA' || rawStatus === 'Khóa bảo trì' || rawStatus === 'LOCKED') {
        status = 'BAO_TRI';
      } else if (rawStatus === 'AN' || rawStatus === 'NGUNG_HOAT_DONG') {
        status = 'AN';
      } else {
        status = 'HOAT_DONG';
      }
      const userNote = document.getElementById('edit-court-note').value.trim();
      const fullNote = userNote ? `${carpet} • ${lighting} | ${userNote}` : `${carpet} • ${lighting}`;

      const submitBtn = document.getElementById('btn-submit-edit-court') || editCourtForm.querySelector('button[type="submit"]');
      try {
        if (submitBtn) {
          submitBtn.disabled = true;
          submitBtn.innerHTML = '<span class="material-symbols-outlined text-base animate-spin">progress_activity</span><span>Đang cập nhật...</span>';
        }
        await updateOwnerCourt(courtId, {
          name,
          courtType,
          status,
          note: fullNote
        });
        showToast(`Đã cập nhật thông tin sân "${name}" thành công!`, 'success');
        closeEditCourtModal();
        await loadCourts();
        if (typeof loadSchedule === 'function') await loadSchedule();
      } catch (err) {
        showToast(err.message || 'Không thể cập nhật sân.', 'error');
      } finally {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.innerHTML = '<span class="material-symbols-outlined text-base">save</span><span>Lưu thay đổi</span>';
        }
      }
    });
  }

  // 6. Tab 4: Price Policy Modal & Logic
  function updateCutoffLabels(cutoff) {
    if (!cutoff) cutoff = '17:00';
    document.querySelectorAll('.lbl-peak-cutoff').forEach(el => {
      el.textContent = cutoff;
    });

    document.querySelectorAll('.btn-quick-cutoff').forEach(btn => {
      if (btn.getAttribute('data-time') === cutoff) {
        btn.className = 'btn-quick-cutoff px-2.5 py-1 rounded-md bg-primary text-white border border-primary text-xs font-semibold transition-all shadow-2xs';
      } else {
        btn.className = 'btn-quick-cutoff px-2.5 py-1 rounded-md bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-medium transition-all';
      }
    });
  }

  const peakHourInputEl = document.getElementById('policy-peak-hour');
  if (peakHourInputEl) {
    peakHourInputEl.addEventListener('input', () => {
      updateCutoffLabels(peakHourInputEl.value);
    });
    peakHourInputEl.addEventListener('change', () => {
      updateCutoffLabels(peakHourInputEl.value);
    });
  }

  document.querySelectorAll('.btn-quick-cutoff').forEach(btn => {
    btn.addEventListener('click', () => {
      const time = btn.getAttribute('data-time');
      const peakInput = document.getElementById('policy-peak-hour');
      if (peakInput && time) {
        peakInput.value = time;
        updateCutoffLabels(time);
      }
    });
  });

  window.openPricePolicyModal = async function() {
    const m = document.getElementById('price-policy-modal');
    if (!m) return;
    try {
      const pol = await fetchPricePolicy(venueId);
      if (pol) {
        const stdDay = pol.standardDayPrice ?? pol.dayPriceDefault ?? 80000;
        const stdNight = pol.standardNightPrice ?? pol.nightPriceDefault ?? 120000;
        const vipDay = pol.vipDayPrice ?? 120000;
        const vipNight = pol.vipNightPrice ?? 150000;
        const peakHour = pol.peakHourStart || '17:00';

        const peakInput = document.getElementById('policy-peak-hour');
        if (peakInput) peakInput.value = peakHour;
        updateCutoffLabels(peakHour);

        if (document.getElementById('policy-morning-price')) document.getElementById('policy-morning-price').value = formatCurrency(stdDay);
        if (document.getElementById('policy-evening-price')) document.getElementById('policy-evening-price').value = formatCurrency(stdNight);
        if (document.getElementById('policy-vip-day-price')) document.getElementById('policy-vip-day-price').value = formatCurrency(vipDay);
        if (document.getElementById('policy-vip-night-price')) document.getElementById('policy-vip-night-price').value = formatCurrency(vipNight);
      }
    } catch (_) {}
    m.classList.remove('hidden');
    m.classList.add('flex');
  };

  window.closePricePolicyModal = function() {
    const m = document.getElementById('price-policy-modal');
    if (m) {
      m.classList.add('hidden');
      m.classList.remove('flex');
    }
  };

  window.savePricePolicy = async function() {
    const peakHour = document.getElementById('policy-peak-hour')?.value.trim() || '17:00';
    const stdDay = parseFloat(document.getElementById('policy-morning-price')?.value.replace(/[^0-9]/g, '')) || 80000;
    const stdNight = parseFloat(document.getElementById('policy-evening-price')?.value.replace(/[^0-9]/g, '')) || 120000;
    const vipDay = parseFloat(document.getElementById('policy-vip-day-price')?.value.replace(/[^0-9]/g, '')) || 120000;
    const vipNight = parseFloat(document.getElementById('policy-vip-night-price')?.value.replace(/[^0-9]/g, '')) || 150000;

    try {
      await updatePricePolicy(venueId, {
        peakHourStart: peakHour,
        standardDayPrice: stdDay,
        standardNightPrice: stdNight,
        vipDayPrice: vipDay,
        vipNightPrice: vipNight,
        dayPriceDefault: stdDay,
        nightPriceDefault: stdNight
      });
      showToast('Đã lưu mốc giờ và bảng giá áp dụng thành công!', 'success');
      closePricePolicyModal();
      await loadPricePolicy();
      await loadCourts();
      if (typeof loadSchedule === 'function') await loadSchedule();
    } catch (err) {
      showToast(err.message || 'Không thể cập nhật bảng giá.', 'error');
    }
  };
  window._savePricePolicyHandler = window.savePricePolicy;

  // 7. Tab 5: Revenue Reports
  function renderRevenueChart(dailyRevenue) {
    const container = document.getElementById('revenue-chart-container');
    if (!container) return;

    if (!Array.isArray(dailyRevenue) || dailyRevenue.length === 0) {
      container.innerHTML = `
        <div class="w-full text-center py-12 text-slate-400 text-sm">
          <span class="material-symbols-outlined text-4xl text-slate-300 block mb-2">signal_cellular_nodata</span>
          Chưa có dữ liệu doanh thu 7 ngày gần nhất
        </div>`;
      return;
    }

    const maxRevenue = Math.max(...dailyRevenue.map(d => Number(d.totalRevenue) || 0), 100000);
    const maxBarHeight = 130;

    function formatShortRev(val) {
      const num = Number(val) || 0;
      if (num >= 1000000) {
        const m = (num / 1000000).toFixed(1);
        return (m.endsWith('.0') ? m.slice(0, -2) : m) + 'M';
      }
      if (num >= 1000) {
        return (num / 1000).toFixed(0) + 'k';
      }
      return num === 0 ? '0đ' : `${num}đ`;
    }

    const barsHtml = dailyRevenue.map(d => {
      const morn = Number(d.morningRevenue) || 0;
      const eve = Number(d.eveningRevenue) || 0;
      const total = Number(d.totalRevenue) || (morn + eve);
      const isToday = !!d.isToday;
      const label = d.dayLabel || (isToday ? 'Hôm nay' : 'T2');
      const dateText = d.dateLabel || d.date || '';

      let mornHeight = 0;
      let eveHeight = 0;
      if (total > 0) {
        const totalHeight = Math.max(14, Math.round((total / maxRevenue) * maxBarHeight));
        mornHeight = Math.round((morn / total) * totalHeight);
        eveHeight = totalHeight - mornHeight;
        if (morn > 0 && mornHeight < 6) mornHeight = 6;
        if (eve > 0 && eveHeight < 6) eveHeight = 6;
      } else {
        mornHeight = 4;
      }

      const totalLabel = formatShortRev(total);
      const tooltip = `Ngày: ${dateText} (${label})\n• Tối (16:00 - 22:00): ${formatCurrency(eve)}\n• Sáng (05:00 - 16:00): ${formatCurrency(morn)}\n• Tổng: ${formatCurrency(total)} (${d.bookingCount || 0} lượt đặt)`;

      if (isToday) {
        return `
          <div class="flex-1 flex flex-col items-center gap-2 h-full justify-end group cursor-pointer" title="${escapeHtml(tooltip)}">
            <div class="w-full flex flex-col items-center gap-1">
              <span class="text-xs font-bold text-secondary mb-0.5 px-2 py-0.5 rounded-full bg-secondary/15 transition-transform group-hover:scale-110">${totalLabel}</span>
              ${total > 0 ? `
                <div class="w-6 rounded-t-md bg-primary-container ${eve > 0 ? 'ring-2 ring-primary' : ''} transition-all duration-300 group-hover:opacity-90" style="height: ${eveHeight}px;"></div>
                <div class="w-6 rounded-b-md bg-secondary transition-all duration-300 group-hover:opacity-90" style="height: ${mornHeight}px;"></div>
              ` : `
                <div class="w-6 rounded-md bg-slate-200 transition-all" style="height: 6px;"></div>
              `}
            </div>
            <span class="text-xs font-bold text-primary mt-1 flex flex-col items-center">
              <span>Hôm nay</span>
              <span class="text-[10px] text-primary/70 font-normal">${escapeHtml(dateText)}</span>
            </span>
          </div>
        `;
      }

      return `
        <div class="flex-1 flex flex-col items-center gap-2 h-full justify-end group cursor-pointer" title="${escapeHtml(tooltip)}">
          <div class="w-full flex flex-col items-center gap-1">
            <span class="text-xs font-semibold text-outline mb-0.5 transition-transform group-hover:scale-110">${totalLabel}</span>
            ${total > 0 ? `
              <div class="w-6 rounded-t-md bg-primary-container transition-all duration-300 group-hover:opacity-90" style="height: ${eveHeight}px;"></div>
              <div class="w-6 rounded-b-md bg-secondary transition-all duration-300 group-hover:opacity-90" style="height: ${mornHeight}px;"></div>
            ` : `
              <div class="w-6 rounded-md bg-slate-200 transition-all" style="height: 6px;"></div>
            `}
          </div>
          <span class="text-xs font-semibold text-on-surface mt-1 flex flex-col items-center">
            <span>${escapeHtml(label)}</span>
            <span class="text-[10px] text-slate-400 font-normal">${escapeHtml(dateText)}</span>
          </span>
        </div>
      `;
    }).join('');

    container.innerHTML = `
      <div class="w-full max-w-2xl flex items-end justify-between gap-3 sm:gap-4 h-48 px-4 sm:px-6 pb-2">
        ${barsHtml}
      </div>
    `;
  }

  async function loadRevenue() {
    try {
      const report = await fetchOwnerRevenueReports(venueId);
      if (report) {
        const revKpi = document.getElementById('owner-kpi-revenue');
        const revTotal = document.getElementById('rev-total-amount');
        const revBookings = document.getElementById('rev-total-bookings');
        const revOccupancy = document.getElementById('rev-occupancy-rate');
        const revCompleted = document.getElementById('rev-completed-bookings');
        const revSplit = document.getElementById('rev-channel-split');

        const revStr = formatCurrency(report.totalRevenue || 0);
        if (revKpi) revKpi.textContent = revStr;
        if (revTotal) revTotal.textContent = revStr;
        if (revBookings) revBookings.textContent = `${report.totalBookings || 0} đơn`;
        if (revOccupancy) revOccupancy.textContent = (report.occupancyRate == null ? 'Chưa có số liệu' : `${report.occupancyRate}%`);
        if (revCompleted) revCompleted.textContent = `${report.completedBookings || 0} đơn hoàn tất / ${report.cancelledBookings || 0} đơn hủy`;
        if (revSplit) revSplit.textContent = `${report.onlineBookings || 0} Online • ${report.walkInBookings || 0} Trực tiếp`;

        renderRevenueChart(report.dailyRevenue);
      }
    } catch (err) {
      console.warn('Could not load revenue report:', err);
      renderRevenueChart([]);
    }
  }

  async function loadPricePolicy() {
    try {
      const pol = await fetchPricePolicy(venueId);
      if (pol) {
        const stdDay = pol.standardDayPrice ?? pol.dayPriceDefault ?? 80000;
        const stdNight = pol.standardNightPrice ?? pol.nightPriceDefault ?? 120000;
        const vipDay = pol.vipDayPrice ?? 120000;
        const vipNight = pol.vipNightPrice ?? 150000;
        const peakHour = pol.peakHourStart || '17:00';

        const stdM = document.getElementById('display-standard-morning-price');
        const stdE = document.getElementById('display-standard-evening-price');
        const vipM = document.getElementById('display-vip-morning-price');
        const vipE = document.getElementById('display-vip-evening-price');
        const morningEl = document.getElementById('display-morning-price');
        const eveningEl = document.getElementById('display-evening-price');

        if (stdM) stdM.textContent = formatCurrency(stdDay);
        if (stdE) stdE.textContent = formatCurrency(stdNight);
        if (vipM) vipM.textContent = formatCurrency(vipDay);
        if (vipE) vipE.textContent = formatCurrency(vipNight);
        if (morningEl) morningEl.textContent = formatCurrency(stdDay);
        if (eveningEl) eveningEl.textContent = formatCurrency(stdNight);

        // Update cutoff badges and time range labels on dashboard
        const badge = document.getElementById('display-cutoff-badge');
        const stdDayLabel = document.getElementById('display-standard-day-label');
        const stdNightLabel = document.getElementById('display-standard-night-label');
        const vipDayLabel = document.getElementById('display-vip-day-label');
        const vipNightLabel = document.getElementById('display-vip-night-label');

        if (badge) badge.textContent = `Mốc đổi giá: ${peakHour}`;
        if (stdDayLabel) stdDayLabel.textContent = `Trước ${peakHour}`;
        if (stdNightLabel) stdNightLabel.textContent = `Từ ${peakHour}`;
        if (vipDayLabel) vipDayLabel.textContent = `Trước ${peakHour}`;
        if (vipNightLabel) vipNightLabel.textContent = `Từ ${peakHour}`;
      }
    } catch (_) {}
  }

  // 8. Tab 6: Venue Settings & Legal Documents
  async function loadSettings() {
    if (!venueId) return;

    let settings = null;
    try {
      const res = await fetchOwnerSettings(venueId);
      settings = res?.data || res;
    } catch (err) {
      console.warn('Could not fetch settings from API, fallback to currentVenue:', err);
      settings = currentVenue;
    }

    const nameEl = document.getElementById('setting-venue-name');
    const phoneEl = document.getElementById('setting-venue-phone');
    const addrEl = document.getElementById('setting-venue-address');
    const openEl = document.getElementById('setting-venue-open');
    const closeEl = document.getElementById('setting-venue-close');

    if (nameEl) nameEl.value = settings?.name || currentVenue?.name || '';
    if (phoneEl) phoneEl.value = settings?.phoneNumber || currentVenue?.phoneNumber || '';
    if (addrEl) addrEl.value = fullAddress;

    const opOpen = settings?.openTime || currentVenue?.openTime || '05:00';
    const opClose = settings?.closeTime || currentVenue?.closeTime || '22:00';
    if (openEl) {
      openEl.value = opOpen;
      openEl.disabled = false;
      openEl.removeAttribute('title');
    }
    if (closeEl) {
      closeEl.value = opClose;
      closeEl.disabled = false;
      closeEl.removeAttribute('title');
    }

    // Image handling
    const imagePreviewEl = document.getElementById('setting-venue-image-preview');
    const imagePreviewEmptyEl = document.getElementById('setting-venue-image-empty');
    const imageLabelEl = document.getElementById('setting-venue-image-label');
    const imageUrlInput = document.getElementById('setting-venue-image-url');
    const fileInput = document.getElementById('setting-venue-file-input');
    const uploadStatus = document.getElementById('setting-venue-upload-status');

    let currentImg = String(settings?.imageUrl || settings?.HinhAnh || currentVenue?.imageUrl || currentVenue?.HinhAnh || '').trim();
    if (imageUrlInput) imageUrlInput.value = currentImg;

    function updateSettingImagePreview(imgSrc) {
      if (imgSrc) {
        if (imagePreviewEl) {
          imagePreviewEl.src = formatVenueImageUrl(imgSrc);
          imagePreviewEl.classList.remove('hidden');
        }
        if (imagePreviewEmptyEl) imagePreviewEmptyEl.classList.add('hidden');
        if (imageLabelEl) imageLabelEl.classList.remove('hidden');
      } else {
        if (imagePreviewEl) {
          imagePreviewEl.removeAttribute('src');
          imagePreviewEl.classList.add('hidden');
        }
        if (imagePreviewEmptyEl) imagePreviewEmptyEl.classList.remove('hidden');
        if (imageLabelEl) imageLabelEl.classList.add('hidden');
      }
    }

    updateSettingImagePreview(currentImg);

    if (fileInput && !fileInput.dataset.bound) {
      fileInput.dataset.bound = 'true';
      fileInput.addEventListener('change', async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
          showToast('Chỉ chấp nhận tệp định dạng JPG, PNG hoặc WEBP.', 'error');
          fileInput.value = '';
          return;
        }
        if (file.size > 5 * 1024 * 1024) {
          showToast('Dung lượng ảnh không được vượt quá 5MB.', 'error');
          fileInput.value = '';
          return;
        }

        try {
          if (uploadStatus) uploadStatus.textContent = 'Đang tải ảnh lên...';
          const uploadRes = await uploadOwnerVenueImage(venueId, file);
          const newUrl = uploadRes?.imageUrl || uploadRes?.data?.imageUrl;
          if (newUrl) {
            if (imageUrlInput) imageUrlInput.value = newUrl;
            updateSettingImagePreview(newUrl);
            if (uploadStatus) uploadStatus.textContent = 'Đã tải ảnh lên thành công!';
            if (currentVenue) {
              currentVenue.imageUrl = newUrl;
              const avatarEl = document.getElementById('dashboard-venue-avatar');
              const avatarEmptyEl = document.getElementById('dashboard-venue-avatar-empty');
              if (avatarEl) {
                avatarEl.src = formatVenueImageUrl(newUrl);
                avatarEl.classList.remove('hidden');
              }
              if (avatarEmptyEl) avatarEmptyEl.classList.add('hidden');
            }
            showToast('Tải lên ảnh sân thành công!', 'success');
          }
        } catch (err) {
          if (uploadStatus) uploadStatus.textContent = 'Tải ảnh thất bại.';
          showToast(err.message || 'Không thể tải ảnh lên.', 'error');
        } finally {
          fileInput.value = '';
        }
      });
    }

    // Load legal documents for this venue
    loadOwnerDocuments();
  }

  const btnSaveSettings = document.getElementById('btn-save-settings');
  if (btnSaveSettings) {
    btnSaveSettings.addEventListener('click', async () => {
      const name = document.getElementById('setting-venue-name')?.value.trim();
      const phone = document.getElementById('setting-venue-phone')?.value.trim();
      const openTime = document.getElementById('setting-venue-open')?.value.trim();
      const closeTime = document.getElementById('setting-venue-close')?.value.trim();
      const imageUrl = document.getElementById('setting-venue-image-url')?.value.trim();

      try {
        btnSaveSettings.disabled = true;
        const res = await updateOwnerSettings(venueId, {
          name: name || undefined,
          phoneNumber: phone,
          openTime: openTime || '05:00',
          closeTime: closeTime || '22:00',
          imageUrl: imageUrl || undefined
        });

        const updatedData = res?.data || res;
        if (currentVenue) {
          if (name) currentVenue.name = name;
          currentVenue.phoneNumber = phone;
          currentVenue.openTime = updatedData?.openTime || openTime || '05:00';
          currentVenue.closeTime = updatedData?.closeTime || closeTime || '22:00';
          if (imageUrl) {
            currentVenue.imageUrl = imageUrl;
            const avatarEl = document.getElementById('dashboard-venue-avatar');
            const avatarEmptyEl = document.getElementById('dashboard-venue-avatar-empty');
            if (avatarEl) {
              avatarEl.src = formatVenueImageUrl(imageUrl);
              avatarEl.classList.remove('hidden');
            }
            if (avatarEmptyEl) avatarEmptyEl.classList.add('hidden');
          }
          updateVenueOperatingStatusUI(currentVenue.operatingStatus);
        }

        showToast('Đã lưu thông tin cài đặt và hình ảnh sân thành công!', 'success');
      } catch (err) {
        showToast(err.message || 'Không thể lưu cài đặt.', 'error');
      } finally {
        btnSaveSettings.disabled = false;
      }
    });
  }

  const btnResetSettings = document.getElementById('btn-reset-settings');
  if (btnResetSettings) {
    btnResetSettings.addEventListener('click', () => {
      loadSettings();
      showToast('Đã khôi phục thông tin cài đặt!', 'info');
    });
  }

  // Legal Documents & Approval Management
  const DOC_NAME_MAP = {
    GIAY_PHEP_KINH_DOANH: 'Giấy phép đăng ký kinh doanh',
    CAN_CUOC_CONG_DAN: 'Căn cước công dân / Hộ chiếu',
    GIAY_UY_QUYEN: 'Giấy ủy quyền đại diện cơ sở',
    CHUNG_NHAN_KHAC: 'Chứng nhận / Tài liệu khác'
  };

  function updateVenueApprovalStatusUI() {
    const chip = document.getElementById('venue-approval-status-chip');
    const btnSubmit = document.getElementById('btn-submit-venue-approval');
    const hint = document.getElementById('venue-approval-hint');
    const status = currentVenue?.approvalStatus || 'CHO_DUYET';

    if (chip) {
      if (status === 'DA_DUYET') {
        chip.innerHTML = '<span class="px-3 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 border border-emerald-300 flex items-center gap-1"><span class="material-symbols-outlined text-sm">verified</span>Đã duyệt</span>';
      } else if (status === 'TU_CHOI') {
        chip.innerHTML = '<span class="px-3 py-1 rounded-full text-xs font-bold bg-rose-100 text-rose-800 border border-rose-300 flex items-center gap-1"><span class="material-symbols-outlined text-sm">cancel</span>Bị từ chối</span>';
      } else {
        chip.innerHTML = '<span class="px-3 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-800 border border-amber-300 flex items-center gap-1"><span class="material-symbols-outlined text-sm">hourglass_top</span>Chờ duyệt</span>';
      }
    }

    if (btnSubmit) {
      if (status === 'DA_DUYET') {
        btnSubmit.disabled = true;
        btnSubmit.classList.add('opacity-50', 'cursor-not-allowed');
        btnSubmit.title = 'Cơ sở đã được duyệt';
        if (hint) hint.textContent = 'Cơ sở đã được duyệt và đang hoạt động bình thường.';
      } else {
        btnSubmit.disabled = false;
        btnSubmit.classList.remove('opacity-50', 'cursor-not-allowed');
        if (hint) hint.textContent = 'Sau khi hoàn thiện thông tin và tài liệu, hãy gửi yêu cầu để Admin xét duyệt mở hoạt động.';
      }
    }
  }

  async function loadOwnerDocuments() {
    const tbody = document.getElementById('owner-documents-table-body');
    if (!tbody || !venueId) return;

    try {
      tbody.innerHTML = `
        <tr>
          <td colspan="4" class="px-4 py-4 text-center text-slate-400 text-xs">
            <div class="inline-flex items-center gap-2">
              <span class="inline-block w-4 h-4 border-2 border-primary border-t-transparent rounded-full animate-spin"></span>
              Đang tải danh sách tài liệu...
            </div>
          </td>
        </tr>
      `;

      const docs = await fetchOwnerVenueDocuments(venueId);
      updateVenueApprovalStatusUI();

      if (!Array.isArray(docs) || docs.length === 0) {
        tbody.innerHTML = `
          <tr>
            <td colspan="4" class="px-4 py-6 text-center text-slate-400 text-xs">
              Chưa có tài liệu pháp lý nào được tải lên. Vui lòng tải giấy phép kinh doanh bên trên.
            </td>
          </tr>
        `;
        return;
      }

      tbody.innerHTML = docs.map(doc => {
        const docName = DOC_NAME_MAP[doc.documentType] || doc.documentType || 'Tài liệu khác';
        const uploadTime = doc.uploadedAt ? new Date(doc.uploadedAt).toLocaleString('vi-VN') : '—';
        
        let badge = '';
        if (doc.status === 'HOP_LE') {
          badge = '<span class="px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">Hợp lệ</span>';
        } else if (doc.status === 'TU_CHOI') {
          badge = '<span class="px-2 py-0.5 rounded-full text-[11px] font-bold bg-rose-100 text-rose-800 border border-rose-200">Từ chối</span>';
        } else {
          badge = '<span class="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800 border border-amber-200">Chờ duyệt</span>';
        }

        const note = doc.rejectionReason ? `<span class="text-rose-600 font-medium">${escapeHtml(doc.rejectionReason)}</span>` : '<span class="text-slate-400">—</span>';

        return `
          <tr class="hover:bg-slate-50/80 transition-colors">
            <td class="px-4 py-3 font-semibold text-slate-800 flex items-center gap-2">
              <span class="material-symbols-outlined text-slate-400 text-base">description</span>
              <span>${escapeHtml(docName)}</span>
            </td>
            <td class="px-4 py-3 text-slate-600 whitespace-nowrap">${uploadTime}</td>
            <td class="px-4 py-3 text-center whitespace-nowrap">${badge}</td>
            <td class="px-4 py-3 text-xs leading-relaxed">${note}</td>
          </tr>
        `;
      }).join('');
    } catch (err) {
      console.warn('Could not load owner documents:', err);
      tbody.innerHTML = `
        <tr>
          <td colspan="4" class="px-4 py-4 text-center text-rose-500 text-xs">
            Không thể tải danh sách tài liệu (${escapeHtml(err.message)}).
          </td>
        </tr>
      `;
    }
  }

  const docUploadForm = document.getElementById('owner-doc-upload-form');
  if (docUploadForm) {
    docUploadForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const docType = document.getElementById('owner-doc-type')?.value || 'GIAY_PHEP_KINH_DOANH';
      const fileInput = document.getElementById('owner-doc-file');
      const file = fileInput?.files?.[0];

      if (!file) {
        showToast('Vui lòng chọn tệp tài liệu trước khi bấm tải lên.', 'warning');
        return;
      }
      if (file.size > 5 * 1024 * 1024) {
        showToast('Kích thước tệp vượt quá giới hạn 5 MB.', 'error');
        return;
      }

      const submitBtn = document.getElementById('btn-submit-owner-doc');
      try {
        if (submitBtn) {
          submitBtn.disabled = true;
          submitBtn.innerHTML = '<span class="material-symbols-outlined text-base animate-spin">refresh</span><span>Đang tải...</span>';
        }
        const res = await uploadOwnerVenueDocument(venueId, docType, file);
        showToast(res?.message || 'Tải lên tài liệu thành công, chờ Admin đối chiếu!', 'success');
        docUploadForm.reset();
        await loadOwnerDocuments();
      } catch (err) {
        showToast(err.message || 'Không thể tải lên tài liệu.', 'error');
      } finally {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.innerHTML = '<span class="material-symbols-outlined text-base">upload</span><span>Tải lên</span>';
        }
      }
    });
  }

  const btnRefreshDocs = document.getElementById('btn-refresh-owner-docs');
  if (btnRefreshDocs) {
    btnRefreshDocs.addEventListener('click', () => {
      loadOwnerDocuments();
      showToast('Đã làm mới danh sách tài liệu!', 'info');
    });
  }

  const btnSubmitApproval = document.getElementById('btn-submit-venue-approval');
  if (btnSubmitApproval) {
    btnSubmitApproval.addEventListener('click', async () => {
      if (currentVenue?.approvalStatus === 'DA_DUYET') {
        showToast('Cơ sở đã được phê duyệt hoạt động, không cần gửi lại!', 'info');
        return;
      }
      const ok = await showConfirmModal({
        title: 'Gửi hồ sơ xét duyệt',
        message: 'Xác nhận gửi hồ sơ cơ sở và các tài liệu đính kèm lên Quản trị viên để xét duyệt?',
        note: 'Sau khi gửi, thông tin cơ sở sẽ được Quản trị viên thẩm định và phê duyệt.',
        confirmText: 'Gửi xét duyệt',
        cancelText: 'Hủy bỏ',
        icon: 'send'
      });
      if (!ok) {
        return;
      }

      try {
        btnSubmitApproval.disabled = true;
        btnSubmitApproval.innerHTML = '<span class="material-symbols-outlined text-base animate-spin">refresh</span><span>Đang gửi...</span>';
        const res = await submitOwnerVenueForApproval(venueId);
        showToast(res?.message || 'Đã gửi hồ sơ cơ sở lên Admin chờ phê duyệt!', 'success');
        if (currentVenue) {
          currentVenue.approvalStatus = 'CHO_DUYET';
        }
        updateVenueStatusBadge('CHO_DUYET');
        updateVenueApprovalStatusUI();
      } catch (err) {
        showToast(err.message || 'Không thể gửi hồ sơ duyệt.', 'error');
      } finally {
        btnSubmitApproval.disabled = false;
        btnSubmitApproval.innerHTML = '<span class="material-symbols-outlined text-base">send</span><span>Gửi hồ sơ duyệt cơ sở</span>';
      }
    });
  }

  // 9. Tab 1: Schedule Matrix (Lịch đặt sân)
  let scheduleDate = new Date().toISOString().split('T')[0];
  let currentScheduleShift = 'all';
  let lastScheduleData = null;

  window.changeScheduleShift = function(shift) {
    currentScheduleShift = shift;
    document.querySelectorAll('#schedule-shift-filters .shift-btn').forEach(btn => {
      const s = btn.getAttribute('data-shift');
      if (s === shift) {
        btn.className = 'shift-btn px-2.5 py-1 rounded text-xs font-semibold transition-all bg-sky-600 text-white shadow-xs border border-sky-600';
      } else {
        btn.className = 'shift-btn px-2.5 py-1 rounded text-xs font-semibold transition-all text-slate-600 hover:text-slate-900 hover:bg-slate-200/60';
      }
    });
    if (lastScheduleData) {
      renderScheduleMatrix(lastScheduleData);
    }
  };

  const dateInput = document.getElementById('schedule-date-input');
  if (dateInput) {
    dateInput.value = scheduleDate;
    dateInput.addEventListener('change', () => {
      scheduleDate = dateInput.value;
      loadSchedule();
    });
  }

  window.changeScheduleDate = function(offset) {
    const d = new Date(scheduleDate);
    d.setDate(d.getDate() + offset);
    scheduleDate = d.toISOString().split('T')[0];
    if (dateInput) dateInput.value = scheduleDate;
    loadSchedule();
  };

  async function loadSchedule() {
    const grid = document.getElementById('schedule-matrix-grid');
    if (!grid) return;

    try {
      const data = await fetchOwnerSchedule(venueId, scheduleDate);
      lastScheduleData = data;
      renderScheduleMatrix(data);
    } catch (err) {
      console.warn('Could not load schedule:', err);
    }
  }

  function renderScheduleMatrix(scheduleData) {
    const grid = document.getElementById('schedule-matrix-grid');
    if (!grid) return;

    const courts = (scheduleData?.courts || []).filter(c => c.status !== 'AN' && c.status !== 'NGUNG_HOAT_DONG');

    // Dynamically build all 30-minute intervals based on venue operating hours or backend slots
    let allDaySlots = [];
    const firstCourtWithSlots = courts.find(c => Array.isArray(c.slots) && c.slots.length > 0);
    if (firstCourtWithSlots) {
      allDaySlots = firstCourtWithSlots.slots.map(s => {
        const start = s.startTime || s.time;
        let end = s.endTime;
        if (!end) {
          const [h, m] = start.split(':').map(Number);
          const totalM = h * 60 + m + 30;
          end = `${String(Math.floor(totalM / 60)).padStart(2, '0')}:${String(totalM % 60).padStart(2, '0')}`;
        }
        return `${start} - ${end}`;
      });
    }

    if (allDaySlots.length === 0) {
      const [openH, openM] = (currentVenue?.openTime || '05:00').split(':').map(Number);
      const [closeH, closeM] = (currentVenue?.closeTime || '22:00').split(':').map(Number);
      let cur = (isNaN(openH) ? 5 : openH) * 60 + (isNaN(openM) ? 0 : openM);
      const endLimit = (isNaN(closeH) ? 22 : closeH) * 60 + (isNaN(closeM) ? 0 : closeM);
      while (cur + 30 <= endLimit) {
        const startStr = `${String(Math.floor(cur / 60)).padStart(2, '0')}:${String(cur % 60).padStart(2, '0')}`;
        cur += 30;
        const endStr = `${String(Math.floor(cur / 60)).padStart(2, '0')}:${String(cur % 60).padStart(2, '0')}`;
        allDaySlots.push(`${startStr} - ${endStr}`);
      }
    }

    // Filter slots according to selected shift
    let displayTimes = allDaySlots;
    if (currentScheduleShift === 'morning') {
      displayTimes = allDaySlots.filter(t => t.split(' - ')[0] < '11:00');
    } else if (currentScheduleShift === 'afternoon') {
      displayTimes = allDaySlots.filter(t => {
        const s = t.split(' - ')[0];
        return s >= '11:00' && s < '17:00';
      });
    } else if (currentScheduleShift === 'evening') {
      displayTimes = allDaySlots.filter(t => t.split(' - ')[0] >= '17:00');
    }

    if (displayTimes.length === 0) {
      displayTimes = allDaySlots;
    }

    // Configure CSS Grid dynamically for the number of slots
    grid.style.display = 'grid';
    grid.style.gridTemplateColumns = `140px repeat(${displayTimes.length}, minmax(105px, 1fr))`;

    if (courts.length === 0) {
      grid.innerHTML = `
        <div class="p-2 font-label-sm text-[11px] uppercase tracking-wider text-slate-500 flex items-center justify-center bg-slate-100/70 border border-slate-200/70 rounded-md font-bold sticky left-0 z-10 bg-slate-100 shadow-2xs">
          SÂN / GIỜ
        </div>
        ${displayTimes.map(t => `<div class="p-2 text-center text-xs font-semibold text-slate-600 bg-white border border-slate-200/70 rounded-md whitespace-nowrap">${t}</div>`).join('')}
        <div class="py-10 text-center text-slate-500 text-xs bg-white rounded-lg border border-slate-200/70 flex flex-col items-center justify-center gap-1.5 mt-2" style="grid-column: 1 / -1;">
          <span class="material-symbols-outlined text-2xl text-slate-400">grid_off</span>
          <span class="font-semibold text-slate-700">Chưa có sân con nào trong cơ sở này.</span>
          <button type="button" onclick="switchTab('danh-sach-san')" class="text-primary hover:underline font-semibold mt-1 inline-flex items-center gap-1 bg-transparent border-0 cursor-pointer">
            <span class="material-symbols-outlined text-sm">add_circle</span> Bấm vào đây để thêm sân tại Danh sách sân
          </button>
        </div>
      `;
      return;
    }

    let html = `
      <div class="p-2 font-label-sm text-[11px] uppercase tracking-wider text-slate-500 flex items-center justify-center bg-slate-100/70 border border-slate-200/70 rounded-md font-bold sticky left-0 z-10 bg-slate-100 shadow-2xs">
        SÂN / GIỜ
      </div>
      ${displayTimes.map(t => `<div class="p-2 text-center text-xs font-semibold text-slate-600 bg-white border border-slate-200/70 rounded-md whitespace-nowrap">${t}</div>`).join('')}
    `;

    courts.forEach(court => {
      const isVip = court.courtName?.toUpperCase().includes('VIP') || court.courtType === 'VIP';
      const cId = court.courtId || court.id;
      html += `
        <div class="p-2 text-xs font-bold text-slate-900 bg-white border border-slate-200/70 rounded-md flex items-center justify-between font-sans sticky left-0 z-10 shadow-2xs">
          <span class="truncate">${escapeHtml(court.courtName)}</span>
          ${isVip ? '<span class="px-1.5 py-0.5 rounded text-[10px] font-extrabold uppercase tracking-wide bg-amber-100 text-amber-800 border border-amber-300/60 ml-1 shrink-0">VIP</span>' : ''}
        </div>
      `;

      displayTimes.forEach(timeLabel => {
        const startTime = timeLabel.split(' - ')[0];
        const slot = (court.slots || []).find(s => s.startTime === startTime || s.time === startTime);

        if (!slot || slot.status === 'AVAILABLE' || slot.status === 'TRONG') {
          html += `
            <button type="button" class="bg-surface-container-lowest border-2 border-dashed border-outline-variant text-outline hover:text-primary hover:border-primary p-2 rounded-lg text-center text-xs font-medium text-[11px] flex items-center justify-center cursor-pointer hover:bg-surface-container transition-all" onclick="openEmptySlotModal('${escapeHtml(court.courtName)}', '${timeLabel}', ${cId})">
              Trống
            </button>
          `;
        } else if (slot.status === 'WAITING' || slot.status === 'CHO_DUYET') {
          html += `
            <button type="button" class="bg-amber-50 text-amber-800 border border-amber-200 p-2 rounded-lg text-center font-semibold text-[11px] flex items-center justify-center cursor-pointer hover:bg-amber-100 transition-all" onclick="openBookingDetailModal('${slot.bookingId || 'BK'}', '${escapeHtml(slot.customerName || 'Khách')}', '${escapeHtml(slot.customerPhone || '')}', '${escapeHtml(court.courtName)}', '${timeLabel}', '${formatCurrency(slot.totalPrice || 130000)}', 'Chờ duyệt', 'VietQR', '', ${slot.bookingId || 0})">
              Chờ duyệt
            </button>
          `;
        } else if (slot.status === 'PLAYING' || slot.status === 'DANG_CHOI') {
          html += `
            <button type="button" class="bg-sky-50 border border-sky-300 text-sky-800 p-2 rounded-lg text-center font-semibold text-[11px] flex items-center justify-center cursor-pointer hover:bg-sky-100 transition-all" onclick="openBookingDetailModal('${slot.bookingId || 'BK'}', '${escapeHtml(slot.customerName || 'Khách')}', '${escapeHtml(slot.customerPhone || '')}', '${escapeHtml(court.courtName)}', '${timeLabel}', '${formatCurrency(slot.totalPrice || 130000)}', 'Đang chơi', 'Tại quầy', '', ${slot.bookingId || 0})">
              Đang chơi
            </button>
          `;
        } else if (slot.status === 'LOCKED' || slot.status === 'KHOA') {
          html += `
            <button type="button" class="bg-rose-50 border border-rose-200 text-rose-700 p-2 rounded-lg text-center font-semibold text-[11px] flex items-center justify-center cursor-not-allowed">
              Khóa
            </button>
          `;
        } else {
          html += `
            <button type="button" class="bg-slate-100/90 border border-slate-200 text-slate-700 font-semibold p-2 rounded-lg text-center text-[11px] flex items-center justify-center cursor-pointer hover:bg-slate-200/80 transition-all" onclick="openBookingDetailModal('${slot.bookingId || 'BK'}', '${escapeHtml(slot.customerName || 'Khách')}', '${escapeHtml(slot.customerPhone || '')}', '${escapeHtml(court.courtName)}', '${timeLabel}', '${formatCurrency(slot.totalPrice || 130000)}', 'Đã thanh toán', 'VietQR', '', ${slot.bookingId || 0})">
              Đã thanh toán
            </button>
          `;
        }
      });
    });

    grid.innerHTML = html;
  }

  // 10. Booking Detail Modal & Actions
  let currentModalBooking = {};

  function extractBookingId(obj) {
    if (obj?.id && !isNaN(parseInt(obj.id, 10))) return parseInt(obj.id, 10);
    const code = String(obj?.code || '');
    if (code.includes('-')) {
      const parts = code.split('-');
      const last = parseInt(parts[parts.length - 1], 10);
      if (!isNaN(last)) return last;
    }
    const rawNum = parseInt(code.replace(/[^0-9]/g, ''), 10);
    return isNaN(rawNum) ? 0 : rawNum;
  }

  window.openBookingDetailModal = function(code, customer, phone, court, time, amount, status, payment, note, id = null) {
    currentModalBooking = { id, code, customer, phone, court, time, amount, status, payment, note };
    document.getElementById('modal-detail-code').textContent = '#' + String(code).replace('#', '');
    document.getElementById('modal-detail-customer').textContent = customer;
    document.getElementById('modal-detail-phone').textContent = phone;
    document.getElementById('modal-detail-court').textContent = court;
    document.getElementById('modal-detail-time').textContent = `${time} (${scheduleDate})`;
    document.getElementById('modal-detail-amount').textContent = amount;
    document.getElementById('modal-detail-payment').textContent = payment;
    document.getElementById('modal-detail-note').textContent = note || '—';

    const banner = document.getElementById('modal-detail-status-banner');
    const statusText = document.getElementById('modal-detail-status-text');
    const btnApprove = document.getElementById('modal-btn-approve');
    const btnCheckin = document.getElementById('modal-btn-checkin');

    statusText.textContent = status;
    if (status === 'Chờ duyệt') {
      banner.className = 'p-3 rounded-xl flex items-center justify-between bg-amber-100 text-amber-900 border border-amber-300';
      btnApprove.style.display = 'inline-flex';
      btnCheckin.style.display = 'none';
    } else if (status === 'Đã thanh toán') {
      banner.className = 'p-3 rounded-xl flex items-center justify-between bg-surface-container-highest text-primary border border-primary/20';
      btnApprove.style.display = 'none';
      btnCheckin.style.display = 'inline-flex';
    } else {
      banner.className = 'p-3 rounded-xl flex items-center justify-between bg-surface-container text-on-surface';
      btnApprove.style.display = 'none';
      btnCheckin.style.display = 'none';
    }

    const modal = document.getElementById('booking-detail-modal');
    modal.classList.remove('hidden');
    modal.classList.add('flex');
  };

  window.closeBookingDetailModal = function() {
    const modal = document.getElementById('booking-detail-modal');
    if (modal) {
      modal.classList.add('hidden');
      modal.classList.remove('flex');
    }
  };

  window.handleDetailApprove = async function() {
    const id = extractBookingId(currentModalBooking);
    try {
      if (id) await approveOwnerBooking(id);
      showToast(`Đã duyệt đơn #${id} thành công!`, 'success');
      closeBookingDetailModal();
      await loadBookings();
      loadSchedule();
    } catch (err) {
      showToast(err.message || 'Không thể duyệt đơn.', 'error');
    }
  };

  window.handleDetailCheckin = async function() {
    const id = extractBookingId(currentModalBooking);
    try {
      if (id) await checkInOwnerBooking(id);
      showToast(`Khách đã check-in vào sân!`, 'success');
      closeBookingDetailModal();
      await loadBookings();
      loadSchedule();
    } catch (err) {
      showToast(err.message || 'Không thể check-in.', 'error');
    }
  };

  window.handleDetailCancel = async function() {
    const id = extractBookingId(currentModalBooking);
    const ok = await showConfirmModal({
      title: 'Xác nhận hủy đơn',
      message: `Bạn có chắc chắn muốn hủy đơn #${id}?`,
      note: 'Khung giờ đặt này sẽ được giải phóng trên lịch trực quan.',
      confirmText: 'Hủy đơn',
      cancelText: 'Quay lại',
      isDanger: true,
      icon: 'warning'
    });
    if (ok) {
      try {
        if (id) await rejectOwnerBooking(id, 'Hủy từ lịch trực quan');
        showToast(`Đã hủy đơn #${id}.`, 'info');
        closeBookingDetailModal();
        await loadBookings();
        loadSchedule();
      } catch (err) {
        showToast(err.message || 'Không thể hủy đơn.', 'error');
      }
    }
  };

  // 11. Empty Slot Modal & Manual Booking (Đặt tại chỗ)
  let activeEmptySlot = {};
  window.openEmptySlotModal = async function(courtName, timeLabel, courtId) {
    if (!ownerCourts || ownerCourts.length === 0) {
      try {
        ownerCourts = await fetchOwnerCourts(venueId);
      } catch (_) {}
    }
    const court = (ownerCourts || []).find(c => (c.id || c.courtId) === courtId);
    const peakHour = currentVenue?.peakHourStart || '17:00';
    const startTime = (timeLabel || '17:00').split(' - ')[0].trim();
    const isPeak = startTime >= peakHour;
    
    const dayPrice = Number(court?.dayPrice || 80000);
    const nightPrice = Number(court?.nightPrice || 120000);
    const slotPrice = isPeak ? Math.round(nightPrice / 2) : Math.round(dayPrice / 2);

    activeEmptySlot = {
      courtName,
      timeLabel,
      courtId: courtId || 1,
      slotPrice
    };

    const actionIcon = document.getElementById('slot-action-icon');
    if (actionIcon) actionIcon.textContent = 'add_circle';
    const actionTitle = document.getElementById('slot-action-title');
    if (actionTitle) actionTitle.textContent = 'Đặt sân tại chỗ: ' + courtName;

    const actionContent = document.getElementById('slot-action-content');
    if (actionContent) {
      actionContent.innerHTML = `
        <div class="flex justify-between"><span class="text-on-surface-variant">Sân:</span><strong class="text-primary font-bold">${escapeHtml(courtName)}</strong></div>
        <div class="flex justify-between"><span class="text-on-surface-variant">Khung giờ:</span><strong class="text-on-surface">${escapeHtml(timeLabel)} (${scheduleDate})</strong></div>
        <div class="flex justify-between items-center">
          <span class="text-on-surface-variant">Đơn giá:</span>
          <div class="text-right">
            <strong class="text-secondary font-bold text-sm" id="modalCustomerPrice">${formatCurrency(slotPrice)}</strong>
            <span class="text-[10px] text-slate-500 block">(${isPeak ? 'Giờ cao điểm: ' + formatCurrency(nightPrice) + '/h' : 'Giờ thường: ' + formatCurrency(dayPrice) + '/h'})</span>
          </div>
        </div>
        <div class="mt-2 pt-2 border-t border-surface-container flex flex-col gap-2">
          <div>
            <label class="block text-xs font-semibold mb-1 text-on-surface" for="manual-customer-name">Tên khách hàng:</label>
            <input type="text" id="manual-customer-name" placeholder="Ví dụ: Anh Nam" class="w-full px-3 py-1.5 rounded-lg border border-surface-container-highest bg-surface-container-lowest text-xs focus:ring-1 focus:ring-primary">
          </div>
          <div>
            <label class="block text-xs font-semibold mb-1 text-on-surface" for="manual-customer-phone">Số điện thoại:</label>
            <input type="text" id="manual-customer-phone" placeholder="0905..." class="w-full px-3 py-1.5 rounded-lg border border-surface-container-highest bg-surface-container-lowest text-xs focus:ring-1 focus:ring-primary">
          </div>
        </div>
      `;
    }

    const actionButtons = document.getElementById('slot-action-buttons');
    if (actionButtons) {
      actionButtons.innerHTML = `
        <button type="button" class="flex-1 py-2 px-3 rounded-lg bg-secondary text-on-secondary text-xs font-bold hover:bg-secondary/90 cursor-pointer" onclick="confirmManualBooking()">Xác nhận đặt slot</button>
        <button type="button" class="py-2 px-3 rounded-lg bg-surface-container text-xs text-on-surface font-semibold hover:bg-surface-container-high cursor-pointer" onclick="closeSlotActionModal()">Đóng</button>
      `;
    }

    const m = document.getElementById('slot-action-modal');
    if (m) {
      m.classList.remove('hidden');
      m.classList.add('flex');
    }
  };

  window.closeSlotActionModal = function() {
    const m = document.getElementById('slot-action-modal');
    if (m) {
      m.classList.add('hidden');
      m.classList.remove('flex');
    }
  };

  window.confirmManualBooking = async function() {
    const name = document.getElementById('manual-customer-name')?.value.trim() || 'Khách vãng lai';
    const phone = document.getElementById('manual-customer-phone')?.value.trim() || '0905000000';
    const parts = (activeEmptySlot.timeLabel || '17:00 - 17:30').split(' - ');
    const startTime = parts[0] || '17:00';
    const endTime = parts[1] || '17:30';
    const totalAmount = Number(activeEmptySlot.slotPrice) || 60000;

    try {
      await createManualBooking({
        courtId: activeEmptySlot.courtId,
        customerName: name,
        customerPhone: phone,
        useDate: scheduleDate,
        startTime,
        endTime,
        totalAmount
      });
      showToast('Đã giữ chỗ tại quầy thành công!', 'success');
      closeSlotActionModal();
      await loadBookings();
      loadSchedule();
    } catch (err) {
      showToast(err.message || 'Không thể tạo đơn đặt tại quầy.', 'error');
    }
  };

  // 12. Dynamic Emergency Lock / Unlock Integration
  const emergencyNoticeTemplates = {
    weather: 'CLB tạm ngưng hoạt động do thời tiết mưa bão ngập lụt, rất mong quý khách thông cảm.',
    power: 'CLB tạm dừng do sự cố mất điện lưới khu vực và kiểm tra hệ thống đèn chiếu sáng.',
    court_maintenance: 'Sân đang thực hiện bảo trì, khắc phục mặt thảm đột xuất để đảm bảo an toàn thi đấu.',
    event: 'Sân được trưng dụng khẩn cấp phục vụ sự kiện / giải đấu nội bộ.',
    other: 'CLB tạm ngưng hoạt động các sân được chọn vì lý do kỹ thuật phát sinh.'
  };

  let currentLockMode = 'lock';

  function updateEmergencyButtonUI() {
    const btn = document.getElementById('btn-emergency-lock');
    const icon = document.getElementById('btn-emergency-lock-icon');
    const text = document.getElementById('btn-emergency-lock-text');
    if (!btn || !icon || !text) return;

    const anyLocked = Array.isArray(ownerCourts) && ownerCourts.some(c => 
      c.status === 'BAO_TRI' || c.status === 'Khóa' || c.status === 'KHOA' || c.status === 'LOCKED'
    );

    if (anyLocked) {
      currentLockMode = 'unlock';
      icon.textContent = 'lock_open';
      text.textContent = 'Mở sân';
      btn.className = 'inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-emerald-300 bg-emerald-50 text-emerald-800 font-label-md text-xs font-bold hover:bg-emerald-100 transition-all shadow-xs';
    } else {
      currentLockMode = 'lock';
      icon.textContent = 'lock';
      text.textContent = 'Khóa sân';
      btn.className = 'inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-rose-300 bg-rose-50 text-rose-800 font-label-md text-xs font-bold hover:bg-rose-100 transition-all shadow-xs';
    }
  }

  function renderEmergencyCourtsGrid() {
    const grid = document.getElementById('emergency-courts-grid');
    if (!grid) return;
    if (!Array.isArray(ownerCourts) || ownerCourts.length === 0) {
      grid.innerHTML = '<div class="col-span-full py-4 text-center text-slate-400">Chưa có sân con nào trong hệ thống.</div>';
      return;
    }

    const mode = document.querySelector('input[name="emergency-mode"]:checked')?.value || 'custom';
    const action = document.getElementById('emergency-action-type')?.value || currentLockMode || 'lock';

    grid.innerHTML = ownerCourts.map(c => {
      const cid = c.id || c.courtId;
      const cname = c.name || `Sân ${cid}`;
      const isLocked = c.status === 'BAO_TRI' || c.status === 'Khóa' || c.status === 'KHOA' || c.status === 'LOCKED';

      let isChecked = false;
      if (mode === 'all') {
        isChecked = true;
      } else if (action === 'unlock') {
        isChecked = isLocked;
      } else {
        isChecked = !isLocked;
      }

      return `
        <label class="p-2.5 rounded-xl border ${isLocked ? 'border-rose-300 bg-rose-50/50 hover:border-rose-400' : 'border-slate-200 bg-white hover:border-sky-400'} cursor-pointer flex flex-col gap-1 transition-all court-select-item" id="emergency-court-item-${cid}">
          <div class="flex items-center justify-between">
            <span class="font-bold text-xs ${isLocked ? 'text-rose-700' : 'text-slate-800'}">${escapeHtml(cname)}</span>
            <input type="checkbox" name="target-court" value="${cid}" class="emergency-court-cb text-rose-600 rounded focus:ring-0" ${isChecked ? 'checked' : ''}>
          </div>
          <span class="text-[10px] font-bold ${isLocked ? 'text-rose-600' : 'text-emerald-600'} flex items-center gap-1">
            <span class="w-1.5 h-1.5 rounded-full ${isLocked ? 'bg-rose-500' : 'bg-emerald-500'}"></span>
            ${isLocked ? 'Đang khóa' : 'Đang mở'}
          </span>
        </label>
      `;
    }).join('');
  }

  window.openEmergencyModal = async function(forcedMode) {
    const m = document.getElementById('emergency-lock-modal');
    if (!m) return;

    if (!ownerCourts || ownerCourts.length === 0) {
      await loadCourts();
    }

    const mode = forcedMode || currentLockMode || 'lock';
    const actionInput = document.getElementById('emergency-action-type');
    if (actionInput) actionInput.value = mode;

    const modalTitle = document.getElementById('emergency-modal-title');
    const modalIcon = document.getElementById('emergency-modal-icon');
    const iconWrap = document.getElementById('emergency-modal-icon-wrap');
    const submitBtn = document.getElementById('btn-emergency-submit');
    const submitText = document.getElementById('emergency-submit-text');
    const submitIcon = document.getElementById('emergency-submit-icon');
    const reasonHeader = document.getElementById('emergency-reason-header');
    const reasonSelectWrap = document.getElementById('emergency-reason-select-wrapper');
    const reasonSelect = document.getElementById('emergency-reason-select');
    const noticeText = document.getElementById('emergency-notice-text');
    const timeSection = document.getElementById('emergency-time-section');

    // Default dates
    const now = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const startStr = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}`;
    const endToday = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T22:00`;

    const startInput = document.getElementById('emergency-time-start');
    const endInput = document.getElementById('emergency-time-end');
    if (startInput) startInput.value = startStr;
    if (endInput) endInput.value = endToday;

    // Default mode
    const customRadio = document.getElementById('emergency-mode-custom');
    if (customRadio) customRadio.checked = true;

    if (mode === 'unlock') {
      if (modalTitle) modalTitle.textContent = 'Mở Khóa Sân';
      if (modalIcon) modalIcon.textContent = 'lock_open';
      if (iconWrap) iconWrap.className = 'w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shadow-xs';
      if (reasonHeader) reasonHeader.textContent = '2. Thông báo mở lại sân';
      if (reasonSelectWrap) reasonSelectWrap.classList.add('hidden');
      if (timeSection) timeSection.classList.add('hidden');
      if (noticeText) noticeText.value = 'CLB đã khắc phục xong sự cố và mở cửa đón khách thi đấu bình thường.';
      if (submitBtn) submitBtn.className = 'py-2.5 px-5 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 transition-all flex items-center gap-1.5 shadow-xs cursor-pointer';
      if (submitIcon) submitIcon.textContent = 'lock_open';
      if (submitText) submitText.textContent = 'Xác nhận Mở sân';
    } else {
      if (modalTitle) modalTitle.textContent = 'Khóa Sân';
      if (modalIcon) modalIcon.textContent = 'lock';
      if (iconWrap) iconWrap.className = 'w-10 h-10 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shadow-xs';
      if (reasonHeader) reasonHeader.textContent = '2. Lý do sự cố';
      if (reasonSelectWrap) reasonSelectWrap.classList.remove('hidden');
      if (timeSection) timeSection.classList.remove('hidden');
      if (reasonSelect) reasonSelect.value = 'weather';
      if (noticeText) noticeText.value = emergencyNoticeTemplates.weather;
      if (submitBtn) submitBtn.className = 'py-2.5 px-5 rounded-xl bg-rose-600 text-white text-xs font-bold hover:bg-rose-700 transition-all flex items-center gap-1.5 shadow-xs cursor-pointer';
      if (submitIcon) submitIcon.textContent = 'warning';
      if (submitText) submitText.textContent = 'Xác nhận Khóa sân';
    }

    renderEmergencyCourtsGrid();

    m.classList.remove('hidden');
    m.classList.add('flex');
    m.style.display = 'flex';
  };

  window.closeEmergencyModal = function() {
    const m = document.getElementById('emergency-lock-modal');
    if (m) {
      m.classList.add('hidden');
      m.classList.remove('flex');
      m.style.display = 'none';
    }
  };

  document.getElementById('emergency-reason-select')?.addEventListener('change', (e) => {
    const noticeText = document.getElementById('emergency-notice-text');
    if (noticeText && emergencyNoticeTemplates[e.target.value]) {
      noticeText.value = emergencyNoticeTemplates[e.target.value];
    }
  });

  document.querySelectorAll('input[name="emergency-mode"]').forEach(radio => {
    radio.addEventListener('change', (e) => {
      const mode = e.target.value;
      const cbs = document.querySelectorAll('.emergency-court-cb');
      if (mode === 'all') {
        cbs.forEach(cb => cb.checked = true);
      } else {
        const action = document.getElementById('emergency-action-type')?.value || currentLockMode || 'lock';
        cbs.forEach(cb => {
          const item = cb.closest('.court-select-item');
          const isLocked = item?.querySelector('.bg-rose-500') !== null;
          cb.checked = action === 'unlock' ? isLocked : !isLocked;
        });
      }
    });
  });

  const emergencyForm = document.getElementById('emergency-lock-form');
  if (emergencyForm) {
    emergencyForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const mode = emergencyForm.querySelector('input[name="emergency-mode"]:checked')?.value || 'custom';
      let targetIds = [];
      if (mode === 'all') {
        targetIds = ownerCourts.map(c => c.id || c.courtId);
      } else {
        emergencyForm.querySelectorAll('input[name="target-court"]:checked').forEach(cb => {
          targetIds.push(parseInt(cb.value, 10));
        });
      }

      if (targetIds.length === 0) {
        showToast('Vui lòng chọn ít nhất một sân để thao tác.', 'error');
        return;
      }

      const action = document.getElementById('emergency-action-type')?.value === 'unlock' ? 'UNLOCK' : 'LOCK';
      const reasonSelect = document.getElementById('emergency-reason-select')?.value || 'weather';
      const noticeText = document.getElementById('emergency-notice-text')?.value?.trim() || '';
      const startTimeVal = action === 'LOCK' ? document.getElementById('emergency-time-start')?.value : null;
      const endTimeVal = action === 'LOCK' ? document.getElementById('emergency-time-end')?.value : null;

      const submitBtn = document.getElementById('btn-emergency-submit');
      const submitText = document.getElementById('emergency-submit-text');
      const originalText = submitText?.textContent || 'Xác nhận';

      try {
        if (submitBtn) submitBtn.disabled = true;
        if (submitText) submitText.textContent = 'Đang xử lý...';

        const payload = {
          courtIds: targetIds,
          action,
          reason: action === 'LOCK' ? reasonSelect : 'Khắc phục sự cố - Mở lại sân',
          noticeText: noticeText,
          startTime: startTimeVal ? new Date(startTimeVal).toISOString() : null,
          endTime: endTimeVal ? new Date(endTimeVal).toISOString() : null,
          autoRefund: true
        };

        const res = await emergencyLockCourts(payload);
        showToast(res?.message || `Đã ${action === 'LOCK' ? 'khóa' : 'mở khóa'} thành công ${targetIds.length} sân!`, 'success');
        
        closeEmergencyModal();
        await Promise.all([loadCourts(), loadSchedule()]);
      } catch (err) {
        showToast(err.message || 'Không thể thực hiện thao tác khẩn cấp.', 'error');
      } finally {
        if (submitBtn) submitBtn.disabled = false;
        if (submitText) submitText.textContent = originalText;
      }
    });
  }

  // Initial load
  await loadSchedule();
  loadBookings();
  loadCourts();
  loadRevenue();
  loadPricePolicy();
  loadSettings();
  refreshOwnerNotifications();

  // Handle direct tab navigation via query parameter or URL hash
  const urlParams = new URLSearchParams(window.location.search);
  const targetTab = urlParams.get('tab') || window.location.hash.replace('#', '');
  if (targetTab && typeof window.switchTab === 'function') {
    window.switchTab(targetTab);
  }
});
