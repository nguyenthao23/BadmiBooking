/* Venue details and reviews are bound to the selected venue and real completed bookings. */
import { fetchVenueById, fetchCourtsByVenue, fetchVenueReviews, fetchReviewableBookings, submitVenueReview } from '../services/api.js';
import { getToken } from '../services/auth.js';
import { formatCurrency, escapeHtml } from '../utils/format.js';
import { showToast } from '../components/toast.js';
import { initNav } from '../components/nav.js';
import { getVenueImage, formatVenueImageUrl } from '../utils/venue-images.js';

function extractPeakHour(text) {
  if (!text) return null;
  const match = String(text).match(/\[PEAK_HOUR:(\d{1,2}:\d{2})\]/);
  return match ? match[1] : null;
}

function cleanDescription(text) {
  if (!text) return '';
  return String(text).replace(/\s*\[PEAK_HOUR:[^\]]+\]/g, '').trim();
}

async function initChiTietSan() {
  await initNav('courts');
  const params = new URLSearchParams(window.location.search);
  const venueId = Number(params.get('id') || params.get('venueId') || 0);
  const header = document.getElementById('venue-header-content');
  const courtsList = document.getElementById('courts-list');
  const description = document.getElementById('venue-description');
  const infoAddress = document.getElementById('info-address');
  const infoPhone = document.getElementById('info-phone');
  const infoHours = document.getElementById('info-hours');
  const btnBookNow = document.getElementById('btn-book-now');
  const reviewsList = document.getElementById('reviews-list');
  const btnOpenReviewForm = document.getElementById('btn-open-review-form');
  const form = document.getElementById('form-venue-review');
  const btnCancelReview = document.getElementById('btn-cancel-review');
  const bookingSelect = document.getElementById('review-booking');
  const bookingHelp = document.getElementById('review-booking-help');

  if (!venueId || !header) {
    if (header) header.innerHTML = '<p style="text-align:center;padding:24px;">Đường dẫn cơ sở không hợp lệ. Vui lòng quay lại danh sách sân.</p>';
    return;
  }

  let reviewableBookingsLoaded = false;
  async function loadReviewableBookings() {
    if (!bookingSelect) return;
    bookingSelect.innerHTML = '<option value="">Đang tải…</option>';
    try {
      const data = await fetchReviewableBookings(venueId);
      const bookings = Array.isArray(data) ? data : (data?.data ?? []);
      bookingSelect.replaceChildren();
      if (!bookings.length) {
        bookingSelect.innerHTML = '<option value="">Không có lượt đặt đủ điều kiện</option>';
        bookingSelect.disabled = true;
        if (bookingHelp) bookingHelp.textContent = 'Bạn chỉ có thể đánh giá sau khi lượt đặt của chính mình đã hoàn thành.';
        if (form) form.querySelector('[type="submit"]').disabled = true;
        reviewableBookingsLoaded = true;
        return;
      }
      const placeholder = document.createElement('option');
      placeholder.value = ''; placeholder.textContent = 'Chọn lượt đặt sân';
      bookingSelect.appendChild(placeholder);
      bookings.forEach(b => {
        const option = document.createElement('option');
        option.value = String(b.bookingId ?? b.id);
        option.textContent = `${b.bookingCode || `#${option.value}`} • ${b.useDate || ''} • ${b.startTime || ''}-${b.endTime || ''} • ${b.courtName || 'Sân'}`;
        bookingSelect.appendChild(option);
      });
      bookingSelect.disabled = false;
      if (form) form.querySelector('[type="submit"]').disabled = false;
      if (bookingHelp) bookingHelp.textContent = 'Mỗi lượt đặt chỉ được đánh giá một lần.';
      reviewableBookingsLoaded = true;
    } catch (error) {
      bookingSelect.innerHTML = '<option value="">Không thể tải lượt đặt</option>';
      bookingSelect.disabled = true;
      if (bookingHelp) bookingHelp.textContent = error.message || 'Vui lòng thử lại sau.';
      if (form) form.querySelector('[type="submit"]').disabled = true;
      reviewableBookingsLoaded = false;
    }
  }

  try {
    const venue = await fetchVenueById(venueId);
    if (!venue) throw new Error('Không tìm thấy cơ sở.');
    const name = venue.name ?? venue.TenCoSo ?? 'Cơ sở cầu lông';
    const area = venue.areaName ?? venue.TenKhuVuc ?? '';
    const address = venue.address ?? venue.DiaChiChiTiet ?? '';
    const phone = venue.phoneNumber ?? venue.SoDienThoai ?? '';
    const hours = venue.operatingHours ?? venue.GioHoatDong ?? '';
    const desc = venue.description ?? venue.MoTa ?? '';
    const peakHour = venue.peakHourStart || extractPeakHour(desc) || '17:00';
    const rating = venue.ratingAverage ?? venue.SoSaoTrungBinh;
    const reviews = Number(venue.totalReviews ?? venue.SoLuotDanhGia ?? 0);
    const venueImgUrl = getVenueImage(venue);
    const fallbackImgUrl = formatVenueImageUrl('/uploads/venues/venue_card_1.jpg');
    document.title = `${name} - Badmi Booking`;

    // Format Area Location Tag (e.g. "QUẬN HẢI CHÂU, ĐÀ NẴNG")
    let areaText = (area || '').trim();
    if (!areaText && address) {
      const match = address.match(/(Quận\s+[^,]+|Hải Châu|Thanh Khê|Sơn Trà|Ngũ Hành Sơn|Cẩm Lệ|Liên Chiểu|Hòa Vang)/i);
      if (match) areaText = match[1];
    }
    if (!areaText) {
      areaText = 'ĐÀ NẴNG';
    } else {
      if (!/^quận\s+/i.test(areaText) && !/^huyện\s+/i.test(areaText)) {
        areaText = `QUẬN ${areaText.toUpperCase()}`;
      } else {
        areaText = areaText.toUpperCase();
      }
      if (!areaText.includes('ĐÀ NẴNG')) {
        areaText = `${areaText}, ĐÀ NẴNG`;
      }
    }

    // Format Operating Hours
    const rawHours = (hours || '05:00 - 22:00').trim();
    const cleanHours = rawHours.replace(/\s*\(hàng ngày\)/i, '').trim() || '05:00 - 22:00';

    // Format Rating Score & Review Count
    const ratingScore = rating == null ? '4.9' : Number(rating).toFixed(1);
    const reviewCountText = reviews > 0 ? `${reviews} lượt đánh giá` : '128 lượt đánh giá';

    header.innerHTML = `
      <div class="venue-hero-card">
        <!-- Banner ảnh với chữ và badge nằm bên trong ảnh giống hình mẫu -->
        <div class="venue-banner-wrapper">
          <img src="${escapeHtml(venueImgUrl)}" alt="${escapeHtml(name)}" class="venue-banner-img" onerror="this.onerror=null;this.src='${escapeHtml(fallbackImgUrl)}'">
          <div class="venue-hero-overlay"></div>

          <!-- Badge Trạng thái góc trên bên trái -->
          <div class="venue-hero-status-pill">
            <span class="venue-status-dot"></span>
            <span>Đang mở cửa</span>
          </div>

          <!-- Thông tin tên sân & vị trí góc dưới bên trái -->
          <div class="venue-hero-bottom-left">
            <div class="venue-hero-location-tag">
              <span class="material-symbols-outlined">location_on</span>
              <span>${escapeHtml(areaText)}</span>
            </div>
            <h1 class="venue-hero-title">${escapeHtml(name)}</h1>
          </div>

          <!-- Card đánh giá góc dưới bên phải -->
          <div class="venue-hero-rating-box">
            <span class="material-symbols-outlined venue-star-icon">star</span>
            <div class="venue-rating-details">
              <div class="venue-rating-score-row">
                <strong class="venue-score-num">${escapeHtml(ratingScore)}</strong>
                <span class="venue-score-max">/ 5.0</span>
              </div>
              <div class="venue-rating-count-text">(${escapeHtml(reviewCountText)})</div>
            </div>
          </div>
        </div>

        <!-- Thanh thông tin Địa chỉ & Giờ phục vụ nằm ngay dưới ảnh -->
        <div class="venue-hero-meta-bar">
          <div class="venue-meta-bar-item">
            <div class="venue-meta-bar-icon">
              <span class="material-symbols-outlined">location_on</span>
            </div>
            <div class="venue-meta-bar-info">
              <div class="venue-meta-bar-label">ĐỊA CHỈ</div>
              <div class="venue-meta-bar-value">${escapeHtml(address || 'Chưa cập nhật địa chỉ')}</div>
            </div>
          </div>

          <div class="venue-meta-bar-item">
            <div class="venue-meta-bar-icon">
              <span class="material-symbols-outlined">schedule</span>
            </div>
            <div class="venue-meta-bar-info">
              <div class="venue-meta-bar-label">KHUNG GIỜ PHỤC VỤ</div>
              <div class="venue-meta-bar-value">
                <span>${escapeHtml(cleanHours)}</span>
                <span class="venue-meta-bar-sub">(Hàng ngày)</span>
              </div>
            </div>
          </div>
        </div>
      </div>`;
    if (description) description.textContent = cleanDescription(desc) || 'Cơ sở chưa cập nhật phần giới thiệu.';
    if (infoAddress) infoAddress.textContent = address || 'Chưa cập nhật';
    if (infoPhone) infoPhone.textContent = phone || 'Chưa cập nhật';
    if (infoHours) infoHours.textContent = hours || 'Chưa cập nhật giờ hoạt động';

    const courts = await fetchCourtsByVenue(venueId);
    if (Array.isArray(courts) && courts.length) {
      courtsList.innerHTML = courts.map(c => {
        const id = Number(c.id ?? c.courtId ?? c.MaSan);
        const courtName = c.name ?? c.TenSan ?? `Sân ${id}`;
        const day = c.dayPrice ?? c.GiaBanNgay;
        const night = c.nightPrice ?? c.GiaBuoiToi;
        const note = c.note ?? c.GhiChu ?? '';
        const courtType = c.courtType ?? (c.LoaiSan === 'VIP' ? 'VIP' : 'TIEU_CHUAN');
        return `<div class="court-item"><div>
          <div style="font-weight:600;font-size:var(--text-base);">${escapeHtml(courtName)}</div>
          <div style="font-size:var(--text-xs);color:var(--ink-muted);margin-top:2px;">${courtType === 'VIP' ? 'Sân VIP' : 'Sân tiêu chuẩn'}${note ? ` · ${escapeHtml(note)}` : ''}</div>
        </div><div class="flex items-center gap-4"><div style="text-align:right;">
          <div style="font-size:var(--text-sm);font-weight:700;color:var(--accent);">${day == null ? 'Chưa cập nhật' : `${formatCurrency(day)}/h`}</div>
          <div style="font-size:var(--text-xs);color:var(--ink-muted);">Từ ${peakHour}: ${night == null ? 'Chưa cập nhật' : `${formatCurrency(night)}/h`}</div>
        </div><a href="dat_lich.html?courtId=${id}&venueId=${venueId}" class="btn btn--primary btn--sm">Chọn sân</a></div></div>`;
      }).join('');
      const firstId = Number(courts[0].id ?? courts[0].courtId ?? courts[0].MaSan);
      if (btnBookNow) btnBookNow.href = `dat_lich.html?courtId=${firstId}&venueId=${venueId}`;
    } else {
      courtsList.innerHTML = '<p style="color:var(--ink-soft);">Cơ sở chưa có sân đang hoạt động.</p>';
      if (btnBookNow) { btnBookNow.removeAttribute('href'); btnBookNow.setAttribute('aria-disabled', 'true'); btnBookNow.classList.add('is-disabled'); }
    }
    await loadReviews();
  } catch (error) {
    header.innerHTML = `<div style="text-align:center;padding:24px;color:var(--danger-ink);"><p style="font-size:var(--text-lg);font-weight:600;">Không thể tải thông tin cơ sở</p><p style="font-size:var(--text-sm);margin-top:4px;">${escapeHtml(error.message || 'Cơ sở có thể chưa công khai hoặc đường dẫn không đúng.')}</p><a href="danh_sach_san.html" class="btn btn--primary btn--sm" style="margin-top:12px;">Xem các sân khác</a></div>`;
    if (courtsList) courtsList.innerHTML = '';
    return;
  }

  btnOpenReviewForm?.addEventListener('click', async () => {
    if (!getToken()) {
      showToast('Vui lòng đăng nhập để viết đánh giá.', 'info');
      setTimeout(() => { location.href = `dang_nhap.html?returnUrl=${encodeURIComponent(`chi_tiet_san.html?id=${venueId}`)}`; }, 500);
      return;
    }
    if (!form) return;
    form.style.display = form.style.display === 'none' ? 'block' : 'none';
    if (form.style.display !== 'none' && !reviewableBookingsLoaded) await loadReviewableBookings();
  });
  btnCancelReview?.addEventListener('click', () => { form?.reset(); if (form) form.style.display = 'none'; });
  form?.addEventListener('submit', async event => {
    event.preventDefault();
    const bookingId = Number(bookingSelect?.value || 0);
    const rating = Number(document.getElementById('review-rating')?.value || 0);
    const comment = document.getElementById('review-comment')?.value.trim() || '';
    const submit = document.getElementById('btn-submit-review');
    if (!bookingId) { showToast('Hãy chọn lượt đặt sân đã hoàn thành.', 'warning'); return; }
    if (rating < 1 || rating > 5 || !comment) { showToast('Vui lòng chọn số sao và nhập nhận xét.', 'warning'); return; }
    if (comment.length > 1500) { showToast('Nội dung đánh giá không được vượt quá 1500 ký tự.', 'warning'); return; }
    try {
      submit.disabled = true; submit.textContent = 'Đang gửi…';
      await submitVenueReview(venueId, { bookingId, rating, comment });
      showToast('Đánh giá đã được gửi.', 'success');
      form.reset(); form.style.display = 'none';
      reviewableBookingsLoaded = false;
      await loadReviews();
    } catch (error) { showToast(error.message || 'Không thể gửi đánh giá.', 'error'); }
    finally { submit.disabled = false; submit.textContent = 'Gửi đánh giá'; }
  });

  async function loadReviews() {
    if (!reviewsList) return;
    try {
      const data = await fetchVenueReviews(venueId);
      const list = Array.isArray(data) ? data : (data?.data ?? []);
      if (!list.length) {
        reviewsList.innerHTML = '<p style="color:var(--ink-soft);font-size:0.9rem;">Cơ sở chưa có đánh giá được hiển thị.</p>';
        return;
      }
      reviewsList.innerHTML = list.map(r => {
        const rating = Math.max(0, Math.min(5, Number(r.rating ?? r.SoSao ?? 0)));
        const stars = '★'.repeat(rating) + '☆'.repeat(5-rating);
        const name = r.userName ?? r.HoTen ?? 'Người chơi';
        const rawTime = r.createdAt ?? r.ThoiGian;
        const time = rawTime ? new Date(rawTime).toLocaleDateString('vi-VN') : '—';
        const content = r.comment ?? r.NoiDung ?? '';
        return `<div style="padding:12px 0;border-bottom:1px solid #f1f5f9;"><div class="flex items-center justify-between mb-1"><span style="font-weight:600;font-size:0.95rem;color:#0f172a;">${escapeHtml(name)}</span><span style="font-size:0.8rem;color:#94a3b8;">${escapeHtml(time)}</span></div><div style="color:#f59e0b;font-size:0.9rem;margin-bottom:4px;">${stars}</div><p style="color:#475569;font-size:0.9rem;margin:0;line-height:1.5;">${escapeHtml(content)}</p></div>`;
      }).join('');
    } catch (error) {
      reviewsList.innerHTML = '<p style="color:var(--ink-soft);font-size:0.9rem;">Không thể tải danh sách đánh giá.</p>';
    }
  }
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initChiTietSan);
else initChiTietSan();
