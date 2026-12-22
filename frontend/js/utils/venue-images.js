/**
 * Backend static files venue artwork & image utility.
 * Venue sample artwork and uploaded photos are served by the backend at:
 * /uploads/venues/... (backend/wwwroot/uploads/venues/)
 */

export const PRESET_VENUE_IMAGES = [
  '/uploads/venues/venue_card_1.jpg',
  '/uploads/venues/venue_card_2.jpg',
  '/uploads/venues/venue_card_3.jpg',
  '/uploads/venues/venue_card_4.jpg',
  '/uploads/venues/venue_card_5.jpg',
  '/uploads/venues/venue_card_6.jpg',
  '/uploads/venues/venue_card_7.jpg',
  '/uploads/venues/anh_san_cau9.jpg',
  '/uploads/venues/anh_san_cau10.jpg',
  '/uploads/venues/anh_san_cau11.jpg',
  '/uploads/venues/anh_san_cau12.jpg',
  '/uploads/venues/anh_san_cau13.jpg',
  '/uploads/venues/anh_san_cau14.jpg'
];

export function getApiBaseUrl() {
  return String(
    window.BADMI_API_BASE ||
    localStorage.getItem('badmi_api_base') ||
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1' ? 'http://localhost:5000' : '')
  ).replace(/\/$/, '');
}

export function formatVenueImageUrl(rawPath, fallback = '') {
  if (!rawPath) return fallback;
  const str = String(rawPath).trim();
  if (!str) return fallback;

  // Full URL or data URI
  if (/^(?:https?:|\/\/|data:)/i.test(str)) {
    return str;
  }

  const apiBase = getApiBaseUrl();

  // Backend static files: /uploads/...
  if (str.startsWith('/uploads/') || str.startsWith('uploads/')) {
    const cleanPath = str.startsWith('/') ? str : `/${str}`;
    return `${apiBase}${cleanPath}`;
  }

  // Legacy local assets format (../assets/images/filename.jpg) -> map to /uploads/venues/filename.jpg
  if (str.includes('assets/images/')) {
    const filename = str.split('/').pop();
    return `${apiBase}/uploads/venues/${filename}`;
  }

  // Bare filename like "anh_san_cau9.jpg" or "venue_card_1.jpg"
  if (/^[\w\-.]+\.(?:jpe?g|png|webp|gif|svg)$/i.test(str)) {
    return `${apiBase}/uploads/venues/${str}`;
  }

  if (str.startsWith('/')) {
    return `${apiBase}${str}`;
  }

  return `${apiBase}/${str}`;
}

export function getAllPresetImages() {
  return PRESET_VENUE_IMAGES.map((path, idx) => {
    const filename = path.split('/').pop() || `court_${idx + 1}.jpg`;
    return {
      path,
      filename,
      resolvedUrl: formatVenueImageUrl(path),
      title: `Ảnh mẫu sân ${idx + 1}`
    };
  });
}

export function getVenueImage(venueOrIdOrUrl, fallbackIndex = 0) {
  if (venueOrIdOrUrl == null) {
    const idx = Math.abs(Number(fallbackIndex) || 0) % PRESET_VENUE_IMAGES.length;
    return formatVenueImageUrl(PRESET_VENUE_IMAGES[idx]);
  }

  // If a venue object was passed
  if (typeof venueOrIdOrUrl === 'object') {
    const customImg = venueOrIdOrUrl.imageUrl ?? venueOrIdOrUrl.ImageUrl ?? venueOrIdOrUrl.HinhAnh ?? venueOrIdOrUrl.hinhAnh ?? venueOrIdOrUrl.image;
    if (customImg && typeof customImg === 'string' && customImg.trim()) {
      return formatVenueImageUrl(customImg.trim());
    }
    const id = venueOrIdOrUrl.id ?? venueOrIdOrUrl.venueId ?? venueOrIdOrUrl.MaCoSo ?? fallbackIndex;
    return getVenueImage(id, fallbackIndex);
  }

  // If a string was passed
  if (typeof venueOrIdOrUrl === 'string') {
    const trimmed = venueOrIdOrUrl.trim();
    if (!trimmed) {
      return formatVenueImageUrl(PRESET_VENUE_IMAGES[0]);
    }
    // If it's pure numbers, treat as ID
    if (/^\d+$/.test(trimmed)) {
      venueOrIdOrUrl = Number(trimmed);
    } else {
      return formatVenueImageUrl(trimmed);
    }
  }

  // It's a numeric ID
  const parsedId = Number(venueOrIdOrUrl);
  const count = PRESET_VENUE_IMAGES.length;
  const index = Number.isFinite(parsedId) && parsedId > 0
    ? (parsedId - 1) % count
    : Math.abs(Number(fallbackIndex) || 0) % count;

  return formatVenueImageUrl(PRESET_VENUE_IMAGES[index]);
}
