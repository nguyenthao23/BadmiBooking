/* Create a server-validated booking hold, then initialize a signed VNPAY payment request, or create a match session. */
import { createBooking, initializePayment, createMatch } from '../services/api.js';
import { getToken, getProfile, enforceRoleAccess } from '../services/auth.js';
import { formatDate, formatTime, formatCurrency, escapeHtml } from '../utils/format.js';
import { showToast } from '../components/toast.js';
import { initNav } from '../components/nav.js';

const IDEMPOTENCY_KEY = 'badmi_pending_booking_idempotency';

async function initCheckout() {
  await initNav();

  const profile = await getProfile().catch(() => null);
  const user = profile?.user;
  if (!user) {
    showToast('Vui lòng đăng nhập để tiếp tục.', 'info');
    window.location.href = 'dang_nhap.html';
    return;
  }

  if (!enforceRoleAccess(user)) {
    return;
  }

  const raw = sessionStorage.getItem('badmi_pending_booking');
  if (!raw) {
    showToast('Không tìm thấy lựa chọn đặt sân. Vui lòng chọn lại khung giờ.', 'error');
    window.location.href = 'danh_sach_san.html';
    return;
  }

  let booking;
  try { booking = JSON.parse(raw); }
  catch {
    sessionStorage.removeItem('badmi_pending_booking');
    showToast('Thông tin đặt sân không hợp lệ. Vui lòng chọn lại.', 'error');
    window.location.href = 'danh_sach_san.html';
    return;
  }

  document.getElementById('chk-venue').textContent = booking.venueName || '—';
  document.getElementById('chk-court').textContent = booking.courtName || '—';
  document.getElementById('chk-date').textContent = formatDate(booking.useDate) || '—';
  document.getElementById('chk-time').textContent = `${formatTime(booking.startTime)} – ${formatTime(booking.endTime)} (${booking.durationMinutes || 30} phút)`;
  document.getElementById('chk-total').textContent = formatCurrency(booking.estimatedTotal || 0);

  // --- Option Ghép Sân elements & logic ---
  const chkEnableMatch = document.getElementById('chk-enable-match');
  const matchOptionCard = document.getElementById('match-option-card');
  const matchDetailsSection = document.getElementById('match-details-section');
  const sectionPaymentDirect = document.getElementById('section-payment-direct');
  const sectionPaymentMatch = document.getElementById('section-payment-match');

  const maleInput = document.getElementById('chk-match-male-count');
  const femaleInput = document.getElementById('chk-match-female-count');
  const displayTotalSlots = document.getElementById('chk-display-total-slots');
  const inputTotalSlots = document.getElementById('chk-input-total-slots');
  const slotCountWarning = document.getElementById('chk-slot-count-warning');
  const slotsSkillContainer = document.getElementById('chk-slots-skill-container');
  const quickSkillSelect = document.getElementById('chk-quick-skill-select');
  const matchPerPersonDisplay = document.getElementById('chk-match-per-person');
  const matchDescInput = document.getElementById('chk-match-desc');
  const btn = document.getElementById('btn-confirm-booking');

  const totalAmount = Number(booking.estimatedTotal || 0);

  function renderSlotSkillRows(maleCount, femaleCount) {
    if (!slotsSkillContainer) return;

    const previousSelections = {};
    slotsSkillContainer.querySelectorAll('.slot-skill-select').forEach(sel => {
      const idx = sel.dataset.slotIndex;
      if (idx) previousSelections[idx] = sel.value;
    });

    const defaultQuickVal = quickSkillSelect?.value || 'Trung bình';

    const skillOptions = [
      { value: 'Không yêu cầu', label: 'Không yêu cầu ' },
      { value: 'Mới chơi', label: 'Người mới chơi' },
      { value: 'Trung bình', label: 'Trung bình' },
      { value: 'Khá - Nâng cao', label: 'Khá / Nâng cao' }
    ];

    let html = '';

    // Slot 1: ALWAYS Host - NO GENDER BADGE
    const hostSkillVal = previousSelections[1] || defaultQuickVal;
    html += `
      <div class="slot-skill-row">
        <div class="slot-skill-meta">
          <span class="slot-skill-name">Bạn (Chủ phòng)</span>
        </div>
        <select class="slot-skill-select" data-slot-index="1">
          ${skillOptions.map(opt => `<option value="${opt.value}" ${opt.value === hostSkillVal ? 'selected' : ''}>${opt.label}</option>`).join('')}
        </select>
      </div>
    `;

    let slotIndex = 2;

    for (let m = 1; m <= maleCount; m++) {
      const savedVal = previousSelections[slotIndex] || defaultQuickVal;
      html += `
        <div class="slot-skill-row">
          <div class="slot-skill-meta">
            <span class="slot-skill-name">Vị trí ${slotIndex}</span>
            <span class="slot-gender-badge slot-gender-badge--male">Nam</span>
          </div>
          <select class="slot-skill-select" data-slot-index="${slotIndex}">
            ${skillOptions.map(opt => `<option value="${opt.value}" ${opt.value === savedVal ? 'selected' : ''}>${opt.label}</option>`).join('')}
          </select>
        </div>
      `;
      slotIndex++;
    }

    for (let f = 1; f <= femaleCount; f++) {
      const savedVal = previousSelections[slotIndex] || defaultQuickVal;
      html += `
        <div class="slot-skill-row">
          <div class="slot-skill-meta">
            <span class="slot-skill-name">Vị trí ${slotIndex}</span>
            <span class="slot-gender-badge slot-gender-badge--female">Nữ</span>
          </div>
          <select class="slot-skill-select" data-slot-index="${slotIndex}">
            ${skillOptions.map(opt => `<option value="${opt.value}" ${opt.value === savedVal ? 'selected' : ''}>${opt.label}</option>`).join('')}
          </select>
        </div>
      `;
      slotIndex++;
    }

    slotsSkillContainer.innerHTML = html;
  }

  function updateMatchCalculation() {
    const male = Math.max(0, parseInt(maleInput?.value, 10) || 0);
    const female = Math.max(0, parseInt(femaleInput?.value, 10) || 0);
    const total = 1 + male + female;

    if (displayTotalSlots) displayTotalSlots.textContent = `${total} người`;
    if (inputTotalSlots) inputTotalSlots.value = total;

    const isValid = (male + female >= 1) && (total >= 2 && total <= 12);
    if (slotCountWarning) slotCountWarning.style.display = isValid ? 'none' : 'block';
    if (chkEnableMatch?.checked && btn) {
      btn.disabled = !isValid;
    }

    const perPerson = total > 0 ? Math.round(totalAmount / total) : 0;
    if (matchPerPersonDisplay) {
      matchPerPersonDisplay.textContent = `${formatCurrency(perPerson)} (${total > 0 ? `${total} người` : 'chưa đủ'})`;
    }

    renderSlotSkillRows(male, female);
  }

  // Stepper events
  document.getElementById('btn-chk-dec-male')?.addEventListener('click', () => {
    if (maleInput) {
      maleInput.value = Math.max(0, (parseInt(maleInput.value, 10) || 0) - 1);
      updateMatchCalculation();
    }
  });
  document.getElementById('btn-chk-inc-male')?.addEventListener('click', () => {
    if (maleInput) {
      maleInput.value = Math.min(11, (parseInt(maleInput.value, 10) || 0) + 1);
      updateMatchCalculation();
    }
  });
  maleInput?.addEventListener('input', updateMatchCalculation);

  document.getElementById('btn-chk-dec-female')?.addEventListener('click', () => {
    if (femaleInput) {
      femaleInput.value = Math.max(0, (parseInt(femaleInput.value, 10) || 0) - 1);
      updateMatchCalculation();
    }
  });
  document.getElementById('btn-chk-inc-female')?.addEventListener('click', () => {
    if (femaleInput) {
      femaleInput.value = Math.min(11, (parseInt(femaleInput.value, 10) || 0) + 1);
      updateMatchCalculation();
    }
  });
  femaleInput?.addEventListener('input', updateMatchCalculation);

  quickSkillSelect?.addEventListener('change', () => {
    const val = quickSkillSelect.value;
    if (!val || !slotsSkillContainer) return;
    slotsSkillContainer.querySelectorAll('.slot-skill-select').forEach(sel => {
      sel.value = val;
    });
  });

  // Toggle match mode
  function applyMatchToggleState() {
    const isMatch = Boolean(chkEnableMatch?.checked);

    if (isMatch) {
      if (matchDetailsSection) matchDetailsSection.style.display = 'block';
      if (matchOptionCard) {
        matchOptionCard.style.borderColor = 'var(--accent, #0284c7)';
        matchOptionCard.style.backgroundColor = '#f0f9ff';
      }
      if (sectionPaymentDirect) sectionPaymentDirect.style.display = 'none';
      if (sectionPaymentMatch) sectionPaymentMatch.style.display = 'block';
      if (btn) {
        btn.innerHTML = '<span class="material-symbols-outlined" style="font-size:20px; vertical-align:-4px; margin-right:6px;">group_add</span><span>Xác nhận mở phiên ghép sân</span>';
      }
      updateMatchCalculation();
    } else {
      if (matchDetailsSection) matchDetailsSection.style.display = 'none';
      if (matchOptionCard) {
        matchOptionCard.style.borderColor = '#e2e8f0';
        matchOptionCard.style.backgroundColor = '#ffffff';
      }
      if (sectionPaymentDirect) sectionPaymentDirect.style.display = 'block';
      if (sectionPaymentMatch) sectionPaymentMatch.style.display = 'none';
      if (btn) {
        btn.disabled = false;
        btn.innerHTML = '<span>Xác nhận đặt sân</span>';
      }
    }
  }

  chkEnableMatch?.addEventListener('change', applyMatchToggleState);

  // Check if booking was marked as match or query param indicates match
  const params = new URLSearchParams(window.location.search);
  if (params.get('mode') === 'match' || booking.isMatch) {
    if (chkEnableMatch) chkEnableMatch.checked = true;
  }
  applyMatchToggleState();

  // Button confirm click handler
  btn.addEventListener('click', async () => {
    const isMatch = Boolean(chkEnableMatch?.checked);

    // --- CASE 1: MATCHMAKING FLOW (Tạo phiên ghép sân & Giữ sân) ---
    if (isMatch) {
      const matchStart = new Date(`${booking.useDate}T${booking.startTime}`);
      if (Number.isNaN(matchStart.getTime()) || matchStart.getTime() < Date.now() + 2 * 60 * 60 * 1000 - 60 * 1000) {
        showToast('Giờ thi đấu phiên ghép phải cách hiện tại tối thiểu 2 giờ để đủ thời gian gom người và chốt phiên.', 'error');
        return;
      }

      const total = parseInt(inputTotalSlots?.value, 10) || 0;
      if (total < 2 || total > 12) {
        showToast('Tổng số người tham gia phải từ 2 đến 12 người.', 'error');
        return;
      }

      // Extract skill level from slot selects
      const skillSelects = [...(slotsSkillContainer?.querySelectorAll('.slot-skill-select') || [])];
      const skills = skillSelects.map(s => s.value);
      let finalSkillLevel = 'Không yêu cầu';
      if (skills.length > 0) {
        const allSame = skills.every(v => v === skills[0]);
        if (allSame) {
          finalSkillLevel = skills[0];
        } else {
          const nonDefault = skills.filter(v => v !== 'Không yêu cầu');
          finalSkillLevel = nonDefault.length > 0 ? nonDefault[0] : 'Không yêu cầu';
        }
      }

      const desc = (matchDescInput?.value || '').trim();
      if (desc.length > 500) {
        showToast('Mô tả phiên ghép sân không được vượt quá 500 ký tự.', 'error');
        matchDescInput?.focus();
        return;
      }

      btn.disabled = true;
      btn.innerHTML = '<span class="material-symbols-outlined" style="font-size:18px; animation:spin 1s linear infinite;">progress_activity</span> Đang tạo phiên ghép sân…';

      try {
        await createMatch({
          courtId: Number(booking.courtId),
          matchDate: booking.useDate,
          startTime: booking.startTime.length === 5 ? `${booking.startTime}:00` : booking.startTime,
          endTime: booking.endTime.length === 5 ? `${booking.endTime}:00` : booking.endTime,
          totalSlots: total,
          minimumSlots: 2,
          skillLevel: finalSkillLevel,
          description: desc
        });

        sessionStorage.removeItem('badmi_pending_booking');
        sessionStorage.removeItem(IDEMPOTENCY_KEY);

        showToast('Mở phiên ghép sân thành công! Bạn có thể quản lý thành viên và theo dõi thanh toán VNPAY (30 phút).', 'success');

        setTimeout(() => {
          window.location.href = 'ghep_san.html?tab=my-sessions';
        }, 700);
      } catch (matchErr) {
        showToast(matchErr.message || 'Không thể tạo phiên ghép sân. Vui lòng thử lại.', 'error');
        btn.disabled = false;
        btn.innerHTML = '<span class="material-symbols-outlined" style="font-size:20px; vertical-align:-4px; margin-right:6px;">group_add</span><span>Xác nhận mở phiên ghép sân</span>';
      }
      return;
    }

    // --- CASE 2: REGULAR COURT BOOKING FLOW (Thanh toán trực tiếp 100% qua VNPAY) ---
    btn.disabled = true;
    btn.textContent = 'Đang kiểm tra và giữ chỗ…';
    try {
      let idempotencyKey = sessionStorage.getItem(IDEMPOTENCY_KEY);
      if (!idempotencyKey) {
        idempotencyKey = `badmi-${crypto.randomUUID()}`;
        sessionStorage.setItem(IDEMPOTENCY_KEY, idempotencyKey);
      }

      const result = await createBooking({
        courtId: Number(booking.courtId),
        useDate: booking.useDate,
        startTime: booking.startTime.length === 5 ? `${booking.startTime}:00` : booking.startTime,
        endTime: booking.endTime.length === 5 ? `${booking.endTime}:00` : booking.endTime,
        idempotencyKey
      });
      const data = result?.data || result;
      const bookingId = data?.bookingId || data?.id || data?.MaDat || data?.maDat;
      const bookingCode = data?.bookingCode || data?.code || data?.MaDatCode || data?.maDatCode || (bookingId ? `BB-${bookingId}` : '');
      if (!bookingId) throw new Error('Máy chủ chưa trả về mã giữ chỗ. Vui lòng kiểm tra lịch đặt trước khi thử lại.');

      sessionStorage.removeItem('badmi_pending_booking');
      sessionStorage.removeItem(IDEMPOTENCY_KEY);
      sessionStorage.setItem('badmi_last_booking_success', JSON.stringify({
        bookingId,
        bookingCode,
        venueName: booking.venueName,
        courtName: booking.courtName,
        useDate: booking.useDate,
        startTime: booking.startTime,
        endTime: booking.endTime,
        totalAmount: data?.TongTien ?? data?.totalAmount ?? booking.estimatedTotal,
        status: data?.TrangThai ?? data?.status ?? 'CHO_XAC_NHAN',
        paymentStatus: data?.TrangThaiThanhToan ?? data?.paymentStatus ?? 'CHUA_THANH_TOAN',
        holdExpiresAt: data?.HetHanGiuCho ?? data?.holdExpiresAt ?? null
      }));

      btn.textContent = 'Đang chuyển sang VNPAY…';
      try {
        const payResponse = await initializePayment({
          bookingId: Number(bookingId),
          idempotencyKey: `${idempotencyKey}-payment`
        });
        const paymentData = payResponse?.data || payResponse;
        if (!paymentData?.paymentUrl) throw new Error('Máy chủ chưa trả về liên kết thanh toán VNPAY.');
        sessionStorage.setItem('badmi_last_vnpay_reference', paymentData.merchantReference || '');
        window.location.assign(paymentData.paymentUrl);
      } catch (paymentError) {
        showToast(`Đã giữ chỗ nhưng chưa khởi tạo được thanh toán: ${paymentError.message || 'Vui lòng thử lại.'}`, 'warning');
        window.location.href = `dat_lich_thanh_cong.html?id=${encodeURIComponent(bookingId)}&payment=retry`;
      }
    } catch (error) {
      showToast(error.message || 'Không thể giữ chỗ. Lịch có thể vừa thay đổi.', 'error');
      btn.disabled = false;
      btn.textContent = 'Tạo giữ chỗ và thanh toán VNPAY';
    }
  });
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initCheckout);
else initCheckout();
