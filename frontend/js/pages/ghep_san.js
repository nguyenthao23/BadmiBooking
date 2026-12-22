/* Matchmaking (Giao lưu & Ghép sân) Page Logic - 100% Real Backend API Integration */

import { showToast } from '../components/toast.js';
import { openModal, closeModal, initModals, showConfirmModal, showAlertModal } from '../components/modal.js';
import { initNav } from '../components/nav.js';
import { getCurrentUser, getToken, getProfile, resolveApiUrl, enforceRoleAccess, updateCurrentSessionUser } from '../services/auth.js';
import { escapeHtml, formatCurrency, formatDate, bindPhoneInput, validatePhoneDetailed } from '../utils/format.js';
import { formatVenueImageUrl } from '../utils/venue-images.js';
import {
  fetchMatches,
  createMatch,
  applyMatch,
  cancelMatchApply,
  fetchMatchRequests,
  approveMatchRequest,
  rejectMatchRequest,
  removeMatchMember,
  deleteMatch,
  fetchVenues,
  fetchCourtsByVenue,
  closeMatchSession,
  lockMatchSession,
  payRemainingMatchSession,
  fetchCourtAvailability,
  fetchMatchSessionPayments,
  initializePayment,
  updateUserProfile
} from '../services/api.js';

document.addEventListener('DOMContentLoaded', async () => {
  // Mount shared header with 'match' active
  await initNav('match');

  const session = await getProfile().catch(() => null);
  const user = session?.user;
  if (!enforceRoleAccess(user)) {
    return;
  }

  initModals();

  const matchGrid = document.getElementById('match-grid');
  const matchTabs = document.getElementById('match-tabs');
  const filterSkillSelect = document.getElementById('filter-skill');
  const mySessionsBadge = document.getElementById('my-sessions-badge');
  const myRequestsBadge = document.getElementById('my-requests-badge');

  // Modals & Forms
  const modalManage = document.getElementById('modal-manage-requests');
  const modalManageSummary = document.getElementById('modal-manage-summary');
  const modalPendingList = document.getElementById('modal-pending-list');
  const modalAcceptedList = document.getElementById('modal-accepted-list');
  const pendingCountLabel = document.getElementById('pending-count-label');
  const acceptedCountLabel = document.getElementById('accepted-count-label');

  const btnOpenCreate = document.getElementById('btn-open-create-match');
  const modalCreate = document.getElementById('modal-create-match');
  const formCreate = document.getElementById('form-create-match');

  const modalApply = document.getElementById('modal-apply-match');
  const formApply = document.getElementById('form-apply-match');
  const applySessionIdInput = document.getElementById('apply-session-id');
  const applySessionSummary = document.getElementById('apply-session-summary');
  const applySkillSelect = document.getElementById('apply-skill');
  const applyNoteTextarea = document.getElementById('apply-note');

  const urlParams = new URLSearchParams(window.location.search);
  const paymentParam = urlParams.get('payment');
  const validParam = urlParams.get('valid');
  const gatewayCodeParam = urlParams.get('gatewayCode');
  const txnRefParam = urlParams.get('txnRef');

  let initialTab = urlParams.get('tab');
  if (paymentParam === 'success' || (validParam === '1' && (gatewayCodeParam === '00' || !gatewayCodeParam))) {
    initialTab = 'my-sessions';
  }
  let activeTab = (initialTab && ['all', 'my-sessions', 'my-requests'].includes(initialTab)) ? initialTab : 'all';
  if (initialTab && matchTabs) {
    matchTabs.querySelectorAll('.match-tab').forEach(b => {
      b.classList.toggle('active', b.dataset.tab === initialTab);
    });
  }

  // Hiển thị thông báo khi quay lại từ luồng thanh toán VNPAY
  if (paymentParam === 'success' || (validParam === '1' && (gatewayCodeParam === '00' || !gatewayCodeParam))) {
    showToast('Thanh toán thành công! Bạn đã hoàn tất đóng tiền cho phiên ghép sân.', 'success');
    showAlertModal({
      title: 'Thanh toán thành công!',
      message: 'Hệ thống đã ghi nhận phần thanh toán của bạn cho phiên ghép sân. Bạn có thể theo dõi tiến độ các thành viên và trạng thái phiên tại đây.',
      icon: 'verified'
    });
    const cleanUrl = new URL(window.location.href);
    cleanUrl.searchParams.delete('payment');
    cleanUrl.searchParams.delete('valid');
    cleanUrl.searchParams.delete('gatewayCode');
    cleanUrl.searchParams.delete('txnRef');
    cleanUrl.searchParams.set('tab', 'my-sessions');
    window.history.replaceState({}, '', cleanUrl.href);
  } else if (validParam === '1' && gatewayCodeParam && gatewayCodeParam !== '00') {
    showToast('Giao dịch thanh toán chưa thành công hoặc đã bị hủy từ cổng VNPAY.', 'error');
    const cleanUrl = new URL(window.location.href);
    cleanUrl.searchParams.delete('payment');
    cleanUrl.searchParams.delete('valid');
    cleanUrl.searchParams.delete('gatewayCode');
    cleanUrl.searchParams.delete('txnRef');
    cleanUrl.searchParams.set('tab', 'my-sessions');
    window.history.replaceState({}, '', cleanUrl.href);
  }

  let activeSkillFilter = '';
  let currentlyManagingSessionId = null;
  let allSessions = [];
  let cachedVenues = [];
  let cachedCourtsForVenue = [];
  let availabilityCheckTimer = null;
  let hasSlotConflict = false;

  // Determine current user
  function getLoggedUser() {
    return getCurrentUser();
  }

  // 1. Fetch Real Sessions from Backend
  async function loadSessionsFromBackend() {
    try {
      const params = {};
      if (activeSkillFilter) params.skillLevel = activeSkillFilter;
      const data = await fetchMatches(params);
      allSessions = Array.isArray(data) ? data : [];
      renderMatchSessions();
    } catch (err) {
      console.warn('Could not load match sessions:', err);
      allSessions = [];
      renderMatchSessions();
    }
  }

  // Helper: Format avatar image or initials cleanly
  function formatAvatar(name, avatarUrl) {
    const safeName = (name || 'Người dùng').trim();
    const isDefaultAvatar = !avatarUrl || /user_avatar\.png|\/assets\/images\/avatar\.png/i.test(String(avatarUrl));
    const source = isDefaultAvatar ? '../assets/images/avatar.png' : resolveApiUrl(avatarUrl);
    if (typeof source === 'string' && (source.startsWith('http') || source.startsWith('/') || source.startsWith('./') || source.startsWith('../'))) {
      return `<img src="${escapeHtml(source)}" alt="${escapeHtml(safeName)}" style="width:100%; height:100%; object-fit:cover; border-radius:50%;" onerror="this.onerror=null;this.src='../assets/images/avatar.png'">`;
    }
    return `<img src="../assets/images/avatar.png" alt="${escapeHtml(safeName)}" style="width:100%; height:100%; object-fit:cover; border-radius:50%;">`;
  }

  // Helper: Kiểm tra phiên ghép sân đã bị hủy, hết hạn hoặc đã đóng/kết thúc
  function isSessionCancelledOrClosed(s) {
    if (!s) return true;
    const cancelledStatuses = ['DA_HUY', 'HET_HAN', 'DA_DONG', 'TU_CHOI', 'CANCELLED', 'CLOSED'];
    if (cancelledStatuses.includes(s.status)) return true;

    const rawDate = s.date || s.matchDate || s.useDate;
    const rawStart = s.startTime || (s.time ? s.time.split('-')[0].trim() : null);
    if (rawDate && rawStart) {
      const matchStart = new Date(`${rawDate}T${rawStart.length === 5 ? `${rawStart}:00` : rawStart}`);
      if (!Number.isNaN(matchStart.getTime())) {
        const cutoffTime = new Date(matchStart.getTime() - 60 * 60 * 1000);
        // Quá hạn chốt danh sách / hoàn tất thanh toán (tối thiểu 1 tiếng trước giờ bắt đầu)
        if (s.status === 'MO' && Date.now() >= cutoffTime.getTime()) {
          return true;
        }
      }
    }

    // Nếu phiên đã quá thời gian kết thúc hoặc ngày thi đấu đã qua
    if (rawDate) {
      const rawEnd = s.endTime || (s.time && s.time.includes('-') ? s.time.split('-')[1].trim() : (rawStart || '23:59'));
      const matchEnd = new Date(`${rawDate}T${rawEnd.length === 5 ? `${rawEnd}:00` : rawEnd}`);
      if (!Number.isNaN(matchEnd.getTime()) && Date.now() >= matchEnd.getTime()) {
        return true;
      }
    }

    return false;
  }

  // Calculate Badges for Tabs
  function updateTabBadges() {
    const user = getLoggedUser();
    if (!user) {
      if (mySessionsBadge) mySessionsBadge.style.display = 'none';
      if (myRequestsBadge) myRequestsBadge.style.display = 'none';
      return;
    }

    // 1. My Sessions pending count
    let totalMyPending = 0;
    allSessions.forEach(s => {
      if (isSessionCancelledOrClosed(s)) return;
      const hostId = s.host?.id || s.hostId;
      if (hostId === user.userId || s.isHost) {
        const count = s.pendingRequestsCount !== undefined
          ? s.pendingRequestsCount
          : (s.requests || []).filter(r => r.status === 'CHO_DUYET').length;
        totalMyPending += count;
      }
    });

    if (mySessionsBadge) {
      mySessionsBadge.textContent = totalMyPending;
      mySessionsBadge.style.display = totalMyPending > 0 ? 'inline-flex' : 'none';
      if (totalMyPending > 0) {
        mySessionsBadge.style.background = '#ef4444';
        mySessionsBadge.style.color = '#ffffff';
      }
    }

    // 2. My Requests count
    let myRequestsCount = 0;
    allSessions.forEach(s => {
      if (isSessionCancelledOrClosed(s)) return;
      const hasReq = (s.requests || []).some(r => r.userId === user.userId && r.status !== 'DA_RUT') || (s.myRequestStatus && s.myRequestStatus !== 'DA_RUT');
      if (hasReq) myRequestsCount++;
    });

    if (myRequestsBadge) {
      myRequestsBadge.textContent = myRequestsCount;
      myRequestsBadge.style.display = myRequestsCount > 0 ? 'inline-flex' : 'none';
    }
  }

  // Helper: Format session time and date
  function formatSessionTimeWithDate(session) {
    if (!session) return '';
    const timeStr = session.time || (session.startTime && session.endTime ? `${session.startTime} - ${session.endTime}` : (session.startTime || ''));
    const rawDate = session.date || session.matchDate || session.useDate;
    const formattedDate = formatDate(rawDate);
    if (timeStr && formattedDate) {
      if (timeStr.includes(formattedDate)) return timeStr;
      return `${timeStr} • ${formattedDate}`;
    }
    return timeStr || formattedDate || '';
  }

  // Helper: Calculate court pricing based on day/night rate with 17:00 cutoff
  function calculateCourtPricing(dayRate, nightRate, startStr, endStr, cutoffHour = 17) {
    if (!dayRate || !nightRate || !startStr || !endStr || startStr >= endStr) return 0;
    const [startH, startM] = startStr.split(':').map(Number);
    const [endH, endM] = endStr.split(':').map(Number);
    if (isNaN(startH) || isNaN(startM) || isNaN(endH) || isNaN(endM)) return 0;

    const startMinutes = startH * 60 + startM;
    const endMinutes = endH * 60 + endM;
    const cutoffMinutes = cutoffHour * 60; // 17:00 = 1020 minutes

    let total = 0;
    for (let m = startMinutes; m < endMinutes; m += 30) {
      const isNight = m >= cutoffMinutes;
      const hourlyRate = isNight ? nightRate : dayRate;
      total += Math.round(hourlyRate / 2);
    }
    return total;
  }

  // Real-time Price Estimation and Conflict Check
  function updatePriceAndAvailability() {
    const courtSelect = document.getElementById('match-court');
    const selectedOption = courtSelect?.options[courtSelect?.selectedIndex];
    const courtId = Number(courtSelect?.value || 0);
    const dayPrice = Number(selectedOption?.dataset?.dayPrice || 0);
    const nightPrice = Number(selectedOption?.dataset?.nightPrice || dayPrice || 0);

    const date = document.getElementById('match-date')?.value;
    const start = document.getElementById('match-start-time')?.value;
    const end = document.getElementById('match-end-time')?.value;
    const totalSlots = Math.max(2, Number(document.getElementById('match-total-slots')?.value || 4));

    const priceCard = document.getElementById('match-price-preview-card');
    const totalAmountEl = document.getElementById('preview-total-amount');
    const totalSlotsEl = document.getElementById('preview-total-slots');
    const perPersonEl = document.getElementById('preview-per-person');
    const conflictAlert = document.getElementById('match-conflict-alert');
    const conflictMsg = document.getElementById('match-conflict-message');
    const submitBtn = document.getElementById('btn-submit-create-match');

    // 1. Calculate and update price preview
    if (courtId && start && end && start < end && dayPrice > 0) {
      const totalAmount = calculateCourtPricing(dayPrice, nightPrice, start, end);
      const perPerson = Math.round(totalAmount / totalSlots);

      if (totalAmountEl) totalAmountEl.textContent = `${new Intl.NumberFormat('vi-VN').format(totalAmount)} ₫`;
      if (totalSlotsEl) totalSlotsEl.textContent = totalSlots;
      if (perPersonEl) perPersonEl.textContent = `${new Intl.NumberFormat('vi-VN').format(perPerson)} ₫`;
      if (priceCard) priceCard.style.display = 'block';
    } else {
      if (priceCard) priceCard.style.display = 'none';
    }

    // 2. Conflict check (debounced)
    if (availabilityCheckTimer) clearTimeout(availabilityCheckTimer);

    if (!courtId || !date || !start || !end || start >= end) {
      hasSlotConflict = false;
      if (conflictAlert) conflictAlert.style.display = 'none';
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.title = '';
      }
      return;
    }

    availabilityCheckTimer = setTimeout(async () => {
      try {
        const result = await fetchCourtAvailability(courtId, date);
        const slots = Array.isArray(result) ? result : (result?.data || []);

        const hasOverlapConflict = slots.some(slot => {
          const slotStart = slot.startTime || slot.time || slot.GioBatDau;
          const slotEnd = slot.endTime || slot.GioKetThuc;
          if (!slotStart || !slotEnd) return false;

          const overlaps = slotStart < end && slotEnd > start;
          if (!overlaps) return false;

          const isUnavailable = !slot.isAvailable || slot.status === 'BOOKED' || slot.status === 'LOCKED' || slot.ConTrong === false;
          return isUnavailable;
        });

        if (hasOverlapConflict) {
          hasSlotConflict = true;
          if (conflictAlert) {
            conflictAlert.style.display = 'block';
            if (conflictMsg) {
              conflictMsg.textContent = `Khung giờ ${start} - ${end} ngày ${date} đã có người đặt hoặc đang được giữ chỗ.`;
            }
          }
          if (submitBtn) {
            submitBtn.disabled = true;
            submitBtn.title = 'Khung giờ này đã có người đặt sân';
          }
        } else {
          hasSlotConflict = false;
          if (conflictAlert) conflictAlert.style.display = 'none';
          if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.title = '';
          }
        }
      } catch (err) {
        console.warn('Could not check court availability:', err);
        hasSlotConflict = false;
        if (conflictAlert) conflictAlert.style.display = 'none';
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.title = '';
        }
      }
    }, 350);
  }

  // 2. Render Match Sessions Grid
  function renderMatchSessions() {
    updateTabBadges();
    const user = getLoggedUser();

    // Lọc bỏ các phiên ghép sân đã bị hủy hoặc đã đóng
    const activeSessions = allSessions.filter(s => !isSessionCancelledOrClosed(s));

    // Filter by Active Tab
    let filtered = activeSessions.filter(s => {
      const hostId = s.host?.id || s.hostId;
      const isHost = (user && (hostId === user.userId || s.isHost));
      const hasReq = user && s.myRequestStatus !== 'DA_RUT' && ((s.requests || []).some(r => r.userId === user.userId && r.status !== 'DA_RUT') || Boolean(s.myRequestStatus && s.myRequestStatus !== 'DA_RUT'));

      if (activeTab === 'my-sessions') {
        return isHost;
      }
      if (activeTab === 'my-requests') {
        return hasReq;
      }
      return true;
    });

    // Filter by Skill Level
    if (activeSkillFilter) {
      filtered = filtered.filter(s => (s.skillLevel || '').toLowerCase().includes(activeSkillFilter.toLowerCase()));
    }

    if (filtered.length === 0) {
      let emptyMsg = 'Chưa có phiên ghép sân nào.';
      if (activeTab === 'my-sessions') emptyMsg = 'Bạn chưa tạo phiên ghép sân nào. Hãy bấm "Mở phiên ghép mới" ở trên nhé!';
      if (activeTab === 'my-requests') emptyMsg = 'Bạn chưa đăng ký tham gia phiên ghép sân nào.';
      if (activeSkillFilter) emptyMsg = `Không tìm thấy phiên ghép nào phù hợp với trình độ "${activeSkillFilter}".`;

      matchGrid.innerHTML = `
        <div style="grid-column: 1 / -1; text-align: center; padding: 48px 0; color: #64748b;">
          <span class="material-symbols-outlined" style="font-size: 48px; color: #cbd5e1; margin-bottom: 8px;">sports_tennis</span>
          <p style="font-size: 16px; font-weight: 700; color: #0f172a; margin-bottom: 4px;">${emptyMsg}</p>
          <p style="font-size: 13.5px;">Giao lưu cầu lông giúp nâng cao trình độ và kết nối thêm nhiều bạn bè.</p>
        </div>
      `;
      return;
    }

    matchGrid.innerHTML = filtered.map(s => {
      const hostId = s.host?.id || s.hostId;
      const hostName = s.host?.name || s.hostName || 'Chủ phòng';

      const isHost = Boolean(user && (hostId === user.userId || s.isHost));
      const isFacilityManager = Boolean(user && (user.role === 'ADMIN' || user.role === 'CHU_SAN' || (Array.isArray(user.roles) && (user.roles.includes('ADMIN') || user.roles.includes('CHU_SAN')))));
      const canManage = Boolean(isHost || isFacilityManager);
      const myRequest = user ? (s.requests || []).find(r => r.userId === user.userId) : null;
      const myReqStatus = s.myRequestStatus || myRequest?.status;

      const members = s.members || [];
      const isAcceptedMember = Boolean(user && (members.some(m => m.id === user.userId) || myReqStatus === 'DA_CHAP_NHAN' || myReqStatus === 'DA_DUYET'));
      const totalSlots = Number(s.totalSlots || 0);
      const currentSlots = Number(s.currentSlots ?? (members.length || Math.max(0, totalSlots - Number(s.neededSlots || 0))));
      const isFull = currentSlots >= totalSlots || Number(s.neededSlots || 0) <= 0;
      const percent = Math.min(100, Math.round((currentSlots / totalSlots) * 100));

      const matchStart = new Date(`${s.date || s.matchDate}T${s.startTime}:00`);
      const cutoffTime = new Date(matchStart.getTime() - 60 * 60 * 1000);
      const isPastCutoff = s.status === 'MO' && !Number.isNaN(cutoffTime.getTime()) && Date.now() >= cutoffTime.getTime();

      const isPhaseCollecting = s.status === 'MO' && !isPastCutoff;
      const isPhaseLocked = s.status === 'DU_NGUOI' || s.status === 'CHO_THANH_TOAN';
      const isPhaseWaitingApproval = s.status === 'CHO_XAC_NHAN';
      const isPhaseConfirmed = s.status === 'DA_XAC_NHAN';
      const isPhaseCancelled = s.status === 'DA_HUY' || s.status === 'HET_HAN' || s.status === 'DA_DONG' || isPastCutoff;

      const feeLabel = Number.isFinite(Number(s.estimatedFee)) && s.estimatedFee !== null
        ? `${new Intl.NumberFormat('vi-VN').format(Number(s.estimatedFee))} đ/người`
        : 'Tính khi chốt danh sách';
      const pendingCount = s.pendingRequestsCount !== undefined
        ? s.pendingRequestsCount
        : (s.requests || []).filter(r => r.status === 'CHO_DUYET').length;

      // Header Slot Badge
      let slotBadgeHtml = '';
      if (isPhaseConfirmed) {
        slotBadgeHtml = `<span class="match-slot-badge mine" style="background:#dcfce7; color:#15803d; border-color:#bbf7d0;"><span class="material-symbols-outlined" style="font-size:14px;">verified</span> Đã chốt &amp; Sẵn sàng</span>`;
      } else if (isPhaseWaitingApproval) {
        slotBadgeHtml = `<span class="match-slot-badge" style="background:#e0f2fe; color:#0369a1; border:1px solid #bae6fd;"><span class="material-symbols-outlined" style="font-size:14px;">hourglass_top</span> Chờ chủ sân duyệt</span>`;
      } else if (isPhaseLocked) {
        slotBadgeHtml = `<span class="match-slot-badge" style="background:#fef3c7; color:#b45309; border:1px solid #fde68a;"><span class="material-symbols-outlined" style="font-size:14px;">payments</span> Chờ thanh toán</span>`;
      } else if (isPastCutoff) {
        slotBadgeHtml = `<span class="match-slot-badge full" style="background:#fee2e2; color:#b91c1c;"><span class="material-symbols-outlined" style="font-size:14px;">cancel</span> Quá hạn chốt (Đã hủy)</span>`;
      } else if (isPhaseCancelled) {
        slotBadgeHtml = `<span class="match-slot-badge full" style="background:#fee2e2; color:#b91c1c;"><span class="material-symbols-outlined" style="font-size:14px;">cancel</span> Đã đóng / Hủy</span>`;
      } else if (isHost) {
        slotBadgeHtml = `<span class="match-slot-badge mine">Phiên của bạn</span>`;
      } else if (isFull) {
        slotBadgeHtml = `<span class="match-slot-badge full"><span class="material-symbols-outlined" style="font-size:14px;">check_circle</span> Đã đủ người</span>`;
      } else {
        slotBadgeHtml = `<span class="match-slot-badge need"><span class="material-symbols-outlined" style="font-size:14px;">person_add</span> Cần thêm ${s.neededSlots || (totalSlots - currentSlots)}</span>`;
      }

      // Footer Action Block
      let footerHtml = '';

      if (isPhaseConfirmed) {
        // CASE: Confirmed & Paid
        footerHtml = `
          <div style="width: 100%;">
            <div style="display:flex; align-items:center; gap:8px; padding:10px 14px; background:#f0fdf4; border:1px solid #bbf7d0; border-radius:10px; color:#15803d; font-size:13px; font-weight:600; margin-bottom:8px;">
              <span class="material-symbols-outlined" style="font-size: 20px; flex-shrink: 0;">sports_tennis</span>
              <span>Phiên đã xác nhận &amp; chủ sân đã duyệt! Sẵn sàng thi đấu.</span>
            </div>
            <div style="display:flex; gap:8px; width:100%;">
              <button type="button" class="btn-match-action btn-view-match-payments" data-session-id="${s.id}" style="flex:1;">
                <span class="material-symbols-outlined" style="font-size: 18px;">receipt_long</span>
                <span>Xem chi tiết thanh toán</span>
              </button>
            </div>
          </div>
        `;
      } else if (isPhaseWaitingApproval) {
        // CASE: Paid fully, waiting for owner approval
        footerHtml = `
          <div style="width: 100%;">
            <div style="display:flex; align-items:center; gap:8px; padding:10px 14px; background:#eff6ff; border:1px solid #bfdbfe; border-radius:10px; color:#1d4ed8; font-size:13px; font-weight:600; margin-bottom:8px;">
              <span class="material-symbols-outlined" style="font-size: 20px; flex-shrink: 0;">hourglass_top</span>
              <span>Đã thanh toán đủ! Đang chờ chủ sân duyệt.</span>
            </div>
            <div style="display:flex; gap:8px; width:100%;">
              <button type="button" class="btn-match-action btn-view-match-payments" data-session-id="${s.id}" style="flex:1;">
                <span class="material-symbols-outlined" style="font-size: 18px;">receipt_long</span>
                <span>Xem chi tiết thanh toán</span>
              </button>
            </div>
          </div>
        `;
      } else if (isPhaseLocked) {
        // CASE: Phase 2 - Locked / Payment Window (30 mins)
        if (isHost) {
          footerHtml = `
            <div class="match-card-actions" style="display: flex; flex-direction: column; gap: 8px; width: 100%;">
              <button type="button" class="btn-match-action btn-view-match-payments" data-session-id="${s.id}" style="background:#16a34a; color:#fff; width:100%; font-weight:700;">
                <span class="material-symbols-outlined" style="font-size: 18px;">credit_card</span>
                <span>Thanh toán phần của tôi (VNPAY)</span>
              </button>
              <button type="button" class="btn-match-action btn-pay-remaining" data-session-id="${s.id}" style="width:100%; font-weight:700;" title="Đóng thay phần tiền các thành viên chưa thanh toán">
                <span class="material-symbols-outlined" style="font-size: 18px;">payments</span>
                <span>Đóng thay phần còn thiếu</span>
              </button>
              <div style="display: flex; gap: 8px; width: 100%;">
                <button type="button" class="btn-match-action manage btn-manage-session" data-session-id="${s.id}" style="flex:1; min-width:0;">
                  <span class="material-symbols-outlined" style="font-size: 18px;">group</span>
                  <span>Quản lý thành viên</span>
                </button>
                <button type="button" class="btn-match-action btn-delete-session" data-session-id="${s.id}" title="Giải tán phiên">
                  <span class="material-symbols-outlined" style="font-size: 18px;">delete</span>
                </button>
              </div>
            </div>
          `;
        } else if (isAcceptedMember) {
          footerHtml = `
            <div style="width: 100%;">
              <div style="padding: 10px 12px; background: #fefce8; border: 1px solid #fef08a; border-radius: 8px; font-size: 12.5px; color: #854d0e; margin-bottom: 8px;">
                <strong>Đã chốt danh sách!</strong> Vui lòng hoàn tất thanh toán phần của bạn trước giờ chơi 1 tiếng.
              </div>
              <button type="button" class="btn-match-action btn-view-match-payments" data-session-id="${s.id}" style="background:#16a34a; color:#fff; width:100%; font-weight:700;">
                <span class="material-symbols-outlined" style="font-size: 18px;">credit_card</span>
                <span>Thanh toán phần của tôi (VNPAY)</span>
              </button>
            </div>
          `;
        } else {
          footerHtml = `
            <div class="banner-status-pending" style="width: 100%; text-align: center;">
              <span>Phiên đã chốt danh sách và đang trong thời gian thanh toán.</span>
            </div>
          `;
        }
      } else if (isPhaseCollecting) {
        // CASE: Phase 1 - Collecting players ('MO')
        if (canManage) {
          footerHtml = `
            <div class="match-card-actions" style="display: flex; flex-direction: column; gap: 8px; width: 100%;">
              ${currentSlots >= 2 ? `
                <button type="button" class="btn-match-action btn-close-session" data-session-id="${s.id}" title="Chốt danh sách và chia tiền" style="background:#0284c7; color:#fff; width: 100%; font-weight: 700;">
                  <span class="material-symbols-outlined" style="font-size: 18px;">lock</span>
                  <span>Chốt phiên &amp; Mở thanh toán</span>
                </button>
              ` : ''}
              <div style="display: flex; gap: 8px; width: 100%;">
                <button type="button" class="btn-match-action manage btn-manage-session" data-session-id="${s.id}" style="flex: 1; min-width: 0;">
                  <span class="material-symbols-outlined" style="font-size: 18px;">how_to_reg</span>
                  <span>Quản lý thành viên ${pendingCount > 0 ? `<b style="background:#ef4444; color:#fff; font-size:11px; padding:2px 7px; border-radius:9999px; margin-left:4px; font-weight: 800;">${pendingCount} chờ duyệt</b>` : ''}</span>
                </button>
                <button type="button" class="btn-match-action btn-delete-session" data-session-id="${s.id}" title="Giải tán phiên">
                  <span class="material-symbols-outlined" style="font-size: 18px;">delete</span>
                </button>
              </div>
            </div>
          `;
        } else if (isAcceptedMember) {
          footerHtml = `
            <div class="banner-status-accepted" style="width: 100%;">
              <div class="accepted-title-row">
                <span class="material-symbols-outlined" style="font-size: 18px;">verified</span>
                <span>Bạn đã được nhận vào đội thi đấu!</span>
              </div>
              <div style="font-size: 12px; color: #475569; margin: 6px 0 8px 0; background: #f8fafc; padding: 6px 10px; border-radius: 6px; line-height: 1.4;">
                <span class="material-symbols-outlined" style="font-size: 14px; vertical-align: -2px; color: #0284c7;">info</span>
                Đang gom người... Cổng thanh toán VNPAY sẽ mở sau khi chủ kèo chốt danh sách.
              </div>
              <div style="font-size: 12px; color: #475569; margin-top: 6px; display: flex; align-items: center; gap: 6px; background: #f8fafc; padding: 6px 10px; border-radius: 6px; border: 1px dashed #cbd5e1;">
                <span class="material-symbols-outlined" style="font-size: 16px; color: #f59e0b;">lock</span>
                <span>Bạn đã được duyệt vào đội. Nếu cần rút lui, vui lòng liên hệ chủ sân / chủ phiên.</span>
              </div>
            </div>
          `;
        } else if (myReqStatus === 'CHO_DUYET') {
          footerHtml = `
            <div class="banner-status-pending" style="width: 100%;">
              <div style="display:flex; align-items:center; gap:6px;">
                <span class="material-symbols-outlined" style="font-size: 17px; animation: spin 3s linear infinite;">hourglass_top</span>
                <span>Đang chờ chủ phòng duyệt...</span>
              </div>
              <button type="button" class="btn-cancel-request" data-session-id="${s.id}">Hủy yêu cầu</button>
            </div>
          `;
        } else if (myReqStatus === 'DA_TU_CHOI' || myReqStatus === 'TU_CHOI') {
          footerHtml = `
            <div class="banner-status-rejected" style="width: 100%;">
              <span class="material-symbols-outlined" style="font-size: 18px;">cancel</span>
              <span>Chủ phòng đã từ chối yêu cầu tham gia này.</span>
            </div>
          `;
        } else if (isFull) {
          footerHtml = `
            <button type="button" class="btn-match-action disabled" disabled style="width: 100%;">
              <span class="material-symbols-outlined" style="font-size: 18px;">lock</span>
              <span>Phiên này đã đủ người</span>
            </button>
          `;
        } else {
          footerHtml = `
            <button type="button" class="btn-match-action primary btn-apply-session" data-session-id="${s.id}" style="width: 100%;">
              <span class="material-symbols-outlined" style="font-size: 18px;">group_add</span>
              <span>Xin tham gia phiên này</span>
            </button>
          `;
        }
      } else {
        // CASE: Cancelled / Closed / Expired
        footerHtml = `
          <div class="banner-status-rejected" style="width: 100%;">
            <span>Phiên ghép sân đã kết thúc hoặc bị hủy.</span>
          </div>
        `;
      }

      // Contact block: Only show member phone numbers if host or approved member
      let contactBlockHtml = '';
      if (isHost || isAcceptedMember) {
        contactBlockHtml = `
          <div class="match-contact-panel" style="margin-top: 10px; background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 10px; padding: 10px 12px;">
            <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px;">
              <div style="font-size: 12.5px; font-weight: 700; color: #166534; display: flex; align-items: center; gap: 5px;">
                <span class="material-symbols-outlined" style="font-size: 16px; color: #16a34a;">phone_in_talk</span>
                <span>Liên hệ trao đổi trong phiên</span>
              </div>
              <span style="font-size: 11px; background: #dcfce7; color: #15803d; padding: 1px 7px; border-radius: 9999px; font-weight: 700; border: 1px solid #86efac;">
                Đã vào phiên
              </span>
            </div>
            <div style="display: flex; flex-direction: column; gap: 6px;">
              ${members.map(m => {
                const mIsHost = m.isHost || m.id === hostId;
                return `
                  <div style="display: flex; align-items: center; justify-content: space-between; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 8px; padding: 6px 8px; gap: 6px;">
                    <div style="display: flex; align-items: center; gap: 6px; min-width: 0;">
                      <div class="host-avatar-circle" style="width: 26px; height: 26px; font-size: 11px; flex-shrink: 0;">
                        ${formatAvatar(m.name, m.avatar)}
                      </div>
                      <div style="min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">
                        <span style="font-weight: 700; font-size: 12.5px; color: #0f172a;">${escapeHtml(m.name)}</span>
                        ${mIsHost ? '<span style="font-size: 10px; background: #e0f2fe; color: #0284c7; padding: 1px 5px; border-radius: 9999px; margin-left: 2px; font-weight: 600;">Chủ</span>' : ''}
                      </div>
                    </div>
                    <div style="display: flex; align-items: center; gap: 4px; flex-shrink: 0;">
                      ${m.phone ? `
                        <a href="tel:${escapeHtml(m.phone)}" class="btn-call-member" style="display: inline-flex; align-items: center; gap: 3px; background: #16a34a; color: #ffffff; font-size: 11.5px; font-weight: 700; padding: 3px 8px; border-radius: 6px; text-decoration: none;" title="Gọi điện">
                          <span class="material-symbols-outlined" style="font-size: 14px;">call</span>
                          <span>${escapeHtml(m.phone)}</span>
                        </a>
                        <button type="button" class="btn-copy-phone" data-phone="${escapeHtml(m.phone)}" style="display: inline-flex; align-items: center; background: #f1f5f9; border: 1px solid #cbd5e1; color: #475569; padding: 3px 5px; border-radius: 6px; cursor: pointer;" title="Sao chép số điện thoại">
                          <span class="material-symbols-outlined" style="font-size: 14px;">content_copy</span>
                        </button>
                      ` : '<span style="font-size: 11px; color: #94a3b8; font-style: italic;">Chưa có SĐT</span>'}
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          </div>
        `;
      } else {
        contactBlockHtml = `
          <div style="margin-top: 8px; font-size: 11.5px; color: #64748b; background: #f8fafc; border: 1px dashed #cbd5e1; border-radius: 8px; padding: 6px 10px; display: flex; align-items: center; gap: 6px;">
            <span class="material-symbols-outlined" style="font-size: 15px; color: #94a3b8; flex-shrink: 0;">lock</span>
            <span>Số điện thoại sẽ hiển thị sau khi bạn được duyệt vào phiên.</span>
          </div>
        `;
      }

      return `
        <article class="match-card" data-session-id="${s.id}">
          <div class="match-card__header">
            <span class="match-card__tag">${escapeHtml(s.areaName || 'Khu vực chưa cập nhật')}</span>
            ${slotBadgeHtml}
          </div>

          <h3 class="match-card__venue">${escapeHtml(s.venue || 'Thông tin sân đang cập nhật')}</h3>

          <div class="match-meta-list">
            <div class="match-meta-item">
              <span class="material-symbols-outlined" style="color: #0284c7;">schedule</span>
              <span>Thời gian: <strong>${escapeHtml(formatSessionTimeWithDate(s))}</strong></span>
            </div>
            ${isPhaseCollecting && !Number.isNaN(cutoffTime.getTime()) ? `
            <div class="match-meta-item">
              <span class="material-symbols-outlined" style="color: #ea580c;">timer</span>
              <span>Hạn chốt phiên: <strong style="color: #c2410c;">Trước ${cutoffTime.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}</strong></span>
            </div>` : ''}
            <div class="match-meta-item">
              <span class="material-symbols-outlined" style="color: #eab308;">sports_tennis</span>
              <span>Trình độ: <strong>${escapeHtml(s.skillLevel || 'Mọi trình độ')}</strong></span>
            </div>
            <div class="match-meta-item">
              <span class="material-symbols-outlined" style="color: #10b981;">payments</span>
              <span>Chi phí: <strong>${escapeHtml(feeLabel)}</strong></span>
            </div>
          </div>

          <!-- Host Info Box -->
          <div class="match-host-box">
            <div class="host-avatar-circle">${formatAvatar(hostName, s.host?.avatar)}</div>
            <div class="host-info-text">
              <div class="host-name-row">
                <span>${escapeHtml(hostName)}</span>
                <span class="host-badge-pill">${isHost ? 'Tôi (Chủ phòng)' : 'Chủ phòng'}</span>
              </div>
            </div>
          </div>

          <!-- Note / Description -->
          <div class="match-desc-box">
            ${escapeHtml(s.description || 'Chủ phiên chưa thêm mô tả.')}
          </div>

          <!-- Slots Progress -->
          <div class="match-slots-progress">
            <div class="slots-progress-header">
              <span>Thành viên: ${currentSlots}/${totalSlots}</span>
            </div>
            <div class="slots-progress-bar">
              <div class="slots-progress-fill" style="width: ${percent}%;"></div>
            </div>
          </div>

          ${contactBlockHtml}

          <!-- Card Footer Action -->
          <div class="match-card__footer">
            ${footerHtml}
          </div>
        </article>
      `;
    }).join('');
  }

  // 3. Tab Switching Handlers
  matchTabs.addEventListener('click', (e) => {
    const tabBtn = e.target.closest('.match-tab');
    if (!tabBtn) return;

    matchTabs.querySelectorAll('.match-tab').forEach(b => b.classList.remove('active'));
    tabBtn.classList.add('active');

    activeTab = tabBtn.dataset.tab;
    renderMatchSessions();
  });

  // Skill filter
  filterSkillSelect.addEventListener('change', () => {
    activeSkillFilter = filterSkillSelect.value;
    loadSessionsFromBackend();
  });

  // 4. Modal 1: Open Manage Requests Modal (For Host)
  async function openManageModal(sessionId) {
    const session = allSessions.find(s => s.id === sessionId || s.id == sessionId);
    if (!session) return;

    currentlyManagingSessionId = sessionId;

    modalManageSummary.innerHTML = `
      <h4>${escapeHtml(session.venue || session.venueName || 'Phiên ghép sân')}</h4>
      <p>Thời gian: <strong>${escapeHtml(formatSessionTimeWithDate(session))}</strong> • Trình độ: <strong>${escapeHtml(session.skillLevel || 'Trung bình')}</strong></p>
      <p style="margin-top: 4px;">Chi phí dự kiến: <strong>${Number.isFinite(Number(session.estimatedFee)) && session.estimatedFee !== null ? `${new Intl.NumberFormat('vi-VN').format(Number(session.estimatedFee))} đ/người` : 'Tính khi chốt danh sách'}</strong></p>
    `;

    // Fetch live requests from Backend
    try {
      const requests = await fetchMatchRequests(sessionId);
      session.requests = Array.isArray(requests) ? requests : [];
    } catch (_) {}

    const pendingRequests = (session.requests || []).filter(r => r.status === 'CHO_DUYET');
    pendingCountLabel.textContent = `${pendingRequests.length} người`;
    pendingCountLabel.className = pendingRequests.length > 0 ? 'badge badge--warning' : 'badge';

    if (pendingRequests.length === 0) {
      modalPendingList.innerHTML = `
        <div style="text-align: center; padding: 20px; color: #94a3b8; font-size: 13px; background: #f8fafc; border-radius: 10px;">
          Hiện không có yêu cầu nào đang chờ duyệt.
        </div>
      `;
    } else {
      modalPendingList.innerHTML = pendingRequests.map(r => {
        const applicantName = r.name || r.userName || 'Người chơi';
        const applicantSkill = r.skill || r.userLevel || 'Trung bình';
        const applicantNote = r.note || '';
        const applicantPhone = r.phone || r.userPhone || '';

        return `
          <div class="request-item-card" data-req-id="${r.id}">
            <div class="applicant-info">
              <div class="applicant-avatar">${formatAvatar(applicantName, r.avatar || r.userAvatar)}</div>
              <div class="applicant-details">
                <div class="applicant-name">
                  <span>${escapeHtml(applicantName)}</span>
                  <span class="badge" style="font-size: 11px; font-weight: 700; background: #e0f2fe; color: #0284c7;">${escapeHtml(applicantSkill)}</span>
                </div>
                ${applicantPhone ? `
                  <div style="font-size: 12px; color: #16a34a; font-weight: 600; display: flex; align-items: center; gap: 4px; margin-top: 2px;">
                    <span class="material-symbols-outlined" style="font-size: 14px;">call</span>
                    <a href="tel:${escapeHtml(applicantPhone)}" style="color: inherit; text-decoration: none;">${escapeHtml(applicantPhone)}</a>
                  </div>
                ` : ''}
                ${applicantNote ? `<div class="applicant-note">"${escapeHtml(applicantNote)}"</div>` : ''}
              </div>
            </div>
            <div class="applicant-actions">
              <button type="button" class="btn-approve" data-req-id="${r.id}" title="Chấp nhận người chơi này vào đội">
                <span class="material-symbols-outlined" style="font-size:16px;">check</span>
                <span>Chấp nhận</span>
              </button>
              <button type="button" class="btn-reject" data-req-id="${r.id}" title="Từ chối yêu cầu">
                <span class="material-symbols-outlined" style="font-size:16px;">close</span>
                <span>Từ chối</span>
              </button>
            </div>
          </div>
        `;
      }).join('');
    }

    // Accepted members list
    const members = session.members || [];
    acceptedCountLabel.textContent = `${members.length} người`;

    modalAcceptedList.innerHTML = members.map(m => {
      const isHost = m.isHost || m.id === (session.host?.id || session.hostId);

      return `
        <div class="accepted-member-row" style="display: flex; align-items: center; justify-content: space-between; padding: 8px 12px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; margin-bottom: 6px;">
          <div style="display:flex; align-items:center; gap:8px;">
            <div class="host-avatar-circle" style="width:32px; height:32px; font-size:12px; flex-shrink:0;">
              ${formatAvatar(m.name, m.avatar)}
            </div>
            <div>
              <div style="font-weight: 700; color: #0f172a; display:flex; align-items:center; gap:6px;">
                <span>${escapeHtml(m.name)}</span>
                ${isHost ? '<span style="font-size:10px; background:#e0f2fe; color:#0284c7; padding:1px 6px; border-radius:9999px;">Chủ phòng</span>' : ''}
              </div>
              ${m.phone ? `
                <div style="font-size: 12px; color: #16a34a; font-weight: 600; display: flex; align-items: center; gap: 4px; margin-top: 2px;">
                  <span class="material-symbols-outlined" style="font-size: 14px;">call</span>
                  <a href="tel:${escapeHtml(m.phone)}" style="color: inherit; text-decoration: none;">${escapeHtml(m.phone)}</a>
                </div>
              ` : '<div style="font-size: 11.5px; color: #94a3b8;">Chưa cập nhật SĐT</div>'}
            </div>
          </div>
          <div style="display:flex; align-items:center; gap:6px;">
            ${m.phone ? `
              <a href="tel:${escapeHtml(m.phone)}" class="btn-sm-call" style="display:inline-flex; align-items:center; gap:4px; background:#16a34a; color:#fff; font-size:11.5px; font-weight:700; padding:4px 8px; border-radius:6px; text-decoration:none;" title="Gọi điện">
                <span class="material-symbols-outlined" style="font-size:14px;">call</span>
                <span>Gọi</span>
              </a>
              <button type="button" class="btn-copy-phone" data-phone="${escapeHtml(m.phone)}" style="background:#f1f5f9; border:1px solid #cbd5e1; color:#475569; padding:4px 6px; border-radius:6px; cursor:pointer;" title="Sao chép SĐT">
                <span class="material-symbols-outlined" style="font-size:14px;">content_copy</span>
              </button>
            ` : ''}
            ${!isHost ? `
              <button type="button" class="btn-remove-member" data-member-id="${m.id}" data-member-name="${escapeHtml(m.name)}" style="background:#fee2e2; border:1px solid #fecaca; color:#dc2626; padding:4px 8px; border-radius:6px; cursor:pointer; font-size:11.5px; font-weight:600; display:inline-flex; align-items:center; gap:3px;" title="Xóa người này khỏi phiên ghép">
                <span class="material-symbols-outlined" style="font-size:14px;">person_remove</span>
                <span>Xóa</span>
              </button>
            ` : ''}
          </div>
        </div>
      `;
    }).join('');

    openModal(modalManage);
  }

  // 5. Handle Host Actions: Approve, Reject & Remove Member
  modalManage.addEventListener('click', async (e) => {
    const btnApprove = e.target.closest('.btn-approve');
    const btnReject = e.target.closest('.btn-reject');
    const btnRemove = e.target.closest('.btn-remove-member');
    if (!btnApprove && !btnReject && !btnRemove) return;

    if (btnRemove) {
      const memberId = parseInt(btnRemove.dataset.memberId, 10);
      const memberName = btnRemove.dataset.memberName || 'thành viên này';
      const confirmed = await showConfirmModal({
        title: 'Xóa người khỏi phiên ghép',
        message: `Bạn có chắc chắn muốn xóa "${memberName}" khỏi phiên ghép sân này không? Vị trí sẽ được mở lại cho người khác đăng ký.`,
        confirmText: 'Xóa thành viên',
        cancelText: 'Hủy bỏ'
      });
      if (!confirmed) return;

      try {
        await removeMatchMember(currentlyManagingSessionId, memberId);
        showToast(`Đã xóa ${memberName} khỏi phiên ghép sân.`, 'success');
        window.dispatchEvent(new CustomEvent('badmi:refresh-notifications'));
        await loadSessionsFromBackend();
        await openManageModal(currentlyManagingSessionId);
      } catch (err) {
        showToast(err.message || 'Không thể xóa thành viên khỏi phiên.', 'error');
      }
      return;
    }

    const reqId = parseInt((btnApprove || btnReject).dataset.reqId, 10);

    if (btnApprove) {
      try {
        await approveMatchRequest(currentlyManagingSessionId, reqId);
        showToast('Đã chấp nhận người chơi vào đội thi đấu!', 'success');
        window.dispatchEvent(new CustomEvent('badmi:refresh-notifications'));
        await loadSessionsFromBackend();
        await openManageModal(currentlyManagingSessionId);
      } catch (err) {
        showToast(err.message || 'Không thể chấp nhận yêu cầu.', 'error');
      }
    } else if (btnReject) {
      try {
        await rejectMatchRequest(currentlyManagingSessionId, reqId);
        showToast('Đã từ chối yêu cầu tham gia.', 'info');
        window.dispatchEvent(new CustomEvent('badmi:refresh-notifications'));
        await loadSessionsFromBackend();
        await openManageModal(currentlyManagingSessionId);
      } catch (err) {
        showToast(err.message || 'Không thể từ chối yêu cầu.', 'error');
      }
    }
  });

  // 6. Modal 2: Apply to Join Session
  function openApplyModal(sessionId) {
    const user = getLoggedUser();
    if (!user) {
      showToast('Vui lòng đăng nhập để gửi yêu cầu tham gia.', 'info');
      setTimeout(() => { window.location.href = 'dang_nhap.html'; }, 600);
      return;
    }

    const session = allSessions.find(s => s.id === sessionId || s.id == sessionId);
    if (!session) return;

    applySessionIdInput.value = sessionId;

    const hostName = session.host?.name || session.hostName || 'Chủ phòng';
    applySessionSummary.innerHTML = `
      <h4>${escapeHtml(session.venue || session.venueName || 'Phiên ghép sân')}</h4>
      <p>Thời gian: <strong>${escapeHtml(formatSessionTimeWithDate(session))}</strong> • Trình độ: <strong>${escapeHtml(session.skillLevel || 'Trung bình')}</strong></p>
      <p style="margin-top: 4px;">Chủ phòng: <strong>${escapeHtml(hostName)}</strong> • Chi phí: <strong>${Number.isFinite(Number(session.estimatedFee)) && session.estimatedFee !== null ? `${new Intl.NumberFormat('vi-VN').format(Number(session.estimatedFee))} đ/người` : 'Tính khi chốt danh sách'}</strong></p>
    `;

    const applyPhoneInput = document.getElementById('apply-phone');
    const applyPhoneHint = document.getElementById('apply-phone-hint');
    if (applyPhoneInput) {
      bindPhoneInput(applyPhoneInput, applyPhoneHint, {
        defaultHint: 'Nhập 1 lần đầu sẽ được lưu vào thông tin cá nhân. Số điện thoại chỉ hiển thị khi được duyệt vào phiên.'
      });

      if (user?.phoneNumber) {
        applyPhoneInput.value = user.phoneNumber;
        if (applyPhoneHint) {
          applyPhoneHint.innerHTML = '<span style="color:#16a34a; font-weight:600; display:inline-flex; align-items:center; gap:4px;"><span class="material-symbols-outlined" style="font-size:15px;">check_circle</span> ✓ Đã lưu từ thông tin cá nhân.</span> Số điện thoại chỉ hiển thị khi được duyệt vào phiên.';
        }
      } else {
        applyPhoneInput.value = '';
        if (applyPhoneHint) {
          applyPhoneHint.innerHTML = 'Nhập 1 lần đầu sẽ được lưu vào thông tin cá nhân. Các lần ghép sau không cần nhập lại.';
        }
      }
    }

    openModal(modalApply);
  }

  formApply.addEventListener('submit', async (e) => {
    e.preventDefault();
    const sessionId = applySessionIdInput.value;
    const skill = applySkillSelect.value;
    const note = applyNoteTextarea.value.trim();

    const applyPhoneInput = document.getElementById('apply-phone');
    const rawApplyPhone = (applyPhoneInput?.value || '').trim();
    const phoneCheck = validatePhoneDetailed(rawApplyPhone);
    if (!phoneCheck.valid) {
      showToast(phoneCheck.message, 'error');
      applyPhoneInput?.focus();
      return;
    }
    const normalizedApplyPhone = phoneCheck.phone;

    try {
      const user = getLoggedUser();
      if (!user?.phoneNumber || user.phoneNumber !== normalizedApplyPhone) {
        try {
          await updateUserProfile({ phoneNumber: normalizedApplyPhone });
          updateCurrentSessionUser({ phoneNumber: normalizedApplyPhone });
        } catch (syncErr) {
          console.warn('Could not sync apply phone to profile:', syncErr);
        }
      }

      await applyMatch(sessionId, { skillLevel: skill, note, phoneNumber: normalizedApplyPhone });
      closeModal(modalApply);
      showToast('Đã gửi yêu cầu tham gia đến chủ phòng! Vui lòng chờ duyệt.', 'success');
      window.dispatchEvent(new CustomEvent('badmi:refresh-notifications'));
      await loadSessionsFromBackend();
    } catch (err) {
      showToast(err.message || 'Không thể gửi yêu cầu tham gia.', 'error');
    }
  });

  // Helper: Hiển thị popup modal xác nhận thay cho window.confirm mặc định của trình duyệt
  function showConfirmPopup(options) {
    return showConfirmModal(options);
  }

  // 7. Cancel Request Handler
  async function handleCancelRequest(sessionId) {
    const confirmed = await showConfirmPopup({
      title: 'Hủy tham gia phiên ghép',
      message: 'Bạn có chắc chắn muốn hủy yêu cầu/rời phiên ghép sân này không?',
      confirmText: 'Hủy tham gia',
      cancelText: 'Quay lại',
      isDanger: true,
      icon: 'person_remove'
    });
    if (!confirmed) return;
    try {
      await cancelMatchApply(sessionId);
      showToast('Đã hủy tham gia phiên ghép sân.', 'info');
      window.dispatchEvent(new CustomEvent('badmi:refresh-notifications'));
      await loadSessionsFromBackend();
    } catch (err) {
      showToast(err.message || 'Không thể hủy yêu cầu.', 'error');
    }
  }

  // 8. Delete Session Handler (For Host)
  async function handleDeleteSession(sessionId) {
    const confirmed = await showConfirmPopup({
      title: 'Xác nhận giải tán phiên ghép',
      message: 'Bạn có chắc chắn muốn giải tán phiên ghép sân này không? Hành động này sẽ hủy phiên và giải phóng sân (lưu ý: chỉ áp dụng khi chưa có ai thanh toán, hệ thống ghép sân không hỗ trợ hoàn tiền).',
      confirmText: 'Giải tán phiên',
      cancelText: 'Hủy bỏ',
      isDanger: true,
      icon: 'delete_forever'
    });
    if (!confirmed) return;
    try {
      await deleteMatch(sessionId);
      showToast('Đã giải tán phiên ghép sân thành công!', 'success');
      window.dispatchEvent(new CustomEvent('badmi:refresh-notifications'));
      await loadSessionsFromBackend();
    } catch (err) {
      showToast(err.message || 'Không thể giải tán phiên.', 'error');
    }
  }

  // --- Venue Search & Selection Modal for Matchmaking Flow ---
  const modalSelectVenue = document.getElementById('modal-select-venue-match');
  const venueSearchInput = document.getElementById('venue-match-search-input');
  const venueAreaChips = document.getElementById('venue-match-area-chips');
  const venueMatchList = document.getElementById('venue-match-list');
  let cachedVenuesForPicker = [];
  let pickerSelectedArea = '';

  async function loadVenuesForPicker() {
    if (!venueMatchList) return;
    venueMatchList.innerHTML = '<div style="grid-column: 1 / -1; text-align: center; padding: 48px 0; color: #64748b;">Đang tải danh sách cơ sở...</div>';
    try {
      if (!cachedVenuesForPicker.length) {
        const res = await fetchVenues({ page: 1, pageSize: 100 });
        cachedVenuesForPicker = res?.items || res?.data || (Array.isArray(res) ? res : []);
      }
      renderVenuesInPicker();
    } catch (err) {
      venueMatchList.innerHTML = '<div style="grid-column: 1 / -1; text-align: center; padding: 30px; color: #ef4444;">Không thể tải danh sách cơ sở. Vui lòng thử lại.</div>';
    }
  }

  function renderVenuesInPicker() {
    if (!venueMatchList) return;
    const keyword = (venueSearchInput?.value || '').trim().toLowerCase();

    let filtered = cachedVenuesForPicker.filter(v => {
      const name = (v.name ?? v.TenCoSo ?? '').toLowerCase();
      const addr = (v.address ?? v.DiaChiChiTiet ?? '').toLowerCase();
      const area = (v.areaName ?? v.TenKhuVuc ?? '').toLowerCase();
      const matchKeyword = !keyword || name.includes(keyword) || addr.includes(keyword) || area.includes(keyword);
      const matchArea = !pickerSelectedArea || area.includes(pickerSelectedArea.toLowerCase());
      return matchKeyword && matchArea;
    });

    if (!filtered.length) {
      venueMatchList.innerHTML = '<div style="grid-column: 1 / -1; text-align: center; padding: 40px 0; color: #64748b;">Không tìm thấy cơ sở nào phù hợp với tìm kiếm của bạn.</div>';
      return;
    }

    venueMatchList.innerHTML = filtered.map(v => {
      const id = Number(v.id ?? v.MaCoSo);
      const name = v.name ?? v.TenCoSo ?? 'Cơ sở cầu lông';
      const area = v.areaName ?? v.TenKhuVuc ?? 'Đà Nẵng';
      const address = v.address ?? v.DiaChiChiTiet ?? area;
      const courtsCount = v.totalCourts ?? v.courtCount ?? v.courts?.length ?? 4;
      const minP = Number(v.minPrice ?? v.standardDayPrice ?? 70000);
      const maxP = Number(v.maxPrice ?? v.vipNightPrice ?? 120000);
      const imgUrl = formatVenueImageUrl(v.imageUrl || v.avatarUrl || v.image);

      return `
        <div class="venue-match-card">
          <div class="venue-match-card__img-wrap">
            <img class="venue-match-card__img" src="${escapeHtml(imgUrl)}" alt="${escapeHtml(name)}" onerror="this.onerror=null;this.src='../assets/images/venue-placeholder.jpg'">
            <span class="badge badge--accent" style="position:absolute; top:8px; left:8px; font-size:11px;">${escapeHtml(area)}</span>
          </div>
          <div class="venue-match-card__body">
            <h4 class="venue-match-card__title">${escapeHtml(name)}</h4>
            <div class="venue-match-card__meta">
              <span class="material-symbols-outlined" style="font-size:15px; color:#94a3b8;">location_on</span>
              <span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(address)}</span>
            </div>
            <div class="venue-match-card__meta">
              <span class="material-symbols-outlined" style="font-size:15px; color:#0284c7;">sports_tennis</span>
              <span>${courtsCount} sân thi đấu</span>
            </div>
            <div class="venue-match-card__price">
              <span>Giá thuê:</span>
              <span>${formatCurrency(minP)} – ${formatCurrency(maxP)}/h</span>
            </div>
            <button type="button" class="btn-select-venue-match" data-venue-id="${id}">
              <span>Chọn cơ sở này &amp; Đặt lịch</span>
              <span class="material-symbols-outlined" style="font-size:16px;">arrow_forward</span>
            </button>
          </div>
        </div>
      `;
    }).join('');
  }

  venueSearchInput?.addEventListener('input', renderVenuesInPicker);
  venueAreaChips?.addEventListener('click', (e) => {
    const chip = e.target.closest('.area-chip');
    if (!chip) return;
    venueAreaChips.querySelectorAll('.area-chip').forEach(c => c.classList.remove('active'));
    chip.classList.add('active');
    pickerSelectedArea = chip.dataset.area || '';
    renderVenuesInPicker();
  });

  venueMatchList?.addEventListener('click', (e) => {
    const btn = e.target.closest('.btn-select-venue-match');
    if (!btn) return;
    const vId = btn.dataset.venueId;
    window.location.href = `dat_lich.html?venueId=${vId}&mode=match`;
  });

  function syncHostPhoneField() {
    const user = getLoggedUser();
    const hostPhoneInput = document.getElementById('match-host-phone');
    const hostPhoneHint = document.getElementById('match-host-phone-hint');
    if (hostPhoneInput) {
      bindPhoneInput(hostPhoneInput, hostPhoneHint, {
        defaultHint: 'Nhập 1 lần đầu sẽ được lưu vào thông tin cá nhân. Các lần mở ghép sân sau không cần nhập lại.'
      });

      if (user?.phoneNumber) {
        hostPhoneInput.value = user.phoneNumber;
        if (hostPhoneHint) {
          hostPhoneHint.innerHTML = '<span style="color:#16a34a; font-weight:600; display:inline-flex; align-items:center; gap:4px;"><span class="material-symbols-outlined" style="font-size:15px;">check_circle</span> ✓ Đã lưu từ thông tin cá nhân.</span> Các lần sau không cần nhập lại.';
        }
      } else {
        hostPhoneInput.value = '';
        if (hostPhoneHint) {
          hostPhoneHint.innerHTML = 'Nhập 1 lần đầu sẽ được lưu vào thông tin cá nhân. Các lần mở ghép sân sau không cần nhập lại.';
        }
      }
    }
  }

  // 9. Mở phiên ghép mới: Hiển thị tìm kiếm cơ sở trước
  btnOpenCreate.addEventListener('click', async () => {
    const user = getLoggedUser();
    if (!user) {
      showToast('Vui lòng đăng nhập để mở phiên ghép sân.', 'info');
      setTimeout(() => { window.location.href = 'dang_nhap.html?returnUrl=ghep_san.html'; }, 600);
      return;
    }

    syncHostPhoneField();
    openModal(modalSelectVenue);
    await loadVenuesForPicker();
  });

  // Fallback Modal Stepper listeners
  const maleInputFallback = document.getElementById('match-male-count-fallback');
  const femaleInputFallback = document.getElementById('match-female-count-fallback');
  const totalSlotsFallbackDisplay = document.getElementById('match-total-slots-fallback-display');
  const totalSlotsFallbackInput = document.getElementById('match-total-slots');

  function updateFallbackSlotsCalculation() {
    const male = Math.max(0, parseInt(maleInputFallback?.value, 10) || 0);
    const female = Math.max(0, parseInt(femaleInputFallback?.value, 10) || 0);
    const total = 1 + male + female;
    if (totalSlotsFallbackDisplay) totalSlotsFallbackDisplay.textContent = `${total} người`;
    if (totalSlotsFallbackInput) totalSlotsFallbackInput.value = total;
    updatePriceAndAvailability();
  }

  document.getElementById('btn-dec-male-fallback')?.addEventListener('click', () => {
    if (maleInputFallback) {
      maleInputFallback.value = Math.max(0, (parseInt(maleInputFallback.value, 10) || 0) - 1);
      updateFallbackSlotsCalculation();
    }
  });
  document.getElementById('btn-inc-male-fallback')?.addEventListener('click', () => {
    if (maleInputFallback) {
      maleInputFallback.value = Math.min(11, (parseInt(maleInputFallback.value, 10) || 0) + 1);
      updateFallbackSlotsCalculation();
    }
  });
  maleInputFallback?.addEventListener('input', updateFallbackSlotsCalculation);

  document.getElementById('btn-dec-female-fallback')?.addEventListener('click', () => {
    if (femaleInputFallback) {
      femaleInputFallback.value = Math.max(0, (parseInt(femaleInputFallback.value, 10) || 0) - 1);
      updateFallbackSlotsCalculation();
    }
  });
  document.getElementById('btn-inc-female-fallback')?.addEventListener('click', () => {
    if (femaleInputFallback) {
      femaleInputFallback.value = Math.min(11, (parseInt(femaleInputFallback.value, 10) || 0) + 1);
      updateFallbackSlotsCalculation();
    }
  });
  femaleInputFallback?.addEventListener('input', updateFallbackSlotsCalculation);

  formCreate.addEventListener('submit', async (e) => {
    e.preventDefault();

    if (hasSlotConflict) {
      showToast('Khung giờ này đã có người đặt sân hoặc đang được giữ chỗ. Vui lòng chọn khung giờ hoặc sân khác.', 'error');
      return;
    }

    const courtSelect = document.getElementById('match-court');
    const courtId = Number(courtSelect?.value || 0);
    const date = document.getElementById('match-date')?.value;
    const start = document.getElementById('match-start-time')?.value;
    const end = document.getElementById('match-end-time')?.value;
    const totalSlots = Number(document.getElementById('match-total-slots')?.value || 0);
    const skill = document.getElementById('match-skill')?.value || 'Mọi trình độ';
    const desc = document.getElementById('match-desc')?.value.trim() || '';
    const submitBtn = document.getElementById('btn-submit-create-match') || formCreate.querySelector('button[type="submit"]');

    if (!courtId || !date || !start || !end) {
      showToast('Vui lòng chọn cơ sở, sân, ngày và khung giờ thi đấu.', 'error');
      return;
    }

    if (start >= end) {
      showToast('Giờ bắt đầu phải trước giờ kết thúc.', 'error');
      return;
    }

    if (totalSlots < 2 || totalSlots > 12) {
      showToast('Tổng số người phải từ 2 đến 12 người.', 'error');
      return;
    }

    const matchStart = new Date(`${date}T${start}:00`);
    if (Number.isNaN(matchStart.getTime()) || matchStart.getTime() < Date.now() + 2 * 60 * 60 * 1000 - 60 * 1000) {
      showToast('Giờ thi đấu phải cách hiện tại tối thiểu 2 giờ để đủ thời gian gom người và chốt phiên.', 'error');
      return;
    }
    if (matchStart.getTime() > Date.now() + 7 * 24 * 60 * 60 * 1000) {
      showToast('Chỉ có thể tạo phiên ghép sân trong vòng tối đa 7 ngày trước lịch chơi.', 'error');
      return;
    }

    const hostPhoneInput = document.getElementById('match-host-phone');
    const rawHostPhone = (hostPhoneInput?.value || '').trim();
    const phoneCheck = validatePhoneDetailed(rawHostPhone);
    if (!phoneCheck.valid) {
      showToast(phoneCheck.message, 'error');
      hostPhoneInput?.focus();
      return;
    }
    const normalizedHostPhone = phoneCheck.phone;

    try {
      const loggedUser = getLoggedUser();
      if (!loggedUser?.phoneNumber || loggedUser.phoneNumber !== normalizedHostPhone) {
        try {
          await updateUserProfile({ phoneNumber: normalizedHostPhone });
          updateCurrentSessionUser({ phoneNumber: normalizedHostPhone });
        } catch (syncErr) {
          console.warn('Could not sync host phone to profile:', syncErr);
        }
      }

      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerHTML = '<span class="material-symbols-outlined" style="font-size:18px; animation: spin 1s linear infinite;">progress_activity</span> Đang tạo...';
      }

      await createMatch({
        courtId,
        matchDate: date,
        startTime: `${start}:00`,
        endTime: `${end}:00`,
        totalSlots,
        minimumSlots: 2,
        skillLevel: skill,
        description: desc,
        phoneNumber: normalizedHostPhone
      });

      closeModal(modalCreate);
      formCreate.reset();
      showToast('Mở phiên ghép sân thành công! Bạn có thể quản lý người xin tham gia ngay.', 'success');

      // Switch to 'my-sessions' tab so host sees their new session immediately
      activeTab = 'my-sessions';
      matchTabs.querySelectorAll('.match-tab').forEach(b => {
        b.classList.toggle('active', b.dataset.tab === 'my-sessions');
      });

      await loadSessionsFromBackend();
    } catch (err) {
      showToast(err.message || 'Không thể tạo phiên ghép sân.', 'error');
    } finally {
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.innerHTML = '<span class="material-symbols-outlined" style="font-size: 18px;">check</span><span>Đăng phiên ghép</span>';
      }
    }
  });

  // 10. Close Session Handler (Host Locks List -> Transitions to DU_NGUOI / Payment)
  async function handleCloseSession(sessionId) {
    const session = allSessions.find(s => s.id === sessionId || s.id == sessionId);
    if (session) {
      const matchStart = new Date(`${session.date || session.matchDate}T${session.startTime}:00`);
      const cutoff = new Date(matchStart.getTime() - 60 * 60 * 1000);
      if (!Number.isNaN(cutoff.getTime()) && Date.now() >= cutoff.getTime()) {
        showToast('Đã quá thời hạn chốt phiên (phải chốt và hoàn tất thanh toán trước giờ thi đấu tối thiểu 1 tiếng). Phiên ghép sẽ tự động bị hủy.', 'error');
        await loadSessionsFromBackend();
        return;
      }
    }
    const confirmed = await showConfirmPopup({
      title: 'Chốt danh sách & Mở thanh toán',
      message: 'Chốt danh sách thành viên và mở cổng thanh toán VNPAY?\n\nLưu ý: Bắt buộc phiên ghép phải chốt và hoàn tất thanh toán trước giờ chơi tối thiểu 1 tiếng (nếu không hoàn thành, phiên sẽ tự động bị hủy).\nSau khi chốt: hệ thống sẽ khóa duyệt yêu cầu mới, chia đều số tiền sân cho các thành viên và mở cổng thanh toán VNPAY.',
      confirmText: 'Chốt phiên & Mở thanh toán',
      cancelText: 'Xem lại',
      isDanger: false,
      icon: 'lock'
    });
    if (!confirmed) return;
    try {
      const result = await lockMatchSession(sessionId);
      showToast(result?.message || 'Đã chốt danh sách! Cổng thanh toán VNPAY đã mở.', 'success');
      window.dispatchEvent(new CustomEvent('badmi:refresh-notifications'));
      await loadSessionsFromBackend();
      await showMatchPaymentAllocations(sessionId);
    } catch (err) {
      showToast(err.message || 'Không thể chốt phiên.', 'error');
      await loadSessionsFromBackend();
    }
  }

  // 11. View & Pay Allocations Modal/Dialog
  async function showMatchPaymentAllocations(sessionId) {
    try {
      const result = await fetchMatchSessionPayments(sessionId);
      const rows = result?.data || result?.allocations || [];
      const session = allSessions.find(s => s.id === sessionId || s.id == sessionId);
      const isCollecting = session?.status === 'MO';

      if (!rows.length) {
        showToast('Chưa có danh sách chia tiền cho phiên này.', 'info');
        return;
      }

      const formatStatus = (st) => {
        switch (st) {
          case 'DA_THANH_TOAN': return 'ĐÃ THANH TOÁN';
          case 'DANG_THANH_TOAN': return 'ĐANG THANH TOÁN';
          case 'THAT_BAI': return 'CHƯA THANH TOÁN';
          case 'HET_HAN': return 'HẾT HẠN';
          default: return 'CHƯA THANH TOÁN';
        }
      };

      const text = rows.map(x => `• ${x.userName || `Thành viên #${x.userId}`}: ${new Intl.NumberFormat('vi-VN').format(Number(x.amount))} đ – [${formatStatus(x.status)}]`).join('\n');
      const own = rows.find(x => x.isCurrentUser);
      const deadline = own?.paymentDeadline || rows[0]?.paymentDeadline;
      const deadlineText = deadline ? new Date(deadline).toLocaleString('vi-VN') : '30 phút sau khi chốt';

      if (isCollecting) {
        await showAlertModal({
          title: 'Bảng tạm tính chi phí (Đang gom người)',
          message: text,
          note: 'Cổng thanh toán VNPAY sẽ được mở sau khi chủ kèo bấm "Chốt phiên & Mở thanh toán".',
          icon: 'payments'
        });
        return;
      }

      if (own?.canPay) {
        const amountText = new Intl.NumberFormat('vi-VN').format(Number(own.amount));
        const proceed = await showConfirmPopup({
          title: 'Thanh toán tiền sân (VNPAY)',
          message: `KHOẢN PHẢI TRẢ CỦA BẠN: ${amountText} đ\nHạn thanh toán: ${deadlineText}\n\nBạn có muốn chuyển sang cổng VNPAY để thanh toán ngay bây giờ không?\n\nDanh sách các thành viên:\n${text}`,
          confirmText: 'Thanh toán qua VNPAY',
          cancelText: 'Để sau',
          isDanger: false,
          icon: 'credit_card'
        });
        if (proceed) {
          const returnUrl = new URL('vnpay_return.html?from=match', window.location.href).href;
          const paymentResult = await initializePayment({
            allocationId: own.id,
            idempotencyKey: `badmi-match-${own.id}-${Date.now()}`,
            frontendReturnUrl: returnUrl
          });
          const paymentData = paymentResult?.data || paymentResult;
          if (!paymentData?.paymentUrl) throw new Error('Backend chưa trả về liên kết thanh toán VNPAY.');
          window.location.assign(paymentData.paymentUrl);
          return;
        }
      } else {
        let ownStatus = '';
        if (session?.status === 'CHO_XAC_NHAN') {
          ownStatus = '\nTrạng thái phiên: ĐÃ THANH TOÁN ĐỦ – ĐANG CHỜ CHỦ SÂN DUYỆT';
        } else if (session?.status === 'DA_XAC_NHAN') {
          ownStatus = '\nTrạng thái phiên: CHỦ SÂN ĐÃ DUYỆT (SẴN SÀNG THI ĐẤU)';
        } else if (own) {
          ownStatus = `\nTrạng thái phần của bạn: ${formatStatus(own.status)}`;
        } else {
          ownStatus = '\nBạn không có khoản phải trả trong danh sách này.';
        }

        await showAlertModal({
          title: 'Danh sách phân bổ thanh toán',
          message: text,
          note: `Hạn thanh toán: ${deadlineText}${ownStatus}`,
          icon: 'receipt_long'
        });
      }
    } catch (err) {
      showToast(err.message || 'Không thể tải phân bổ thanh toán.', 'error');
    }
  }

  // 12. Host Pays Remaining Balance
  async function handlePayRemaining(sessionId) {
    try {
      const result = await fetchMatchSessionPayments(sessionId);
      const unpaid = Number(result?.unpaidAmount || 0);
      if (unpaid <= 0) {
        showToast('Tất cả các thành viên đã thanh toán đủ tiền sân!', 'success');
        return;
      }

      const unpaidText = new Intl.NumberFormat('vi-VN').format(unpaid);
      const proceed = await showConfirmPopup({
        title: 'Thanh toán thay phần còn thiếu',
        message: `Bạn là Chủ phòng.\nHiện còn ${unpaidText} đ chưa thanh toán từ các thành viên khác.\n\nBạn có muốn thanh toán thay toàn bộ số tiền còn thiếu này qua VNPAY để lập tức xác nhận lịch đặt sân không?`,
        confirmText: 'Thanh toán qua VNPAY',
        cancelText: 'Hủy bỏ',
        isDanger: false,
        icon: 'payments'
      });
      if (!proceed) {
        return;
      }

      const returnUrl = new URL('vnpay_return.html?from=match', window.location.href).href;
      const payRes = await payRemainingMatchSession(sessionId, {
        frontendReturnUrl: returnUrl
      });
      const paymentData = payRes?.data || payRes;
      if (paymentData?.paymentUrl) {
        window.location.assign(paymentData.paymentUrl);
      } else {
        showToast('Đã xác nhận thanh toán!', 'success');
        await loadSessionsFromBackend();
      }
    } catch (err) {
      showToast(err.message || 'Không thể thực hiện đóng thay phần còn thiếu.', 'error');
    }
  }

  // 13. Populate Courts for Selected Venue
  async function loadCourtsForVenue(venueId) {
    const courtSelect = document.getElementById('match-court');
    if (!courtSelect) return;
    courtSelect.disabled = true;
    courtSelect.innerHTML = '<option value="">Đang tải danh sách sân…</option>';
    if (!venueId) {
      courtSelect.innerHTML = '<option value="">Chọn cơ sở trước</option>';
      updatePriceAndAvailability();
      return;
    }
    try {
      let courts = [];
      try {
        const result = await fetchCourtsByVenue(venueId);
        courts = Array.isArray(result) ? result : (result?.data || result?.items || []);
      } catch (err) {
        console.warn('fetchCourtsByVenue fallback:', err);
      }

      if (!courts.length) {
        courtSelect.innerHTML = '<option value="">Cơ sở chưa có sân đang hoạt động</option>';
        updatePriceAndAvailability();
        return;
      }

      cachedCourtsForVenue = courts;
      courtSelect.innerHTML = '<option value="">-- Chọn sân thi đấu --</option>' + courts.map(c => {
        const id = Number(c.id ?? c.courtId ?? c.MaSan);
        const name = c.name ?? c.TenSan ?? `Sân ${id}`;
        const day = Number(c.dayPrice ?? c.GiaNgay ?? c.GiaBanNgay ?? 80000);
        const night = Number(c.nightPrice ?? c.GiaDem ?? c.GiaBuoiToi ?? day);
        return `<option value="${id}" data-day-price="${day}" data-night-price="${night}">${escapeHtml(name)} (${new Intl.NumberFormat('vi-VN').format(day)} - ${new Intl.NumberFormat('vi-VN').format(night)} đ/h)</option>`;
      }).join('');
      courtSelect.disabled = false;

      // Auto-select first court if available
      if (courts.length > 0) {
        courtSelect.selectedIndex = 1;
      }
      updatePriceAndAvailability();
    } catch (err) {
      courtSelect.innerHTML = '<option value="">Không tải được danh sách sân</option>';
      showToast(err.message || 'Không thể tải danh sách sân của cơ sở.', 'error');
      updatePriceAndAvailability();
    }
  }

  // 14. Populate dynamic venues into select dropdown
  async function populateVenueOptions(forceReload = false) {
    const venueSelect = document.getElementById('match-venue');
    if (!venueSelect) return;

    if (!forceReload && cachedVenues.length > 0) {
      return;
    }

    venueSelect.disabled = true;
    venueSelect.innerHTML = '<option value="">Đang tải danh sách cơ sở…</option>';
    try {
      const res = await fetchVenues({ page: 1, pageSize: 100 });
      const items = res?.items || res?.data || (Array.isArray(res) ? res : []);
      if (!items.length) {
        venueSelect.innerHTML = '<option value="">Chưa có cơ sở nào đang hoạt động</option>';
        return;
      }
      cachedVenues = items;
      venueSelect.innerHTML = '<option value="">-- Chọn cơ sở / cụm sân --</option>' + items.map(v => {
        const vId = Number(v.id ?? v.MaCoSo);
        const vName = v.name ?? v.TenCoSo ?? 'Cơ sở';
        const area = v.areaName ?? v.TenKhuVuc ?? '';
        return `<option value="${vId}">${escapeHtml(area ? `${vName} (${area})` : vName)}</option>`;
      }).join('');
      venueSelect.disabled = false;
    } catch (err) {
      console.error('Failed to load venues:', err);
      venueSelect.innerHTML = '<option value="">Không tải được cơ sở (Bấm để thử lại)</option>';
      venueSelect.disabled = false;
      showToast('Không tải được danh sách cơ sở. Vui lòng thử lại.', 'error');
    }
  }

  // Bind change and input events for live pricing & conflict check
  const venueSelect = document.getElementById('match-venue');
  if (venueSelect) {
    venueSelect.addEventListener('change', () => {
      loadCourtsForVenue(venueSelect.value);
    });
  }

  const courtSelect = document.getElementById('match-court');
  if (courtSelect) {
    courtSelect.addEventListener('change', updatePriceAndAvailability);
  }

  const matchDateInput = document.getElementById('match-date');
  if (matchDateInput) {
    matchDateInput.addEventListener('change', updatePriceAndAvailability);
  }

  const matchStartInput = document.getElementById('match-start-time');
  if (matchStartInput) {
    matchStartInput.addEventListener('input', updatePriceAndAvailability);
    matchStartInput.addEventListener('change', updatePriceAndAvailability);
  }

  const matchEndInput = document.getElementById('match-end-time');
  if (matchEndInput) {
    matchEndInput.addEventListener('input', updatePriceAndAvailability);
    matchEndInput.addEventListener('change', updatePriceAndAvailability);
  }

  const matchTotalSlotsInput = document.getElementById('match-total-slots');
  if (matchTotalSlotsInput) {
    matchTotalSlotsInput.addEventListener('input', updatePriceAndAvailability);
    matchTotalSlotsInput.addEventListener('change', updatePriceAndAvailability);
  }

  // 15. Delegate Grid Clicks
  matchGrid.addEventListener('click', (e) => {
    const manageBtn = e.target.closest('.btn-manage-session');
    if (manageBtn) {
      const sessionId = manageBtn.dataset.sessionId;
      openManageModal(sessionId);
      return;
    }

    const deleteBtn = e.target.closest('.btn-delete-session');
    if (deleteBtn) {
      const sessionId = deleteBtn.dataset.sessionId;
      handleDeleteSession(sessionId);
      return;
    }

    const closeBtn = e.target.closest('.btn-close-session');
    if (closeBtn) {
      const sessionId = closeBtn.dataset.sessionId;
      handleCloseSession(sessionId);
      return;
    }

    const paymentsBtn = e.target.closest('.btn-view-match-payments');
    if (paymentsBtn) {
      showMatchPaymentAllocations(paymentsBtn.dataset.sessionId);
      return;
    }

    const payRemainingBtn = e.target.closest('.btn-pay-remaining');
    if (payRemainingBtn) {
      handlePayRemaining(payRemainingBtn.dataset.sessionId);
      return;
    }

    const applyBtn = e.target.closest('.btn-apply-session');
    if (applyBtn) {
      const sessionId = applyBtn.dataset.sessionId;
      openApplyModal(sessionId);
      return;
    }

    const cancelBtn = e.target.closest('.btn-cancel-request');
    if (cancelBtn) {
      const sessionId = cancelBtn.dataset.sessionId;
      handleCancelRequest(sessionId);
      return;
    }
  });

  // Handle copy phone number button click
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('.btn-copy-phone');
    if (!btn) return;
    const phone = btn.dataset.phone;
    if (!phone) return;
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(phone).then(() => {
        showToast(`Đã sao chép số điện thoại: ${phone}`, 'success');
      }).catch(() => {
        showToast(`Số điện thoại: ${phone}`, 'info');
      });
    } else {
      showToast(`Số điện thoại: ${phone}`, 'info');
    }
  });

  syncHostPhoneField();

  // Initial Load from Backend API
  await Promise.all([
    loadSessionsFromBackend(),
    populateVenueOptions()
  ]);
});
