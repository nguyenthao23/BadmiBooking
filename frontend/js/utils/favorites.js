/* Favorites are persisted by the authenticated API; local storage is only a read cache. */
import { showToast } from '../components/toast.js';
import { getToken } from '../services/auth.js';
import { fetchFavorites, toggleFavoriteVenue } from '../services/api.js';

const STORAGE_KEY = 'badmi_favorites';
function readCache() {
  try { const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]'); return Array.isArray(parsed) ? parsed.map(Number) : []; }
  catch { return []; }
}
function writeCache(ids) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(ids)); } catch (_) { /* Cache is optional. */ }
}
export function getFavorites() { return readCache(); }
export function isFavorite(id) { return readCache().includes(Number(id)); }

export async function syncFavoritesWithBackend() {
  if (!getToken()) { writeCache([]); return []; }
  const response = await fetchFavorites();
  const ids = (response?.data || response?.favorites || []).map(Number);
  writeCache(ids);
  return ids;
}

export async function toggleFavorite(venueId) {
  if (!getToken()) throw new Error('Vui lòng đăng nhập để lưu sân yêu thích.');
  const result = await toggleFavoriteVenue(Number(venueId));
  if (typeof result?.isFavorite !== 'boolean') throw new Error('Máy chủ không trả về trạng thái yêu thích.');
  const ids = readCache().filter((id) => id !== Number(venueId));
  if (result.isFavorite) ids.push(Number(venueId));
  writeCache(ids);
  window.dispatchEvent(new CustomEvent('badmi_favorites_changed', { detail: { venueId: Number(venueId), isFavorite: result.isFavorite } }));
  return result.isFavorite;
}

export function initFavoriteButtons(container = document) {
  const favs = new Set(readCache());
  container.querySelectorAll('.card__fav-btn').forEach((button) => {
    const id = Number(button.dataset.venueId);
    const active = favs.has(id);
    button.classList.toggle('is-active', active);
    button.querySelector('.material-symbols-outlined')?.replaceChildren(document.createTextNode(active ? 'favorite' : 'favorite_border'));
    button.title = active ? 'Bỏ khỏi yêu thích' : 'Thêm vào yêu thích';
    if (button._favBound) return;
    button._favBound = true;
    button.addEventListener('click', async (event) => {
      event.preventDefault(); event.stopPropagation();
      button.disabled = true;
      try {
        const isNowFavorite = await toggleFavorite(id);
        document.querySelectorAll(`.card__fav-btn[data-venue-id="${id}"]`).forEach((other) => {
          other.classList.toggle('is-active', isNowFavorite);
          const icon = other.querySelector('.material-symbols-outlined');
          if (icon) icon.textContent = isNowFavorite ? 'favorite' : 'favorite_border';
          other.title = isNowFavorite ? 'Bỏ khỏi yêu thích' : 'Thêm vào yêu thích';
        });
        showToast(isNowFavorite ? 'Đã thêm vào danh sách yêu thích.' : 'Đã bỏ khỏi danh sách yêu thích.', 'success');
      } catch (error) {
        showToast(error.message || 'Không thể cập nhật danh sách yêu thích.', 'error');
      } finally { button.disabled = false; }
    });
  });
}
