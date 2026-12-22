/* Customer booking history: simplified unified status flow, 5-minute hold timer, and booking details modal */
import { fetchMyBookings, fetchBookingById, cancelBooking } from '../services/api.js';
import { getCurrentUser, getProfile, enforceRoleAccess } from '../services/auth.js';
import { formatCurrency, formatDate, formatTime, escapeHtml } from '../utils/format.js';
import { showToast } from '../components/toast.js';
import { initNav } from '../components/nav.js';
import { openModal, closeModal, initModals, showConfirmModal } from '../components/modal.js';

const valueOf = (obj, ...keys) => keys.map(k => obj?.[k]).find(v => v !== undefined && v !== null);
const parseLocalStart = (date, time) => {
  if (!date || !time) return null;
  const d = new Date(`${String(date).slice(0,10)}T${String(time).slice(0,5)}:00`);
  return Number.isNaN(d.getTime()) ? null : d;
};

function formatDuration(start, end) {
  if (!start || !end) return '';
  const [sh, sm] = String(start).split(':').map(Number);
  const [eh, em] = String(end).split(':').map(Number);
  if (isNaN(sh) || isNaN(eh)) return '';
  const totalMins = (eh * 60 + (em || 0)) - (sh * 60 + (sm || 0));
  if (totalMins <= 0) return '';
  const hours = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  if (hours > 0 && mins > 0) return `${hours} giờ ${mins} phút`;
  if (hours > 0) return `${hours} giờ`;
  return `${mins} phút`;
}

function formatFullDate(dateStr) {
  if (!dateStr) return '';
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return dateStr;
  const days = ['Chủ nhật', 'Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy'];
  const dayName = days[d.getDay()];
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${dayName}, ${dd}/${mm}/${yyyy}`;
}

function formatDateTime(isoStr) {
  if (!isoStr) return '';
  const d = new Date(isoStr);
  if (isNaN(d.getTime())) return isoStr;
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mi} - ${dd}/${mm}/${yyyy}`;
}

function getPaymentStatusInfo(paymentStatus) {
  const p = String(paymentStatus || '').toUpperCase();
  switch (p) {
    case 'DA_THANH_TOAN':
      return { label: 'Đã thanh toán', badgeClass: 'badge--success' };
    case 'CHO_XAC_NHAN':
      return { label: 'Chờ xác nhận thanh toán', badgeClass: 'badge--accent' };
    case 'DANG_THANH_TOAN':
      return { label: 'Đang xử lý thanh toán', badgeClass: 'badge--warning' };
    case 'TU_CHOI':
    case 'THANH_TOAN_THAT_BAI':
      return { label: 'Thanh toán thất bại', badgeClass: 'badge--danger' };
    case 'CHO_HOAN_TIEN':
      return { label: 'Đang chờ hoàn tiền', badgeClass: 'badge--warning' };
    case 'HOAN_MOT_PHAN':
      return { label: 'Hoàn tiền một phần', badgeClass: 'badge--info' };
    case 'DA_HOAN_TIEN':
      return { label: 'Đã hoàn tiền', badgeClass: 'badge' };
    case 'CHUA_THANH_TOAN':
    default:
      return { label: 'Chưa thanh toán', badgeClass: 'badge--warning' };
  }
}

function getPaymentMethodInfo(method, provider) {
  const m = String(method || provider || '').toUpperCase();
  if (m.includes('VNPAY')) return 'VNPAY (Cổng thanh toán)';
  if (m === 'TIEN_MAT' || m === 'CASH') return 'Tiền mặt tại sân';
  if (m === 'CHUYEN_KHOAN' || m === 'BANK_TRANSFER') return 'Chuyển khoản ngân hàng';
  return 'Thanh toán trực tuyến';
}

async function initBookings() {
  await initNav('bookings');
  initModals(document);

  const profile = await getProfile().catch(() => null);
  const user = profile?.user || getCurrentUser();
  if (!user) {
    showToast('Vui lòng đăng nhập để xem lịch đặt của bạn.', 'info');
    const returnUrl = 'lich_dat_cua_toi.html';
    setTimeout(() => { window.location.href = `dang_nhap.html?returnUrl=${encodeURIComponent(returnUrl)}`; }, 450);
    return;
  }

  if (!enforceRoleAccess(user)) {
    return;
  }
  const tbody = document.getElementById('bookings-tbody');
  const tabs = document.querySelectorAll('.booking-tab');
  if (!tbody) return;
  let allBookings = [];
  let currentFilter = 'ALL';
  let countdownTimerId = null;
  let modalCountdownTimer = null;

  const detailModal = document.getElementById('booking-detail-modal');
  if (detailModal) {
    detailModal.addEventListener('close', () => {
      if (modalCountdownTimer) {
        clearInterval(modalCountdownTimer);
        modalCountdownTimer = null;
      }
    });
  }

  function getUnifiedStatus(b) {
    const status = String(valueOf(b, 'status', 'TrangThai') || '').toUpperCase();
    const payment = String(valueOf(b, 'paymentStatus', 'TrangThaiThanhToan') || '').toUpperCase();
    const holdExpiry = valueOf(b, 'holdExpiresAt', 'HetHanGiuCho');
    const date = valueOf(b, 'useDate', 'NgaySuDung');
    const end = valueOf(b, 'endTime', 'GioKetThuc');
    const cancelReason = valueOf(b, 'cancelReason', 'cancellationReason', 'LyDoHuy');
    const phone = valueOf(b, 'facilityPhone', 'venuePhone', 'SoDienThoaiCoSo', 'phone');

    const now = Date.now();
    const isHoldExpired = holdExpiry ? (new Date(holdExpiry).getTime() <= now) : false;

    let isPastTime = false;
    if (date && end) {
      const dt = parseLocalStart(date, end);
      if (dt && dt.getTime() <= now) {
        isPastTime = true;
      }
    }

    // 1. ĐÃ HỦY: Bị hủy, từ chối, hết hạn, hoặc đang giữ chỗ mà quá hạn 5 phút chưa thanh toán
    if (['DA_HUY', 'TU_CHOI', 'HET_HAN'].includes(status) || 
        (['CHO_XAC_NHAN', 'CHO_THANH_TOAN', 'DANG_XU_LY'].includes(status) && isHoldExpired && payment !== 'DA_THANH_TOAN')) {
      let note = 'Lịch đặt đã bị hủy';
      if (status === 'TU_CHOI') {
        note = cancelReason || 'Chủ sân từ chối lịch đặt';
      } else if (status === 'HET_HAN' || isHoldExpired) {
        note = 'Hết thời gian giữ chỗ (chưa thanh toán)';
      } else if (cancelReason) {
        note = cancelReason;
      }
      return {
        key: 'CANCELLED',
        label: 'Đã hủy',
        css: 'badge--danger',
        note
      };
    }

    // 2. ĐÃ HOÀN THÀNH: Buổi chơi đã kết thúc
    if (status === 'DA_HOAN_THANH' || (['DA_XAC_NHAN', 'DANG_SU_DUNG'].includes(status) && isPastTime) || (payment === 'DA_THANH_TOAN' && isPastTime)) {
      return {
        key: 'COMPLETED',
        label: 'Đã hoàn thành',
        css: 'badge',
        note: 'Buổi chơi đã kết thúc'
      };
    }

    // 3. ĐÃ XÁC NHẬN: Chủ sân đã phê duyệt lịch đặt
    if (status === 'DA_XAC_NHAN' || status === 'DANG_SU_DUNG') {
      return {
        key: 'CONFIRMED',
        label: 'Đã xác nhận',
        css: 'badge--success',
        note: 'Chủ sân đã xác nhận. Vui lòng đến đúng giờ'
      };
    }

    // 4. CHỜ XÁC NHẬN: Khách đã thanh toán xong, đang đợi chủ sân xác nhận lịch đặt
    if (payment === 'DA_THANH_TOAN') {
      const contactText = phone ? ` (Hotline: ${phone})` : '';
      return {
        key: 'AWAITING_CONFIRMATION',
        label: 'Chờ xác nhận',
        css: 'badge--accent',
        note: `Đã thanh toán. Đợi chủ sân xác nhận (Tự động duyệt sau 20 phút)${contactText}`
      };
    }

    // 5. ĐANG GIỮ CHỖ: Đang trong 5 phút giữ chỗ chờ thanh toán
    if (!isHoldExpired) {
      let remainingText = 'Chờ thanh toán (hạn 5 phút)';
      if (holdExpiry) {
        const expMs = new Date(holdExpiry).getTime() - now;
        if (expMs > 0) {
          const mins = Math.floor(expMs / 60000);
          const secs = Math.floor((expMs % 60000) / 1000);
          remainingText = `Còn ${mins}p ${secs < 10 ? '0' : ''}${secs}s để thanh toán`;
        }
      }
      return {
        key: 'HOLDING',
        label: 'Đang giữ chỗ',
        css: 'badge--warning',
        note: remainingText,
        holdExpiry
      };
    }

    // Mặc định hết hạn
    return {
      key: 'CANCELLED',
      label: 'Đã hủy',
      css: 'badge--danger',
      note: 'Hết thời gian giữ chỗ'
    };
  }

  function startCountdownUpdater() {
    if (countdownTimerId) {
      clearInterval(countdownTimerId);
      countdownTimerId = null;
    }

    const countdownElements = tbody.querySelectorAll('[data-hold-expiry]');
    if (!countdownElements.length) return;

    countdownTimerId = setInterval(() => {
      const now = Date.now();
      let hasExpired = false;

      countdownElements.forEach(el => {
        const expiryIso = el.getAttribute('data-hold-expiry');
        if (!expiryIso) return;
        const expMs = new Date(expiryIso).getTime() - now;
        if (expMs <= 0) {
          hasExpired = true;
          el.textContent = 'Hết thời gian giữ chỗ';
        } else {
          const mins = Math.floor(expMs / 60000);
          const secs = Math.floor((expMs % 60000) / 1000);
          el.textContent = `Còn ${mins}p ${secs < 10 ? '0' : ''}${secs}s để thanh toán`;
        }
      });

      if (hasExpired) {
        clearInterval(countdownTimerId);
        countdownTimerId = null;
        renderRows();
      }
    }, 1000);
  }

  function startModalCountdown(expiryIso) {
    if (modalCountdownTimer) {
      clearInterval(modalCountdownTimer);
      modalCountdownTimer = null;
    }
    const el = document.getElementById('modal-countdown-display');
    if (!el || !expiryIso) return;

    const update = () => {
      const now = Date.now();
      const expMs = new Date(expiryIso).getTime() - now;
      if (expMs <= 0) {
        el.textContent = 'Hết thời gian giữ chỗ (chưa thanh toán)';
        clearInterval(modalCountdownTimer);
        modalCountdownTimer = null;
        loadData();
      } else {
        const mins = Math.floor(expMs / 60000);
        const secs = Math.floor((expMs % 60000) / 1000);
        el.textContent = `Còn ${mins} phút ${secs < 10 ? '0' : ''}${secs} giây để thanh toán`;
      }
    };

    update();
    modalCountdownTimer = setInterval(update, 1000);
  }

  function renderModalContent(b) {
    const id = valueOf(b, 'id', 'bookingId', 'MaDat');
    const code = valueOf(b, 'code', 'bookingCode', 'MaDatCode') || `#BK-${id}`;
    const venue = valueOf(b, 'venueName', 'facilityName', 'TenCoSo') || 'Cơ sở cầu lông';
    const court = valueOf(b, 'courtName', 'TenSan') || 'Sân';
    const venueAddress = valueOf(b, 'venueAddress', 'facilityAddress', 'DiaChiChiTiet') || 'Đang cập nhật';
    const venuePhone = valueOf(b, 'venuePhone', 'facilityPhone', 'SoDienThoaiCoSo', 'phone') || '';
    const date = valueOf(b, 'useDate', 'NgaySuDung');
    const start = valueOf(b, 'startTime', 'GioBatDau');
    const end = valueOf(b, 'endTime', 'GioKetThuc');
    const amount = valueOf(b, 'totalAmount', 'TongTien');
    const bookingType = valueOf(b, 'bookingType', 'LoaiDat') || 'ONLINE';
    const customerName = valueOf(b, 'customerName', 'HoTen', 'TenKhachOffline') || user?.fullName || 'Khách hàng';
    const customerPhone = valueOf(b, 'customerPhone', 'PhoneNumber', 'SDTKhachOffline') || user?.phone || '—';
    const note = valueOf(b, 'note', 'GhiChu');
    const bookingTime = valueOf(b, 'bookingTime', 'ThoiGianDat');
    const paymentStatus = valueOf(b, 'paymentStatus', 'TrangThaiThanhToan');
    const payments = Array.isArray(b.payments) ? b.payments : [];

    const st = getUnifiedStatus(b);
    const payInfo = getPaymentStatusInfo(paymentStatus);
    const durationText = formatDuration(start, end);
    const fullDateText = formatFullDate(date);
    const startAt = parseLocalStart(date, start);
    const isFuture = startAt && startAt.getTime() > Date.now();
    const canCancel = isFuture && (st.key === 'AWAITING_CONFIRMATION' || st.key === 'CONFIRMED');
    const isHolding = st.key === 'HOLDING';
    const payUrl = `dat_lich_thanh_cong.html?id=${encodeURIComponent(id)}&payment=retry`;

    const codeEl = document.getElementById('modal-booking-code');
    if (codeEl) codeEl.textContent = `Mã đơn: ${code}`;

    let bannerClass = 'modal-banner--neutral';
    let bannerIcon = 'info';
    let bannerTitle = st.label;
    let bannerDesc = escapeHtml(st.note || '');

    if (st.key === 'HOLDING') {
      bannerClass = 'modal-banner--warning';
      bannerIcon = 'schedule';
      bannerTitle = 'Đang giữ chỗ tạm thời';
      bannerDesc = `<span id="modal-countdown-display">${escapeHtml(st.note)}</span>`;
    } else if (st.key === 'CANCELLED') {
      bannerClass = 'modal-banner--danger';
      bannerIcon = 'cancel';
      bannerTitle = 'Lịch đặt đã bị hủy';
      bannerDesc = escapeHtml(st.note || 'Lịch đặt này đã bị hủy hoặc không thành công.');
    } else if (st.key === 'CONFIRMED') {
      bannerClass = 'modal-banner--success';
      bannerIcon = 'verified';
      bannerTitle = 'Lịch đặt đã được chủ sân xác nhận';
      bannerDesc = 'Sân đã được giữ chắc chắn. Quý khách vui lòng đến trước giờ chơi 5-10 phút để nhận sân thuận tiện.';
    } else if (st.key === 'AWAITING_CONFIRMATION') {
      bannerClass = 'modal-banner--info';
      bannerIcon = 'hourglass_top';
      bannerTitle = 'Đã thanh toán - Chờ chủ sân duyệt';
      bannerDesc = `Hệ thống đã nhận thanh toán. Chủ sân đang kiểm tra và sẽ duyệt đơn sớm nhất.${venuePhone ? ` Hotline cơ sở: <strong>${escapeHtml(venuePhone)}</strong>` : ''}`;
    } else if (st.key === 'COMPLETED') {
      bannerClass = 'modal-banner--neutral';
      bannerIcon = 'task_alt';
      bannerTitle = 'Buổi chơi đã hoàn thành';
      bannerDesc = 'Lượt đặt sân đã hoàn tất. Cảm ơn bạn đã sử dụng dịch vụ của Badmi Booking!';
    }

    const phoneHtml = venuePhone
      ? `<a href="tel:${escapeHtml(venuePhone)}" style="color:var(--accent);font-weight:600;text-decoration:none;">${escapeHtml(venuePhone)}</a>`
      : 'Đang cập nhật';

    // Parse price breakdown if exists
    let priceDetailsHtml = '';
    const rawBreakdown = valueOf(b, 'priceBreakdown', 'priceBreakdownJson', 'ChiTietGia');
    if (rawBreakdown) {
      try {
        const parsed = typeof rawBreakdown === 'string' ? JSON.parse(rawBreakdown) : rawBreakdown;
        if (Array.isArray(parsed) && parsed.length > 0) {
          priceDetailsHtml = `<div style="margin-top:10px;padding-top:10px;border-top:1px solid #e2e8f0;">
            <div style="font-size:11.5px;font-weight:700;color:#64748b;text-transform:uppercase;margin-bottom:6px;">Khung giờ chi tiết:</div>
            ${parsed.map(item => `
              <div style="display:flex;justify-content:space-between;font-size:12.5px;color:#475569;margin-bottom:4px;">
                <span>${escapeHtml(item.start || item.startTime || '')} - ${escapeHtml(item.end || item.endTime || '')} ${item.rateType ? `(${escapeHtml(item.rateType)})` : ''}</span>
                <span style="font-weight:600;">${formatCurrency(item.price || item.amount || 0)}</span>
              </div>
            `).join('')}
          </div>`;
        }
      } catch (_) {}
    }

    // Payment history if available
    let paymentsHistoryHtml = '';
    if (payments.length > 0) {
      paymentsHistoryHtml = `<div class="modal-payments-history">
        <div class="modal-payments-title">
          <span class="material-symbols-outlined" style="font-size:16px;color:var(--accent);">receipt</span>
          <span>Lịch sử giao dịch</span>
        </div>
        ${payments.map(p => `
          <div style="display:flex;justify-content:space-between;align-items:center;font-size:12.5px;padding:6px 0;border-bottom:1px solid #f1f5f9;">
            <div>
              <div style="font-weight:600;color:#0f172a;">${escapeHtml(getPaymentMethodInfo(p.method, p.provider))}</div>
              <div style="font-size:11px;color:#64748b;">${p.externalTransactionId ? `Mã GD: ${escapeHtml(p.externalTransactionId)} • ` : ''}${formatDateTime(p.paidAt || p.createdAt)}</div>
            </div>
            <div style="text-align:right;">
              <div style="font-weight:700;color:var(--accent);">${formatCurrency(p.amount)}</div>
              <span class="badge ${p.status === 'DA_THANH_TOAN' ? 'badge--success' : 'badge--warning'}" style="font-size:10.5px;padding:2px 6px;">${p.status === 'DA_THANH_TOAN' ? 'Thành công' : escapeHtml(p.status)}</span>
            </div>
          </div>
        `).join('')}
      </div>`;
    }

    const modalBody = document.getElementById('modal-booking-body');
    if (modalBody) {
      modalBody.innerHTML = `
        <div class="modal-banner ${bannerClass}">
          <span class="material-symbols-outlined modal-banner__icon">${bannerIcon}</span>
          <div>
            <div class="modal-banner__title">${bannerTitle}</div>
            <div class="modal-banner__desc">${bannerDesc}</div>
          </div>
        </div>

        <div class="modal-detail-grid">
          <!-- Card 1: Cơ sở & Sân -->
          <div class="modal-info-card">
            <div class="modal-info-card__header">
              <span class="material-symbols-outlined">storefront</span>
              <span>Cơ sở & Sân</span>
            </div>
            <div class="modal-field">
              <div class="modal-field__label">Cơ sở cầu lông</div>
              <div class="modal-field__value">${escapeHtml(venue)}</div>
            </div>
            <div class="modal-field">
              <div class="modal-field__label">Sân thi đấu</div>
              <div class="modal-field__value" style="color:var(--accent);">${escapeHtml(court)}</div>
            </div>
            <div class="modal-field">
              <div class="modal-field__label">Địa chỉ cơ sở</div>
              <div class="modal-field__value" style="font-size:12.5px;font-weight:500;color:#475569;">${escapeHtml(venueAddress)}</div>
            </div>
            <div class="modal-field">
              <div class="modal-field__label">Hotline liên hệ</div>
              <div class="modal-field__value">${phoneHtml}</div>
            </div>
          </div>

          <!-- Card 2: Thời gian sử dụng -->
          <div class="modal-info-card">
            <div class="modal-info-card__header">
              <span class="material-symbols-outlined">calendar_today</span>
              <span>Thời gian chơi</span>
            </div>
            <div class="modal-field">
              <div class="modal-field__label">Ngày chơi</div>
              <div class="modal-field__value">${fullDateText}</div>
            </div>
            <div class="modal-field">
              <div class="modal-field__label">Khung giờ</div>
              <div class="modal-field__value">${formatTime(start)} – ${formatTime(end)}</div>
            </div>
            ${durationText ? `
            <div class="modal-field">
              <div class="modal-field__label">Thời lượng</div>
              <div class="modal-field__value" style="font-weight:500;">${durationText}</div>
            </div>` : ''}
            ${bookingTime ? `
            <div class="modal-field">
              <div class="modal-field__label">Thời gian tạo đơn</div>
              <div class="modal-field__value" style="font-size:12px;font-weight:500;color:#64748b;">${formatDateTime(bookingTime)}</div>
            </div>` : ''}
          </div>

          <!-- Card 3: Người đặt sân -->
          <div class="modal-info-card">
            <div class="modal-info-card__header">
              <span class="material-symbols-outlined">person</span>
              <span>Người đặt sân</span>
            </div>
            <div class="modal-field">
              <div class="modal-field__label">Họ và tên</div>
              <div class="modal-field__value">${escapeHtml(customerName)}</div>
            </div>
            <div class="modal-field">
              <div class="modal-field__label">Số điện thoại</div>
              <div class="modal-field__value">${escapeHtml(customerPhone)}</div>
            </div>
            <div class="modal-field">
              <div class="modal-field__label">Hình thức đặt</div>
              <div class="modal-field__value" style="font-size:12.5px;font-weight:500;">${bookingType === 'OFFLINE' ? 'Đặt trực tiếp tại sân' : 'Đặt trực tuyến qua website'}</div>
            </div>
            ${note ? `
            <div class="modal-field">
              <div class="modal-field__label">Ghi chú</div>
              <div class="modal-field__value" style="font-size:12.5px;font-weight:normal;color:#475569;font-style:italic;">"${escapeHtml(note)}"</div>
            </div>` : ''}
          </div>

          <!-- Card 4: Thanh toán -->
          <div class="modal-info-card">
            <div class="modal-info-card__header">
              <span class="material-symbols-outlined">payments</span>
              <span>Thanh toán</span>
            </div>
            <div class="modal-field">
              <div class="modal-field__label">Trạng thái thanh toán</div>
              <div class="modal-field__value" style="margin-top:2px;">
                <span class="badge ${payInfo.badgeClass}">${escapeHtml(payInfo.label)}</span>
              </div>
            </div>
            <div class="modal-field">
              <div class="modal-field__label">Phương thức</div>
              <div class="modal-field__value" style="font-size:12.5px;font-weight:500;">${escapeHtml(getPaymentMethodInfo(payments[0]?.method, payments[0]?.provider))}</div>
            </div>
            <div class="modal-field">
              <div class="modal-field__label">Tổng tiền đặt sân</div>
              <div class="modal-field__value" style="font-size:18px;color:var(--accent);font-weight:800;">${amount == null ? '—' : formatCurrency(amount)}</div>
            </div>
            ${priceDetailsHtml}
          </div>
        </div>

        ${paymentsHistoryHtml}
      `;
    }

    const modalActions = document.getElementById('modal-booking-actions');
    if (modalActions) {
      let actionButtons = '';
      if (isHolding) {
        actionButtons = `
          <button type="button" class="btn btn--outline btn-modal-cancel" data-id="${Number(id)}" style="color:var(--danger-ink);border-color:#fca5a5;">Hủy đặt sân</button>
          <a href="${payUrl}" class="btn btn--primary" style="text-decoration:none;">Thanh toán ngay</a>
        `;
      } else if (canCancel) {
        actionButtons = `
          <button type="button" class="btn btn--outline btn-modal-cancel" data-id="${Number(id)}" style="color:var(--danger-ink);border-color:#fca5a5;">Hủy đặt sân</button>
        `;
      }
      actionButtons += `<button type="button" class="btn btn--ghost" data-modal-close>Đóng</button>`;
      modalActions.innerHTML = actionButtons;

      const cancelBtn = modalActions.querySelector('.btn-modal-cancel');
      if (cancelBtn) {
        cancelBtn.addEventListener('click', async () => {
          const confirmed = await showConfirmModal({
            title: 'Xác nhận hủy đặt sân',
            message: 'Bạn có chắc chắn muốn hủy đơn đặt sân này không?',
            note: 'Hệ thống sẽ giải phóng lịch đặt và xử lý hoàn tiền nếu đủ điều kiện.',
            confirmText: 'Xác nhận hủy',
            cancelText: 'Quay lại',
            isDanger: true,
            icon: 'warning'
          });
          if (!confirmed) return;
          cancelBtn.disabled = true;
          cancelBtn.textContent = 'Đang hủy…';
          try {
            await cancelBooking(id, 'Khách hàng hủy trên giao diện');
            showToast('Đã hủy lịch đặt sân thành công.', 'success');
            closeModal('booking-detail-modal');
            await loadData();
          } catch (err) {
            showToast(err.message || 'Không thể hủy lịch đặt.', 'error');
            cancelBtn.disabled = false;
            cancelBtn.textContent = 'Hủy đặt sân';
          }
        });
      }
    }

    if (isHolding && st.holdExpiry) {
      startModalCountdown(st.holdExpiry);
    }
  }

  async function openBookingDetailModal(b) {
    renderModalContent(b);
    openModal('booking-detail-modal');

    const id = valueOf(b, 'id', 'bookingId', 'MaDat');
    if (id) {
      try {
        const res = await fetchBookingById(id);
        const detail = res?.data || res;
        if (detail && typeof detail === 'object') {
          const merged = { ...b, ...detail };
          if (detailModal && detailModal.open) {
            renderModalContent(merged);
          }
        }
      } catch (_) {
        // Cached data is already displayed
      }
    }
  }

  function renderRows() {
    if (countdownTimerId) {
      clearInterval(countdownTimerId);
      countdownTimerId = null;
    }

    let filtered = [...allBookings];
    if (currentFilter === 'UPCOMING') {
      filtered = filtered.filter(b => ['HOLDING', 'AWAITING_CONFIRMATION', 'CONFIRMED'].includes(getUnifiedStatus(b).key));
    } else if (currentFilter === 'COMPLETED') {
      filtered = filtered.filter(b => getUnifiedStatus(b).key === 'COMPLETED');
    } else if (currentFilter === 'CANCELLED') {
      filtered = filtered.filter(b => getUnifiedStatus(b).key === 'CANCELLED');
    }

    if (!filtered.length) {
      tbody.innerHTML = `<tr><td colspan="7" class="table-empty"><p style="font-weight:500;margin-bottom:4px;">Chưa có lịch đặt nào trong mục này.</p><a href="danh_sach_san.html" class="btn btn--primary btn--sm" style="margin-top:8px;">Tìm và đặt sân ngay</a></td></tr>`;
      return;
    }

    tbody.innerHTML = filtered.map(b => {
      const id = valueOf(b, 'id', 'bookingId', 'MaDat');
      const code = valueOf(b, 'code', 'bookingCode', 'MaDatCode') || `#BK-${id}`;
      const venue = valueOf(b, 'venueName', 'facilityName', 'TenCoSo') || 'Cơ sở cầu lông';
      const court = valueOf(b, 'courtName', 'TenSan') || 'Sân';
      const date = valueOf(b, 'useDate', 'NgaySuDung');
      const start = valueOf(b, 'startTime', 'GioBatDau');
      const end = valueOf(b, 'endTime', 'GioKetThuc');
      const amount = valueOf(b, 'totalAmount', 'TongTien');
      const startAt = parseLocalStart(date, start);
      const isFuture = startAt && startAt.getTime() > Date.now();

      const st = getUnifiedStatus(b);
      const isHolding = st.key === 'HOLDING';
      const ownerExpiry = valueOf(b, 'ownerConfirmationExpiresAt', 'HetHanXacNhanChuSan');
      const isWithin20mOfPayment = ownerExpiry ? (new Date(ownerExpiry).getTime() > Date.now()) : false;
      const canCancel = isFuture && (isHolding || (st.key === 'AWAITING_CONFIRMATION' && isWithin20mOfPayment));
      const payUrl = `dat_lich_thanh_cong.html?id=${encodeURIComponent(id)}&payment=retry`;

      let noteHtml = '';
      if (isHolding && st.holdExpiry) {
        noteHtml = `<div class="countdown-text" data-hold-expiry="${escapeHtml(st.holdExpiry)}" style="font-size:11px;color:#d97706;font-weight:600;margin-top:3px;">${escapeHtml(st.note)}</div>`;
      } else if (st.note) {
        const noteColor = st.key === 'AWAITING_CONFIRMATION' ? '#0284c7' : 'var(--ink-muted)';
        noteHtml = `<div style="font-size:11px;color:${noteColor};margin-top:3px;max-width:240px;line-height:1.3;">${escapeHtml(st.note)}</div>`;
      }

      const statusHtml = `<span class="badge ${st.css}">${escapeHtml(st.label)}</span>${noteHtml}`;

      let actionHtml = '';
      if (isHolding) {
        actionHtml = `<div style="display:flex;gap:6px;justify-content:flex-end;align-items:center;">
          <a href="${payUrl}" class="btn btn--primary btn--sm" style="font-size:0.8rem;padding:4px 10px;text-decoration:none;">Thanh toán</a>
          <button type="button" class="btn btn--outline btn--sm btn-cancel-booking" data-id="${Number(id)}" style="color:var(--danger-ink);border-color:#fca5a5;font-size:0.8rem;padding:4px 10px;">Hủy</button>
          <button type="button" class="btn-view-detail" data-id="${Number(id)}" title="Xem chi tiết">
            <span class="material-symbols-outlined" style="font-size:16px;">visibility</span> Chi tiết
          </button>
        </div>`;
      } else if (canCancel) {
        actionHtml = `<div style="display:flex;gap:6px;justify-content:flex-end;align-items:center;">
          <button type="button" class="btn btn--outline btn--sm btn-cancel-booking" data-id="${Number(id)}" style="color:var(--danger-ink);border-color:#fca5a5;font-size:0.8rem;padding:4px 10px;">Hủy đặt</button>
          <button type="button" class="btn-view-detail" data-id="${Number(id)}" title="Xem chi tiết">
            <span class="material-symbols-outlined" style="font-size:16px;">visibility</span> Chi tiết
          </button>
        </div>`;
      } else {
        actionHtml = `<div style="display:flex;gap:6px;justify-content:flex-end;align-items:center;">
          <button type="button" class="btn-view-detail" data-id="${Number(id)}" title="Xem chi tiết">
            <span class="material-symbols-outlined" style="font-size:16px;">visibility</span> Chi tiết
          </button>
        </div>`;
      }

      return `<tr class="booking-row" data-id="${Number(id)}" title="Nhấp để xem chi tiết lịch đặt">
        <td><strong class="booking-code-cell">${escapeHtml(code)}</strong></td>
        <td><div style="font-weight:600;">${escapeHtml(venue)}</div><div style="font-size:var(--text-xs);color:var(--ink-soft);">${escapeHtml(court)}</div></td>
        <td>${formatDate(date)}</td>
        <td>${formatTime(start)} - ${formatTime(end)}</td>
        <td><strong style="color:var(--accent);">${amount == null ? '—' : formatCurrency(amount)}</strong></td>
        <td><div style="display:flex;flex-direction:column;gap:2px;align-items:flex-start;">${statusHtml}</div></td>
        <td style="text-align:right;">${actionHtml}</td>
      </tr>`;
    }).join('');

    // Click anywhere on row to view booking details
    tbody.querySelectorAll('.booking-row').forEach(row => {
      row.addEventListener('click', (e) => {
        if (e.target.closest('button, a')) return;
        const id = Number(row.dataset.id);
        const b = allBookings.find(item => Number(valueOf(item, 'id', 'bookingId', 'MaDat')) === id);
        if (b) openBookingDetailModal(b);
      });
    });

    // Click "Chi tiết" button
    tbody.querySelectorAll('.btn-view-detail').forEach(button => {
      button.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = Number(button.dataset.id);
        const b = allBookings.find(item => Number(valueOf(item, 'id', 'bookingId', 'MaDat')) === id);
        if (b) openBookingDetailModal(b);
      });
    });

    // Cancel booking buttons
    tbody.querySelectorAll('.btn-cancel-booking').forEach(button => {
      button.addEventListener('click', async (e) => {
        e.stopPropagation();
        const id = Number(button.dataset.id);
        if (!id) return;
        const confirmed = await showConfirmModal({
          title: 'Xác nhận hủy đặt sân',
          message: 'Bạn có chắc chắn muốn hủy đơn đặt sân này không?',
          note: 'Lưu ý: Đối với đơn đã thanh toán, bạn chỉ có thể hủy trong vòng 20 phút sau khi thanh toán. Sau 20 phút đơn sẽ tự động duyệt và không thể hủy.',
          confirmText: 'Xác nhận hủy',
          cancelText: 'Quay lại',
          isDanger: true,
          icon: 'warning'
        });
        if (!confirmed) return;
        button.disabled = true; button.textContent = 'Đang hủy…';
        try {
          await cancelBooking(id, 'Khách hàng hủy trên giao diện');
          showToast('Đã gửi yêu cầu hủy và cập nhật lịch đặt.', 'success');
          await loadData();
        } catch (error) {
          showToast(error.message || 'Không thể hủy lịch đặt.', 'error');
          button.disabled = false; button.textContent = 'Hủy đặt';
        }
      });
    });

    startCountdownUpdater();
  }

  async function loadData() {
    tbody.innerHTML = '<tr><td colspan="7" class="table-empty">Đang tải lịch đặt…</td></tr>';
    try {
      const response = await fetchMyBookings();
      allBookings = Array.isArray(response) ? response : (response?.data ?? response?.items ?? []);
      renderRows();
    } catch (error) {
      tbody.innerHTML = `<tr><td colspan="7" class="table-empty" style="color:var(--danger-ink);">Không thể tải lịch đặt. ${escapeHtml(error.message || 'Vui lòng kiểm tra kết nối.')}</td></tr>`;
    }
  }

  await loadData();
  tabs.forEach(tab => tab.addEventListener('click', () => {
    tabs.forEach(t => t.classList.remove('active'));
    tab.classList.add('active'); currentFilter = tab.dataset.status || 'ALL'; renderRows();
  }));
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initBookings);
else initBookings();
