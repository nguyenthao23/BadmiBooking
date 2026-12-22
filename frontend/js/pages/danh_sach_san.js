/* Customer venue directory: all displayed values come from the API. */
import { fetchAreas, fetchVenues, fetchCourtsByVenue, fetchCourtAvailability } from '../services/api.js';
import { getVenueImage, formatVenueImageUrl } from '../utils/venue-images.js';
import { formatCurrency, escapeHtml } from '../utils/format.js';
import { initNav } from '../components/nav.js';
import { showToast } from '../components/toast.js';
import { renderPagination } from '../components/pagination.js';
import { isFavorite, initFavoriteButtons, syncFavoritesWithBackend, getFavorites } from '../utils/favorites.js';
import { getCurrentUser } from '../services/auth.js';

const venueId = (v) => Number(v?.id ?? v?.MaCoSo ?? 0);
const venueName = (v) => v?.name ?? v?.TenCoSo ?? 'Cơ sở cầu lông';
const priceOf = (v) => {
  const value = v?.priceMin ?? v?.GiaThapNhat;
  return value == null || value === '' ? null : Number(value);
};
const ratingOf = (v) => {
  const value = v?.ratingAverage ?? v?.SoSaoTrungBinh;
  return value == null ? null : Number(value);
};
const localDate = (d = new Date()) => {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

async function hasAvailabilityOnDate(venue, date, timePeriod = '') {
  const id = venueId(venue);
  if (!id || !date) return false;
  const courts = await fetchCourtsByVenue(id);
  if (!courts || courts.length === 0) return false;

  const bounds = timePeriod === 'morning' ? [5 * 60, 12 * 60]
    : timePeriod === 'afternoon' ? [12 * 60, 19 * 60]
    : timePeriod === 'evening' ? [19 * 60, 22 * 60 + 30] : null;

  // Early-exit as soon as one court is available, avoiding unnecessary calls for other courts
  for (const court of courts) {
    const idCourt = Number(court?.id ?? court?.courtId ?? court?.MaSan ?? 0);
    if (!idCourt) continue;
    try {
      const response = await fetchCourtAvailability(idCourt, date);
      const slots = response?.slots ?? response?.Slots ?? response?.data?.slots ?? [];
      if (!Array.isArray(slots)) continue;
      const hasSlot = slots.some(slot => {
        const start = String(slot.startTime ?? slot.time ?? '').slice(0, 5);
        const [hour, minute] = start.split(':').map(Number);
        const minutes = hour * 60 + minute;
        const available = slot.isAvailable === true || slot.ConTrong === true || slot.status === 'AVAILABLE';
        return available && (!bounds || (minutes >= bounds[0] && minutes < bounds[1]));
      });
      if (hasSlot) return true;
    } catch { /* ignore */ }
  }
  return false;
}

document.addEventListener('DOMContentLoaded', async () => {
  await initNav('courts');
  const filterAreaSelect = document.getElementById('filter-area');
  const filterKeywordInput = document.getElementById('filter-keyword');
  const filterDateInput = document.getElementById('filter-date');
  const filterPriceSelect = document.getElementById('filter-price');
  const sortSelect = document.getElementById('sort-select');
  const formFilters = document.getElementById('form-filters');
  const venueList = document.getElementById('venue-list');
  const venueCountLabel = document.getElementById('venue-count-label');
  if (!venueList || !venueCountLabel) return;

  const PAGE_SIZE = 8;
  let currentPage = 1;
  let allLoadedVenues = [];
  const favoritesOnly = new URLSearchParams(location.search).get('favorites') === '1';
  const filterTimeSelect = document.getElementById('filter-time');
  const today = localDate();
  if (filterDateInput) { filterDateInput.min = today; }

  try {
    const areas = await fetchAreas();
    if (Array.isArray(areas) && filterAreaSelect) {
      areas.forEach(a => {
        const id = a.id ?? a.MaKhuVuc;
        const name = a.name ?? a.TenKhuVuc;
        if (!id || !name) return;
        const option = document.createElement('option');
        option.value = id;
        option.textContent = name;
        filterAreaSelect.appendChild(option);
      });
    }
  } catch (error) {
    console.error('Không tải được danh sách khu vực:', error);
    showToast('Không tải được danh sách khu vực. Bạn vẫn có thể tìm theo tên cơ sở.', 'warning');
  }

  function renderVenues(items) {
    venueCountLabel.textContent = `Hiển thị ${allLoadedVenues.length} cơ sở`;
    if (!items.length) {
      const message = favoritesOnly
        ? 'Bạn chưa lưu cơ sở nào vào danh sách yêu thích.'
        : 'Không tìm thấy cơ sở phù hợp với điều kiện tìm kiếm.';
      venueList.innerHTML = `<div style="grid-column:1/-1;text-align:center;padding:48px 16px;color:var(--ink-soft);">
        <p style="font-size:var(--text-lg);font-weight:700;margin-bottom:8px;color:var(--ink);">${message}</p>
        <p style="font-size:var(--text-sm);">Thử thay đổi bộ lọc hoặc xem tất cả cơ sở đang hoạt động.</p>
        ${favoritesOnly ? '<a href="danh_sach_san.html" class="btn btn--primary btn--sm" style="margin-top:12px;">Khám phá sân</a>' : ''}
      </div>`;
      return;
    }

    const currentUser = getCurrentUser();
    const isOwner = currentUser?.role === 'CHU_SAN';

    venueList.innerHTML = items.map(v => {
      const id = venueId(v);
      const name = venueName(v);
      const rating = ratingOf(v);
      const reviewCount = Number(v.totalReviews ?? v.SoLuotDanhGia ?? 0);
      const courtsCount = Number(v.courtsCount ?? v.SoSan ?? 0);
      const price = priceOf(v);
      const area = v.areaName ?? v.TenKhuVuc ?? '';
      const address = v.address ?? v.DiaChiChiTiet ?? '';
      const favorite = isFavorite(id);
      const fallbackImg = formatVenueImageUrl('/uploads/venues/venue_card_1.jpg');
      const media = `<img src="${getVenueImage(v)}" alt="${escapeHtml(name)}" loading="lazy" onerror="this.onerror=null;this.src='${escapeHtml(fallbackImg)}'">`;
      const priceMarkup = price != null && Number.isFinite(price)
        ? `Từ <strong class="card__price-value">${formatCurrency(price)}</strong>/giờ`
        : '<strong class="card__price-value">Chưa cập nhật giá</strong>';
      const ratingMarkup = rating != null && Number.isFinite(rating)
        ? `${rating.toFixed(1)} ★ (${reviewCount})`
        : `Chưa có đánh giá (${reviewCount})`;
      const favBtnMarkup = isOwner ? '' : `
          <button type="button" class="card__fav-btn ${favorite ? 'is-active' : ''}" data-venue-id="${id}" title="${favorite ? 'Bỏ khỏi yêu thích' : 'Thêm vào yêu thích'}" aria-label="Yêu thích">
            <span class="material-symbols-outlined">${favorite ? 'favorite' : 'favorite_border'}</span>
          </button>
      `;
      return `<article class="card">
        <div class="card__media"><a href="chi_tiet_san.html?id=${id}">${media}</a>
          ${favBtnMarkup}
        </div>
        <div class="card__body">
          ${area ? `<span class="card__tag">${escapeHtml(area)}</span>` : ''}
          <h3 class="card__title"><a href="chi_tiet_san.html?id=${id}">${escapeHtml(name)}</a></h3>
          <p class="card__desc" title="${escapeHtml(address)}">${escapeHtml(address || 'Chưa cập nhật địa chỉ')}</p>
          <div class="card__footer">
            <div class="card__price-block">
              <div class="card__price">${priceMarkup}</div>
              <div class="card__meta-sub">${courtsCount} sân • ${escapeHtml(ratingMarkup)}</div>
            </div>
            <a href="dat_lich.html?venueId=${id}" class="btn-card-book">Đặt sân</a>
          </div>
        </div>
      </article>`;
    }).join('');
    initFavoriteButtons(venueList);
  }

  function displayPage(page) {
    currentPage = page;
    const start = (page - 1) * PAGE_SIZE;
    renderVenues(allLoadedVenues.slice(start, start + PAGE_SIZE));
    renderPagination({
      container: '#venue-pagination', currentPage: page, totalItems: allLoadedVenues.length,
      pageSize: PAGE_SIZE, showSummary: true, hideIfSinglePage: false,
      onPageChange: next => { displayPage(next); window.scrollTo({ top: 320, behavior: 'smooth' }); }
    });
  }

  async function loadVenues() {
    venueList.innerHTML = '<div style="grid-column:1/-1;text-align:center;padding:48px;">Đang tải dữ liệu cơ sở…</div>';
    venueCountLabel.textContent = 'Đang tải…';
    try {
      // The backend is the source of truth; do not reuse another account's local favorite cache.
      try { await syncFavoritesWithBackend(); }
      catch (favoriteError) { console.warn('Không đồng bộ được yêu thích:', favoriteError); }
      let response = await fetchVenues({
        areaId: filterAreaSelect?.value ? Number(filterAreaSelect.value) : undefined,
        keyword: filterKeywordInput?.value.trim() || undefined,
        page: 1, pageSize: 100
      });
      let items = response?.items ?? response?.Items ?? [];
      if (favoritesOnly) {
        const ids = new Set(getFavorites());
        items = items.filter(v => ids.has(venueId(v)));
      }
      const priceMode = filterPriceSelect?.value || '';
      if (priceMode) {
        items = items.filter(v => {
          const price = priceOf(v);
          if (price == null || !Number.isFinite(price)) return false;
          if (priceMode === 'low') return price < 80000;
          if (priceMode === 'mid') return price >= 80000 && price <= 120000;
          if (priceMode === 'high') return price > 120000;
          return true;
        });
      }
      if (filterDateInput?.value || filterTimeSelect?.value) {
        const date = filterDateInput?.value || localDate();
        const timePeriod = filterTimeSelect?.value || '';
        const checks = await Promise.all(items.map(async v => ({ v, available: await hasAvailabilityOnDate(v, date, timePeriod) })));
        items = checks.filter(x => x.available).map(x => x.v);
      }
      const sortMode = sortSelect?.value || 'relevant';
      if (sortMode === 'price-asc') items.sort((a,b) => (priceOf(a) ?? Number.MAX_SAFE_INTEGER) - (priceOf(b) ?? Number.MAX_SAFE_INTEGER));
      else if (sortMode === 'price-desc') items.sort((a,b) => (priceOf(b) ?? -1) - (priceOf(a) ?? -1));
      else if (sortMode === 'rating') items.sort((a,b) => (ratingOf(b) ?? -1) - (ratingOf(a) ?? -1));
      allLoadedVenues = items;
      displayPage(1);
    } catch (error) {
      venueCountLabel.textContent = 'Lỗi kết nối';
      venueList.innerHTML = `<div style="grid-column:1/-1;text-align:center;padding:48px;color:var(--danger-ink);"><p>Không thể tải dữ liệu cơ sở.</p><p style="font-size:var(--text-sm);">${escapeHtml(error.message || 'Vui lòng thử lại.')}</p><button type="button" id="btn-retry-venues" class="btn btn--outline btn--sm">Thử lại</button></div>`;
      document.getElementById('venue-pagination')?.replaceChildren();
      document.getElementById('btn-retry-venues')?.addEventListener('click', loadVenues);
    }
  }

  formFilters?.addEventListener('submit', e => { e.preventDefault(); loadVenues(); });
  let searchTimer = null;
  filterKeywordInput?.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(loadVenues, 350);
  });
  filterAreaSelect?.addEventListener('change', loadVenues);
  filterPriceSelect?.addEventListener('change', loadVenues);
  filterDateInput?.addEventListener('change', loadVenues);
  filterTimeSelect?.addEventListener('change', loadVenues);
  sortSelect?.addEventListener('change', loadVenues);
  window.addEventListener('badmi_favorites_changed', () => { if (favoritesOnly) loadVenues(); });
  await loadVenues();
});
