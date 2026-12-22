/* Customer court booking timeline. Availability and tariffs are always read from API. */
import { fetchVenueById, fetchVenues, fetchCourtsByVenue, fetchCourtAvailability, createMatch, updateUserProfile } from '../services/api.js';
import { getToken, getProfile, enforceRoleAccess, getCurrentUser, updateCurrentSessionUser } from '../services/auth.js';
import { formatCurrency, escapeHtml, bindPhoneInput, validatePhoneDetailed } from '../utils/format.js';
import { showToast } from '../components/toast.js';
import { initNav } from '../components/nav.js';
import { openModal, closeModal, initModals } from '../components/modal.js';
import { formatVenueImageUrl } from '../utils/venue-images.js';

const pad = (n) => String(n).padStart(2, '0');
const localDate = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const timeText = (value) => String(value || '').slice(0, 5);
const venueIdOf = (v) => Number(v?.id ?? v?.MaCoSo ?? 0);
const courtIdOf = (c) => Number(c?.id ?? c?.courtId ?? c?.MaSan ?? 0);
const courtNameOf = (c) => c?.name ?? c?.TenSan ?? 'Sân';

function extractPeakHour(text) {
  if (!text) return null;
  const match = String(text).match(/\[PEAK_HOUR:(\d{1,2}:\d{2})\]/);
  return match ? match[1] : null;
}

function startMinutes(time) {
  const [h, m] = timeText(time).split(':').map(Number);
  return h * 60 + m;
}

function makeSlotStarts() {
  const slots = [];
  // Last interval is 22:00–22:30, so 22:00 must be displayed as a start.
  for (let minutes = 5 * 60; minutes <= 22 * 60; minutes += 30) {
    slots.push(`${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`);
  }
  return slots;
}

function normaliseAvailability(response) {
  const slots = response?.slots ?? response?.Slots ?? response?.data?.slots ?? [];
  if (!Array.isArray(slots)) throw new Error('Dữ liệu lịch trống không hợp lệ.');
  return slots.map((slot) => ({
    start: timeText(slot.startTime ?? slot.time ?? slot.GioBatDau),
    end: timeText(slot.endTime ?? slot.GioKetThuc),
    available: slot.isAvailable === true || slot.ConTrong === true || slot.status === 'AVAILABLE',
    status: String(slot.status ?? (slot.ConTrong ? 'AVAILABLE' : 'BOOKED')).toUpperCase(),
    hourlyRate: Number(slot.price ?? slot.Gia ?? 0),
    rateType: slot.rateType ?? slot.LoaiGia ?? ''
  }));
}

document.addEventListener('DOMContentLoaded', async () => {
  await initNav().catch(() => {});
  initModals();

  const profile = await getProfile().catch(() => null);
  const user = profile?.user;
  if (!enforceRoleAccess(user)) {
    return;
  }

  const params = new URLSearchParams(window.location.search);
  const isMatchMode = params.get('mode') === 'match';
  const initialVenueId = Number(params.get('venueId') || 0);
  const initialCourtId = Number(params.get('courtId') || 0);
  const venueNameEl = document.getElementById('venue-name');
  const venueAreaLabel = document.getElementById('venue-area-label');
  const venueSelect = document.getElementById('venue-select');
  const dateInput = document.getElementById('court-date');
  const headers = document.getElementById('time-headers-track');
  const rows = document.getElementById('court-rows-container');
  const selectedCourtLabel = document.getElementById('selected-court-label');
  const selectedDurationLabel = document.getElementById('selected-duration-label');
  const selectedTimeRange = document.getElementById('selected-time-range');
  const totalPriceDisplay = document.getElementById('total-price-display');
  const nextButton = document.getElementById('btn-booking-next');
  const pricingModal = document.getElementById('pricing-modal');
  const pricingRateList = document.getElementById('pricing-rate-list');
  const pricingPolicyNote = document.getElementById('pricing-policy-note');
  const matchModeIndicator = document.getElementById('match-mode-indicator');
  const btnChangeVenue = document.getElementById('btn-change-venue');
  const allTimeStarts = makeSlotStarts();

  if (!rows || !dateInput || !nextButton || !headers) return;

  // Configure Match Mode UI
  if (isMatchMode) {
    if (matchModeIndicator) matchModeIndicator.style.display = 'inline-flex';
    if (btnChangeVenue) btnChangeVenue.style.display = 'inline-flex';
    nextButton.innerHTML = '<span>Tiếp tục </span><span class="material-symbols-outlined" style="font-size:18px;">group_add</span>';
    nextButton.title = 'Điền thông tin và mở phiên ghép sân';
  }

  const today = localDate(new Date());
  dateInput.min = today;
  dateInput.value = today;
  if (isMatchMode) {
    const maxDate = new Date();
    maxDate.setDate(maxDate.getDate() + 7);
    dateInput.max = localDate(maxDate);
  }
  document.documentElement.style.setProperty('--slot-count', String(allTimeStarts.length));
  headers.style.gridTemplateColumns = `repeat(${allTimeStarts.length}, minmax(48px, 1fr))`;
  headers.innerHTML = allTimeStarts.map((time, index) =>
    `<span class="time-slot-label ${index % 2 === 0 ? 'bold-hour' : ''}">${time}</span>`
  ).join('');

  document.getElementById('open-pricing-btn')?.addEventListener('click', () => pricingModal?.classList.remove('hidden'));
  document.getElementById('close-pricing-btn')?.addEventListener('click', () => pricingModal?.classList.add('hidden'));
  document.getElementById('close-pricing-footer-btn')?.addEventListener('click', () => pricingModal?.classList.add('hidden'));
  pricingModal?.addEventListener('click', (event) => {
    if (event.target === pricingModal) pricingModal.classList.add('hidden');
  });

  let venueId = initialVenueId;
  let currentVenue = null;
  let currentCourts = [];
  let availabilityByCourt = new Map();
  let isPointerDown = false;
  let dragModeSelect = true;
  let lastPointerTime = 0;

  function resetSelection() {
    rows.querySelectorAll('.court-slot.selected').forEach((slot) => {
      slot.classList.remove('selected');
      slot.innerHTML = '';
    });
    recalculateSummary();
  }

  function selectedSlots() {
    return [...rows.querySelectorAll('.court-slot.selected')]
      .sort((a, b) => a.dataset.start.localeCompare(b.dataset.start));
  }

  function isContinuous(slots) {
    if (slots.length <= 1) return true;
    return slots.every((slot, index) => index === 0 || slots[index - 1].dataset.end === slot.dataset.start);
  }

  function toggleSlot(slot, forceState) {
    if (slot.disabled || !slot.classList.contains('court-slot')) return;
    const existing = selectedSlots();
    const courtId = slot.dataset.courtId;
    if (existing.length && existing[0].dataset.courtId !== courtId) {
      existing.forEach((item) => { item.classList.remove('selected'); item.innerHTML = ''; });
    }

    const select = forceState ?? !slot.classList.contains('selected');
    if (select) {
      slot.classList.add('selected');
      slot.innerHTML = '<span class="material-symbols-outlined" aria-hidden="true" style="font-size:18px;">check</span>';
    } else {
      slot.classList.remove('selected');
      slot.innerHTML = '';
    }
  }

  function recalculateSummary() {
    const slots = selectedSlots();
    if (!slots.length) {
      selectedCourtLabel.textContent = 'Chưa chọn sân';
      selectedDurationLabel.textContent = 'Vui lòng chọn các khung 30 phút liên tiếp';
      selectedTimeRange.textContent = 'Chưa có thời gian đặt sân';
      totalPriceDisplay.textContent = formatCurrency(0);
      nextButton.disabled = true;
      return;
    }

    if (!isContinuous(slots)) {
      selectedCourtLabel.textContent = `Sân: ${slots[0].dataset.courtName}`;
      selectedDurationLabel.textContent = 'Các khung giờ phải liền nhau, không được bỏ trống ở giữa';
      selectedTimeRange.textContent = 'Vui lòng chọn lại khoảng giờ liên tục';
      totalPriceDisplay.textContent = '—';
      nextButton.disabled = true;
      return;
    }

    const total = slots.reduce((sum, slot) => sum + Number(slot.dataset.slotAmount || 0), 0);
    const duration = slots.length * 30;
    const hours = Math.floor(duration / 60);
    const minutes = duration % 60;
    const durationLabel = [hours ? `${hours} giờ` : '', minutes ? `${minutes} phút` : ''].filter(Boolean).join(' ');
    selectedCourtLabel.textContent = `Sân: ${slots[0].dataset.courtName}`;
    selectedDurationLabel.textContent = `${durationLabel} • ${slots.length} khung 30 phút`;
    selectedTimeRange.textContent = `${slots[0].dataset.start} – ${slots.at(-1).dataset.end} • ${dateInput.value}`;
    totalPriceDisplay.textContent = formatCurrency(total);
    nextButton.disabled = false;
  }

  async function loadVenuesIntoSelect() {
    if (!venueSelect && venueId) return;
    const response = await fetchVenues({ page: 1, pageSize: 100 });
    const items = response?.items ?? response?.Items ?? [];
    if (!items.length) throw new Error('Hiện chưa có cơ sở nào được phép nhận đặt sân.');
    if (!venueId || !items.some((v) => venueIdOf(v) === venueId)) venueId = venueIdOf(items[0]);
    if (venueSelect) {
      venueSelect.replaceChildren();
      items.forEach((venue) => {
        const id = venueIdOf(venue);
        if (!id) return;
        const option = document.createElement('option');
        option.value = String(id);
        option.textContent = venue.name ?? venue.TenCoSo ?? `Cơ sở ${id}`;
        venueSelect.appendChild(option);
      });
      venueSelect.value = String(venueId);
    }
  }

  async function loadTimeline() {
    nextButton.disabled = true;
    rows.innerHTML = '<div class="booking-loading" style="padding:40px;text-align:center;">Đang tải cơ sở, sân và lịch trống…</div>';
    try {
      // Always load actual public venues. Static options in the HTML are legacy placeholders.
      await loadVenuesIntoSelect();
      if (!venueId) throw new Error('Không xác định được cơ sở đặt sân.');
      currentVenue = await fetchVenueById(venueId);
      const venueName = currentVenue?.name ?? currentVenue?.TenCoSo ?? 'Cơ sở cầu lông';
      venueNameEl && (venueNameEl.textContent = venueName.toLocaleUpperCase('vi-VN'));
      venueAreaLabel && (venueAreaLabel.textContent = (currentVenue?.areaName ?? currentVenue?.TenKhuVuc ?? 'Khu vực').toLocaleUpperCase('vi-VN'));

      currentCourts = await fetchCourtsByVenue(venueId);
      if (!Array.isArray(currentCourts) || currentCourts.length === 0) {
        rows.innerHTML = '<div style="padding:40px;text-align:center;">Cơ sở này chưa có sân đang hoạt động.</div>';
        resetSelection();
        return;
      }

      const results = await Promise.all(currentCourts.map(async (court) => {
        const courtId = courtIdOf(court);
        try {
          const response = await fetchCourtAvailability(courtId, dateInput.value);
          return [courtId, { slots: normaliseAvailability(response), error: null }];
        } catch (error) {
          return [courtId, { slots: [], error }];
        }
      }));
      availabilityByCourt = new Map(results);

      rows.innerHTML = currentCourts.map((court) => {
        const id = courtIdOf(court);
        const name = courtNameOf(court);
        const courtAvailability = availabilityByCourt.get(id);
        const slotMap = new Map((courtAvailability?.slots ?? []).map((s) => [s.start, s]));
        const slotsMarkup = allTimeStarts.map((start) => {
          const endMinutes = startMinutes(start) + 30;
          const end = `${pad(Math.floor(endMinutes / 60))}:${pad(endMinutes % 60)}`;
          const data = slotMap.get(start);
          const nowMinutes = new Date().getHours() * 60 + new Date().getMinutes();
          const isPast = dateInput.value === today && startMinutes(start) <= nowMinutes;
          const isTooSoon = dateInput.value === today && startMinutes(start) < nowMinutes + (isMatchMode ? 120 : 30);
          if (courtAvailability?.error) {
            return `<button class="slot-locked" type="button" disabled title="Không tải được trạng thái khung giờ">Lỗi tải</button>`;
          }
          if (!data) return '<button class="slot-locked" type="button" disabled title="Ngoài giờ hoạt động">—</button>';
          if (isPast) return '<button class="slot-locked" type="button" disabled title="Khung giờ đã qua">—</button>';
          if (isTooSoon) return `<button class="slot-locked" type="button" disabled title="${isMatchMode ? 'Phiên ghép phải mở trước tối thiểu 2 giờ' : 'Phải đặt trước tối thiểu 30 phút'}">—</button>`;
          if (data.status === 'LOCKED') return `<button class="slot-locked" type="button" disabled title="${start}–${end}: sân đang bị khóa">Khóa</button>`;
          if (!data.available) return `<button class="slot-booked" type="button" disabled title="${start}–${end}: đã có lịch hoặc đang giữ chỗ">Đã đặt</button>`;
          if (!(data.hourlyRate > 0)) return `<button class="slot-locked" type="button" disabled title="Chưa có đơn giá hợp lệ">Giá?</button>`;
          const amount = Math.round(data.hourlyRate / 2);
          return `<button type="button" class="court-slot" data-court-id="${id}" data-court-name="${escapeHtml(name)}" data-start="${start}" data-end="${end}" data-slot-amount="${amount}" data-rate-type="${escapeHtml(data.rateType)}" title="${escapeHtml(name)}: ${start}–${end} · ${formatCurrency(amount)}"></button>`;
        }).join('');

        const isVip = (court.courtType === 'VIP' || court.LoaiSan === 'VIP') && !name.toUpperCase().includes('VIP');
        const vipBadge = isVip ? `<span class="badge badge--accent" style="font-size:10px;flex-shrink:0;">VIP</span>` : '';
        return `<div class="timeline-row" data-court-row="${id}" id="court-row-${id}">
          <div class="sticky-court-col">
            <div style="font-weight:700;font-size:13px;color:var(--header-bg);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;" title="${escapeHtml(name)}">${escapeHtml(name)}</div>
            ${vipBadge}
          </div>
          <div class="court-slots-track" style="grid-template-columns: repeat(${allTimeStarts.length}, minmax(48px, 1fr));">${slotsMarkup}</div>
        </div>`;
      }).join('');

      if (pricingRateList) {
        const peakHour = currentVenue?.peakHourStart || extractPeakHour(currentVenue?.description || currentVenue?.MoTa) || '17:00';

        // Tách sân theo loại: Sân tiêu chuẩn & Sân VIP
        const standardCourts = currentCourts.filter(c => {
          const isVip = (c.courtType === 'VIP' || c.LoaiSan === 'VIP') || (courtNameOf(c).toUpperCase().includes('VIP'));
          return !isVip;
        });
        const vipCourts = currentCourts.filter(c => {
          const isVip = (c.courtType === 'VIP' || c.LoaiSan === 'VIP') || (courtNameOf(c).toUpperCase().includes('VIP'));
          return isVip;
        });

        const stdDay = Number(currentVenue?.standardDayPrice ?? (standardCourts[0]?.dayPrice ?? standardCourts[0]?.GiaBanNgay ?? 0));
        const stdNight = Number(currentVenue?.standardNightPrice ?? (standardCourts[0]?.nightPrice ?? standardCourts[0]?.GiaBuoiToi ?? 0));
        const vipDay = Number(currentVenue?.vipDayPrice ?? (vipCourts[0]?.dayPrice ?? vipCourts[0]?.GiaBanNgay ?? 0));
        const vipNight = Number(currentVenue?.vipNightPrice ?? (vipCourts[0]?.nightPrice ?? vipCourts[0]?.GiaBuoiToi ?? 0));

        const cards = [];

        // 1. Nhóm Sân tiêu chuẩn
        if (standardCourts.length > 0 || stdDay > 0 || stdNight > 0 || (!vipCourts.length && !vipDay)) {
          cards.push(`
            <div class="pricing-rate-card">
              <div class="pricing-rate-head">
                <div style="display:flex;align-items:center;gap:8px;">
                  <strong style="font-size:15px;color:var(--ink);">Sân tiêu chuẩn</strong>
                  <span class="badge badge--success" style="font-size:11px;font-weight:600;">Tiêu chuẩn</span>
                </div>
                <span style="color:var(--ink-soft);font-size:12px;">${standardCourts.length ? `${standardCourts.length} sân áp dụng` : 'Giá niêm yết cơ sở'}</span>
              </div>
              <div class="pricing-rate-body" style="display:flex;flex-direction:column;gap:8px;margin-top:10px;">
                <div style="display:flex;justify-content:space-between;align-items:center;background:#fff;padding:8px 12px;border-radius:8px;border:1px solid #e2e8f0;">
                  <div style="display:flex;align-items:center;gap:8px;">
                    <span class="material-symbols-outlined" style="font-size:18px;color:#0284c7;">light_mode</span>
                    <span style="font-size:13px;color:var(--ink-soft);">Trước <strong>${peakHour}</strong>:</span>
                  </div>
                  <strong style="font-size:14px;color:var(--ink);">${stdDay > 0 ? `${formatCurrency(stdDay)} / giờ` : 'Chưa cập nhật'}</strong>
                </div>
                <div style="display:flex;justify-content:space-between;align-items:center;background:#fff;padding:8px 12px;border-radius:8px;border:1px solid #e2e8f0;">
                  <div style="display:flex;align-items:center;gap:8px;">
                    <span class="material-symbols-outlined" style="font-size:18px;color:#d97706;">dark_mode</span>
                    <span style="font-size:13px;color:var(--ink-soft);">Từ <strong>${peakHour}</strong>:</span>
                  </div>
                  <strong style="font-size:14px;color:var(--accent);">${stdNight > 0 ? `${formatCurrency(stdNight)} / giờ` : 'Chưa cập nhật'}</strong>
                </div>
              </div>
            </div>
          `);
        }

        // 2. Nhóm Sân VIP
        if (vipCourts.length > 0 || vipDay > 0 || vipNight > 0) {
          cards.push(`
            <div class="pricing-rate-card vip-card" style="border-color:#fde68a;background:linear-gradient(180deg,#fffdf5 0%,#ffffff 100%);">
              <div class="pricing-rate-head">
                <div style="display:flex;align-items:center;gap:8px;">
                  <strong style="font-size:15px;color:var(--ink);">Sân VIP</strong>
                  <span class="badge" style="font-size:11px;font-weight:700;background:#fef3c7;color:#b45309;border:1px solid #fde68a;">VIP</span>
                </div>
                <span style="color:var(--ink-soft);font-size:12px;">${vipCourts.length ? `${vipCourts.length} sân áp dụng` : 'Thảm cao cấp & tiện ích'}</span>
              </div>
              <div class="pricing-rate-body" style="display:flex;flex-direction:column;gap:8px;margin-top:10px;">
                <div style="display:flex;justify-content:space-between;align-items:center;background:#fff;padding:8px 12px;border-radius:8px;border:1px solid #fed7aa;">
                  <div style="display:flex;align-items:center;gap:8px;">
                    <span class="material-symbols-outlined" style="font-size:18px;color:#0284c7;">light_mode</span>
                    <span style="font-size:13px;color:var(--ink-soft);">Trước <strong>${peakHour}</strong>:</span>
                  </div>
                  <strong style="font-size:14px;color:var(--ink);">${vipDay > 0 ? `${formatCurrency(vipDay)} / giờ` : 'Chưa cập nhật'}</strong>
                </div>
                <div style="display:flex;justify-content:space-between;align-items:center;background:#fff;padding:8px 12px;border-radius:8px;border:1px solid #fed7aa;">
                  <div style="display:flex;align-items:center;gap:8px;">
                    <span class="material-symbols-outlined" style="font-size:18px;color:#d97706;">dark_mode</span>
                    <span style="font-size:13px;color:var(--ink-soft);">Từ <strong>${peakHour}</strong>:</span>
                  </div>
                  <strong style="font-size:14px;color:#b45309;">${vipNight > 0 ? `${formatCurrency(vipNight)} / giờ` : 'Chưa cập nhật'}</strong>
                </div>
              </div>
            </div>
          `);
        }

        pricingRateList.innerHTML = cards.join('');

        if (pricingPolicyNote) {
          pricingPolicyNote.innerHTML = `
            <div style="display:flex;align-items:flex-start;gap:10px;">
              <div style="font-size:12.5px;line-height:1.5;color:var(--ink-soft);">
            </div>
          `;
        }
      }

      const failedCourts = results.filter(([, value]) => value.error).length;
      if (failedCourts) showToast(`Không tải được lịch trống của ${failedCourts} sân. Các khung đó đã bị khóa chọn để tránh đặt nhầm.`, 'warning');
      resetSelection();
      if (initialCourtId) {
        const preferredRow = document.querySelector(`[data-court-row="${initialCourtId}"]`);
        if (preferredRow) {
          preferredRow.classList.add('court-row--preferred');
          preferredRow.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }
    } catch (error) {
      rows.innerHTML = `<div style="padding:40px;text-align:center;color:var(--danger-ink);">
        <p>Không thể tải dữ liệu đặt sân: ${escapeHtml(error.message)}</p>
        <button type="button" class="btn btn--outline" id="btn-retry-booking-load">Thử tải lại</button>
      </div>`;
      document.getElementById('btn-retry-booking-load')?.addEventListener('click', loadTimeline);
      recalculateSummary();
    }
  }

  rows.addEventListener('pointerdown', (event) => {
    const slot = event.target.closest('.court-slot');
    if (!slot || slot.disabled) return;
    if (event.cancelable) event.preventDefault();
    isPointerDown = true;
    lastPointerTime = Date.now();
    dragModeSelect = !slot.classList.contains('selected');
    toggleSlot(slot, dragModeSelect);
    recalculateSummary();
  });
  rows.addEventListener('pointerover', (event) => {
    if (!isPointerDown) return;
    const slot = event.target.closest('.court-slot');
    if (!slot) return;
    toggleSlot(slot, dragModeSelect);
    recalculateSummary();
  });
  window.addEventListener('pointerup', () => { isPointerDown = false; recalculateSummary(); });
  rows.addEventListener('click', (event) => {
    const slot = event.target.closest('.court-slot');
    if (!slot || Date.now() - lastPointerTime < 250) return;
    toggleSlot(slot);
    recalculateSummary();
  });

  dateInput.addEventListener('change', loadTimeline);
  venueSelect?.addEventListener('change', () => {
    venueId = Number(venueSelect.value);
    const url = new URL(window.location.href);
    url.searchParams.set('venueId', String(venueId));
    history.replaceState({}, '', url);
    loadTimeline();
  });

  // --- Match Mode & Details Modal Logic ---
  const modalMatchDetails = document.getElementById('modal-match-details');
  const formMatchDetails = document.getElementById('form-match-details');
  const summaryCourtName = document.getElementById('summary-court-name');
  const summaryVenueName = document.getElementById('summary-venue-name');
  const summaryMatchDate = document.getElementById('summary-match-date');
  const summaryMatchTime = document.getElementById('summary-match-time');
  const summaryMatchDuration = document.getElementById('summary-match-duration');
  const matchModalTotalPrice = document.getElementById('match-modal-total-price');
  const matchModalPerPerson = document.getElementById('match-modal-per-person');
  const inputMale = document.getElementById('input-male-count');
  const inputFemale = document.getElementById('input-female-count');
  const displayTotalSlots = document.getElementById('display-total-slots');
  const inputTotalSlots = document.getElementById('input-total-slots');
  const slotCountWarning = document.getElementById('slot-count-warning');
  const slotsSkillContainer = document.getElementById('slots-skill-container');
  const quickSkillSelect = document.getElementById('quick-skill-select');
  const btnSubmitMatch = document.getElementById('btn-submit-match-modal');
  const inputMatchDesc = document.getElementById('match-modal-desc');

  let currentSelectedSlots = [];
  let currentTotalCourtPrice = 0;

  function renderSlotSkillRows(maleCount, femaleCount) {
    if (!slotsSkillContainer) return;

    const previousSelections = {};
    slotsSkillContainer.querySelectorAll('.slot-skill-select').forEach(sel => {
      const idx = sel.dataset.slotIndex;
      if (idx) previousSelections[idx] = sel.value;
    });

    const defaultQuickVal = quickSkillSelect?.value || 'Trung bình';

    const skillOptions = [
      { value: 'Không yêu cầu', label: 'Không yêu cầu' },
      { value: 'Mới chơi', label: 'Mới chơi' },
      { value: 'Trung bình', label: 'Trung bình' },
      { value: 'Khá - Nâng cao', label: 'Khá / Nâng cao' }
    ];

    let html = '';

    // Slot 1: ALWAYS the Host - NO GENDER BADGE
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

    // Remaining Male Slots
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

    // Remaining Female Slots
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

  function updateMatchSlotsCalculation() {
    const male = Math.max(0, parseInt(inputMale?.value, 10) || 0);
    const female = Math.max(0, parseInt(inputFemale?.value, 10) || 0);
    const total = 1 + male + female; // 1 host + additional participants

    if (displayTotalSlots) displayTotalSlots.textContent = `${total} người`;
    if (inputTotalSlots) inputTotalSlots.value = total;

    const isValidSlots = (male + female >= 1) && (total >= 2 && total <= 12);
    if (slotCountWarning) slotCountWarning.style.display = isValidSlots ? 'none' : 'block';
    if (btnSubmitMatch) btnSubmitMatch.disabled = !isValidSlots;

    const perPerson = total > 0 ? Math.round(currentTotalCourtPrice / total) : 0;
    if (matchModalPerPerson) {
      matchModalPerPerson.textContent = total > 0 ? `${formatCurrency(perPerson)} (${total} người)` : '0 ₫';
    }

    renderSlotSkillRows(male, female);
  }

  // Steppers events
  document.getElementById('btn-dec-male')?.addEventListener('click', () => {
    if (inputMale) {
      inputMale.value = Math.max(0, (parseInt(inputMale.value, 10) || 0) - 1);
      updateMatchSlotsCalculation();
    }
  });
  document.getElementById('btn-inc-male')?.addEventListener('click', () => {
    if (inputMale) {
      inputMale.value = Math.min(11, (parseInt(inputMale.value, 10) || 0) + 1);
      updateMatchSlotsCalculation();
    }
  });
  inputMale?.addEventListener('input', updateMatchSlotsCalculation);

  document.getElementById('btn-dec-female')?.addEventListener('click', () => {
    if (inputFemale) {
      inputFemale.value = Math.max(0, (parseInt(inputFemale.value, 10) || 0) - 1);
      updateMatchSlotsCalculation();
    }
  });
  document.getElementById('btn-inc-female')?.addEventListener('click', () => {
    if (inputFemale) {
      inputFemale.value = Math.min(11, (parseInt(inputFemale.value, 10) || 0) + 1);
      updateMatchSlotsCalculation();
    }
  });
  inputFemale?.addEventListener('input', updateMatchSlotsCalculation);

  quickSkillSelect?.addEventListener('change', () => {
    const val = quickSkillSelect.value;
    if (!val || !slotsSkillContainer) return;
    slotsSkillContainer.querySelectorAll('.slot-skill-select').forEach(sel => {
      sel.value = val;
    });
  });

  // Submit Match Form
  formMatchDetails?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!currentSelectedSlots.length) {
      showToast('Chưa có khung giờ nào được chọn.', 'error');
      return;
    }

    const total = parseInt(inputTotalSlots?.value, 10) || 0;
    if (total < 2 || total > 12) {
      showToast('Tổng số người tham gia phải từ 2 đến 12 người.', 'error');
      return;
    }

    const first = currentSelectedSlots[0];
    const last = currentSelectedSlots.at(-1);

    // Extract dominant/selected skill level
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

    const desc = (inputMatchDesc?.value || '').trim();

    const hostPhoneInput = document.getElementById('match-host-phone-dl');
    const rawHostPhone = (hostPhoneInput?.value || '').trim();
    const phoneCheck = validatePhoneDetailed(rawHostPhone);
    if (!phoneCheck.valid) {
      showToast(phoneCheck.message, 'error');
      hostPhoneInput?.focus();
      return;
    }
    const normalizedPhone = phoneCheck.phone;

    try {
      const loggedUser = getCurrentUser();
      if (!loggedUser?.phoneNumber || loggedUser.phoneNumber !== normalizedPhone) {
        try {
          await updateUserProfile({ phoneNumber: normalizedPhone });
          updateCurrentSessionUser({ phoneNumber: normalizedPhone });
        } catch (syncErr) {
          console.warn('Could not update profile phone:', syncErr);
        }
      }

      if (btnSubmitMatch) {
        btnSubmitMatch.disabled = true;
        btnSubmitMatch.innerHTML = '<span class="material-symbols-outlined" style="font-size:18px; animation:spin 1s linear infinite;">progress_activity</span> Đang tạo phiên ghép...';
      }

      await createMatch({
        courtId: Number(first.dataset.courtId),
        matchDate: dateInput.value,
        startTime: `${first.dataset.start}:00`,
        endTime: `${last.dataset.end}:00`,
        totalSlots: total,
        minimumSlots: 2,
        skillLevel: finalSkillLevel,
        description: desc,
        phoneNumber: normalizedPhone
      });

      closeModal(modalMatchDetails);
      showToast('Mở phiên ghép sân thành công! Bạn có thể quản lý thành viên và theo dõi thanh toán VNPAY (30 phút).', 'success');

      setTimeout(() => {
        window.location.href = 'ghep_san.html?tab=my-sessions';
      }, 700);
    } catch (err) {
      showToast(err.message || 'Không thể tạo phiên ghép sân. Vui lòng thử lại.', 'error');
    } finally {
      if (btnSubmitMatch) {
        btnSubmitMatch.disabled = false;
        btnSubmitMatch.innerHTML = '<span>Tiếp tục mở phiên</span><span class="material-symbols-outlined" style="font-size:18px;">arrow_forward</span>';
      }
    }
  });

  // --- Modal Search & Select Venue (for changing venue) ---
  const modalSelectVenue = document.getElementById('modal-select-venue-match');
  const venueSearchInput = document.getElementById('venue-match-search-input');
  const venueAreaChips = document.getElementById('venue-match-area-chips');
  const venueMatchList = document.getElementById('venue-match-list');
  let cachedVenuesForPicker = [];
  let pickerSelectedArea = '';

  async function loadVenuesForPicker() {
    if (!venueMatchList) return;
    venueMatchList.innerHTML = '<div style="grid-column: 1 / -1; text-align: center; padding: 40px 0; color: #64748b;">Đang tải danh sách cơ sở...</div>';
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
              <span>${courtsCount} sân đang hoạt động</span>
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

  btnChangeVenue?.addEventListener('click', () => {
    openModal(modalSelectVenue);
    loadVenuesForPicker();
  });

  // Next Button Handler (Split between Normal Booking vs Matchmaking)
  nextButton.addEventListener('click', () => {
    const slots = selectedSlots();
    if (!slots.length || !isContinuous(slots)) {
      showToast('Hãy chọn một khoảng giờ liên tục trước khi tiếp tục.', 'error');
      return;
    }
    if (!getToken()) {
      showToast('Vui lòng đăng nhập để tiếp tục.', 'info');
      const returnUrl = `dat_lich.html?venueId=${venueId}${isMatchMode ? '&mode=match' : ''}${initialCourtId ? `&courtId=${initialCourtId}` : ''}`;
      window.location.href = `dang_nhap.html?returnUrl=${encodeURIComponent(returnUrl)}`;
      return;
    }

    const first = slots[0];
    const last = slots.at(-1);
    const total = slots.reduce((sum, slot) => sum + Number(slot.dataset.slotAmount || 0), 0);

    // MODE 1: MATCHMAKING FLOW (Do NOT go straight to checkout! Collect match details & hold court)
    if (isMatchMode) {
      const matchStart = new Date(`${dateInput.value}T${first.dataset.start}:00`);
      if (Number.isNaN(matchStart.getTime()) || matchStart.getTime() < Date.now() + 2 * 60 * 60 * 1000 - 60 * 1000) {
        showToast('Giờ thi đấu phiên ghép phải cách hiện tại tối thiểu 2 giờ để đủ thời gian gom người và chốt phiên.', 'error');
        return;
      }
      if (matchStart.getTime() > Date.now() + 7 * 24 * 60 * 60 * 1000) {
        showToast('Chỉ có thể tạo phiên ghép sân trong vòng tối đa 7 ngày trước lịch chơi.', 'error');
        return;
      }

      currentSelectedSlots = slots;
      currentTotalCourtPrice = total;

      if (summaryCourtName) summaryCourtName.textContent = first.dataset.courtName || 'Sân thi đấu';
      if (summaryVenueName) summaryVenueName.textContent = currentVenue?.name ?? currentVenue?.TenCoSo ?? 'Cơ sở';
      if (summaryMatchDate) summaryMatchDate.textContent = dateInput.value;
      if (summaryMatchTime) summaryMatchTime.textContent = `${first.dataset.start} – ${last.dataset.end}`;
      if (summaryMatchDuration) {
        const mins = slots.length * 30;
        const h = Math.floor(mins / 60);
        const m = mins % 60;
        summaryMatchDuration.textContent = [h ? `${h} giờ` : '', m ? `${m} phút` : ''].filter(Boolean).join(' ');
      }
      if (matchModalTotalPrice) matchModalTotalPrice.textContent = formatCurrency(total);

      // Default: host (1) + 1 male + 2 female = 4 players
      if (inputMale) inputMale.value = 1;
      if (inputFemale) inputFemale.value = 2;
      updateMatchSlotsCalculation();

      const hostPhoneInput = document.getElementById('match-host-phone-dl');
      const hostPhoneHint = document.getElementById('match-host-phone-hint-dl');
      const user = getCurrentUser();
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

      openModal(modalMatchDetails);
      return;
    }

    // MODE 2: REGULAR COURT BOOKING (Direct checkout flow)
    const bookingStart = new Date(`${dateInput.value}T${first.dataset.start}:00`);
    if (Number.isNaN(bookingStart.getTime()) || bookingStart.getTime() < Date.now() + 30 * 60 * 1000) {
      showToast('Phải đặt lịch trước ít nhất 30 phút trước giờ bắt đầu thi đấu.', 'error');
      return;
    }
    sessionStorage.removeItem('badmi_pending_booking_idempotency');
    sessionStorage.setItem('badmi_pending_booking', JSON.stringify({
      courtId: Number(first.dataset.courtId),
      courtName: first.dataset.courtName,
      venueId,
      venueName: currentVenue?.name ?? currentVenue?.TenCoSo ?? '',
      venueAddress: currentVenue?.address ?? currentVenue?.DiaChiChiTiet ?? '',
      useDate: dateInput.value,
      startTime: `${first.dataset.start}:00`,
      endTime: `${last.dataset.end}:00`,
      durationMinutes: slots.length * 30,
      estimatedTotal: total,
      priceNote: 'Tổng tạm tính từ giá API; Backend sẽ tính và lưu giá chính thức khi giữ chỗ.'
    }));
    window.location.href = 'xac_nhan_thanh_toan.html';
  });

  await loadTimeline();
});
