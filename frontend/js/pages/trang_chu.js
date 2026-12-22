/* Customer home: show only values supplied by the public API. */
import { fetchAreas, fetchVenues } from '../services/api.js';
import { getVenueImage, formatVenueImageUrl } from '../utils/venue-images.js';
import { formatCurrency, escapeHtml } from '../utils/format.js';
import { initNav } from '../components/nav.js';
import { isFavorite, initFavoriteButtons } from '../utils/favorites.js';
import { getCurrentUser } from '../services/auth.js';

document.addEventListener('DOMContentLoaded', async () => {
  await initNav('home');
  const areaFiltersContainer = document.getElementById('area-filters');
  const courtGrid = document.getElementById('courtGrid');
  const formSearch = document.getElementById('form-search');
  const searchKeywordInput = document.getElementById('search-keyword');
  const filterToggle = document.getElementById('area-filter-toggle');
  const filterPanel = document.getElementById('area-filter-panel');
  if (!courtGrid) return;
  let currentAreaId = '';
  let currentKeyword = '';

  try {
    const areas = await fetchAreas();
    if (Array.isArray(areas) && areaFiltersContainer) {
      areas.forEach(area => {
        const id = area.id ?? area.MaKhuVuc;
        const name = area.name ?? area.TenKhuVuc;
        if (!id || !name) return;
        const btn = document.createElement('button');
        btn.type = 'button'; btn.className = 'filter-pill'; btn.dataset.areaId = id;
        btn.innerHTML = `<span class="material-symbols-outlined" style="font-size:15px;">location_on</span><span>${escapeHtml(name)}</span>`;
        areaFiltersContainer.appendChild(btn);
      });
    }
  } catch (error) { console.warn('Không tải được khu vực:', error); }

  async function loadVenues() {
    courtGrid.innerHTML = '<div style="grid-column:1/-1;text-align:center;padding:48px;">Đang tải dữ liệu cơ sở…</div>';
    const currentUser = getCurrentUser();
    const isOwner = currentUser?.role === 'CHU_SAN';

    try {
      const response = await fetchVenues({ areaId: currentAreaId ? Number(currentAreaId) : undefined, keyword: currentKeyword || undefined, page: 1, pageSize: 12 });
      const items = response?.items ?? response?.Items ?? [];
      if (!items.length) {
        courtGrid.innerHTML = '<div style="grid-column:1/-1;text-align:center;padding:48px;">Không tìm thấy cơ sở phù hợp.</div>';
        return;
      }
      courtGrid.innerHTML = items.map(v => {
        const id = Number(v.id ?? v.MaCoSo);
        const name = v.name ?? v.TenCoSo ?? 'Cơ sở cầu lông';
        const price = v.priceMin ?? v.GiaThapNhat;
        const rating = v.ratingAverage ?? v.SoSaoTrungBinh;
        const reviewCount = Number(v.totalReviews ?? v.SoLuotDanhGia ?? 0);
        const courtCount = Number(v.courtsCount ?? v.SoSan ?? 0);
        const area = v.areaName ?? v.TenKhuVuc ?? '';
        const address = v.address ?? v.DiaChiChiTiet ?? '';
        const favorite = isFavorite(id);
        const fallbackImg = formatVenueImageUrl('/uploads/venues/venue_card_1.jpg');
        const media = `<img src="${getVenueImage(v)}" alt="${escapeHtml(name)}" loading="lazy" onerror="this.onerror=null;this.src='${escapeHtml(fallbackImg)}'">`;
        const priceMarkup = price == null ? 'Chưa cập nhật giá' : `${formatCurrency(price)}/giờ`;
        const ratingMarkup = rating == null ? `Chưa có đánh giá (${reviewCount})` : `${Number(rating).toFixed(1)} ★ (${reviewCount})`;
        const favBtnMarkup = isOwner ? '' : `
          <button type="button" class="card__fav-btn ${favorite ? 'is-active' : ''}" data-venue-id="${id}" title="Yêu thích" aria-label="Yêu thích"><span class="material-symbols-outlined">${favorite ? 'favorite' : 'favorite_border'}</span></button>
        `;
        return `<article class="card"><div class="card__media"><a href="chi_tiet_san.html?id=${id}">${media}</a>
          ${favBtnMarkup}
        </div><div class="card__body">${area ? `<span class="card__tag">${escapeHtml(area)}</span>` : ''}
          <h3 class="card__title"><a href="chi_tiet_san.html?id=${id}">${escapeHtml(name)}</a></h3>
          <p class="card__desc">${escapeHtml(address || 'Chưa cập nhật địa chỉ')}</p>
          <div class="card__footer"><div class="card__price-block"><div class="card__price"><strong class="card__price-value">${escapeHtml(priceMarkup)}</strong></div><div class="card__meta-sub">${courtCount} sân • ${escapeHtml(ratingMarkup)}</div></div><a href="dat_lich.html?venueId=${id}" class="btn-card-book">Đặt sân</a></div>
        </div></article>`;
      }).join('');
      initFavoriteButtons(courtGrid);
    } catch (error) {
      courtGrid.innerHTML = `<div style="grid-column:1/-1;text-align:center;padding:48px;color:var(--danger-ink);">Không thể tải dữ liệu cơ sở. ${escapeHtml(error.message || '')}</div>`;
    }
  }

  filterToggle?.addEventListener('click', () => {
    const expanded = filterToggle.getAttribute('aria-expanded') === 'true';
    filterToggle.setAttribute('aria-expanded', String(!expanded));
    if (filterPanel) filterPanel.hidden = expanded;
  });
  document.addEventListener('click', event => {
    if (!filterPanel || filterPanel.hidden) return;
    if (!event.target.closest('.area-filter-control')) {
      filterPanel.hidden = true;
      filterToggle?.setAttribute('aria-expanded', 'false');
    }
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && filterPanel && !filterPanel.hidden) {
      filterPanel.hidden = true;
      filterToggle?.setAttribute('aria-expanded', 'false');
      filterToggle?.focus();
    }
  });
  areaFiltersContainer?.addEventListener('click', e => {
    const pill = e.target.closest('.filter-pill');
    if (!pill) return;
    areaFiltersContainer.querySelectorAll('.filter-pill').forEach(p => p.classList.toggle('active', p === pill));
    currentAreaId = pill.dataset.areaId || '';
    filterPanel.hidden = true;
    filterToggle?.setAttribute('aria-expanded', 'false');
    loadVenues();
  });
  formSearch?.addEventListener('submit', e => { e.preventDefault(); currentKeyword = searchKeywordInput?.value.trim() || ''; loadVenues(); });
  await loadVenues();
});
