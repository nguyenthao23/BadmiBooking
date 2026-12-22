/* Public & Booking Data Service (No DOM manipulation) */

import { request, getToken } from './auth.js';

let cachedAreasPromise = null;
export async function fetchAreas() {
  if (!cachedAreasPromise) {
    cachedAreasPromise = request('/api/areas', { skipAuth: true }).catch(err => {
      cachedAreasPromise = null;
      throw err;
    });
  }
  return await cachedAreasPromise;
}

export async function fetchVenues(params = {}) {
  const query = new URLSearchParams();
  if (params.areaId) query.set('areaId', params.areaId);
  if (params.keyword) query.set('keyword', params.keyword);
  if (params.page) query.set('page', params.page);
  if (params.pageSize) query.set('pageSize', params.pageSize);

  const qs = query.toString();
  return await request(`/api/venues${qs ? `?${qs}` : ''}`, { skipAuth: true });
}

export async function fetchVenueById(id) {
  return await request(`/api/venues/${encodeURIComponent(id)}`, { skipAuth: true });
}

const courtsCache = new Map();
export async function fetchCourtsByVenue(venueId) {
  if (courtsCache.has(venueId)) {
    return courtsCache.get(venueId);
  }
  try {
    const res = await request(`/api/venues/${encodeURIComponent(venueId)}/courts`, { skipAuth: true });
    courtsCache.set(venueId, res);
    return res;
  } catch (err) {
    const res = await request(`/api/courts?venueId=${encodeURIComponent(venueId)}`, { skipAuth: true });
    courtsCache.set(venueId, res);
    return res;
  }
}

export async function fetchAllCourts() {
  return await request('/api/courts', { skipAuth: true });
}

const availabilityCache = new Map();
export async function fetchCourtAvailability(courtId, dateStr) {
  const cacheKey = `${courtId}_${dateStr}`;
  if (availabilityCache.has(cacheKey)) {
    return availabilityCache.get(cacheKey);
  }
  const res = await request(`/api/courts/${encodeURIComponent(courtId)}/availability?date=${encodeURIComponent(dateStr)}`, { skipAuth: true });
  availabilityCache.set(cacheKey, res);
  setTimeout(() => availabilityCache.delete(cacheKey), 30000); // 30s TTL
  return res;
}

export async function fetchMyBookings() {
  return await request('/api/bookings/mine');
}

export async function fetchBookingById(id) {
  return await request(`/api/bookings/${encodeURIComponent(id)}`);
}

export async function cancelBooking(id, reason = '') {
  return await request(`/api/bookings/${encodeURIComponent(id)}/cancel`, {
    method: 'POST',
    body: JSON.stringify({ reason })
  });
}

export async function createBooking({ courtId, useDate, startTime, endTime, idempotencyKey }) {
  return await request('/api/bookings', {
    method: 'POST',
    body: JSON.stringify({ courtId, useDate, startTime, endTime, idempotencyKey })
  });
}

export async function fetchFavorites() {
  return await request('/api/favorites');
}

export async function toggleFavoriteVenue(venueId) {
  return await request(`/api/venues/${encodeURIComponent(venueId)}/favorite`, {
    method: 'POST'
  });
}

export async function fetchVenueReviews(venueId) {
  return await request(`/api/venues/${encodeURIComponent(venueId)}/reviews`, { skipAuth: true });
}

export async function fetchReviewableBookings(venueId) {
  return await request(`/api/venues/${encodeURIComponent(venueId)}/reviewable-bookings`);
}

export async function submitVenueReview(venueId, { rating, comment, bookingId }) {
  return await request(`/api/venues/${encodeURIComponent(venueId)}/reviews`, {
    method: 'POST',
    body: JSON.stringify({ rating, comment, bookingId })
  });
}

/* Matchmaking APIs */
export async function fetchMatches(params = {}) {
  const query = new URLSearchParams();
  if (params.areaId) query.set('areaId', params.areaId);
  if (params.skillLevel) query.set('skillLevel', params.skillLevel);
  if (params.date) query.set('date', params.date);

  const qs = query.toString();
  return await request(`/api/matches${qs ? `?${qs}` : ''}`, { skipAuth: !getToken() });
}

export async function fetchMatchById(id) {
  return await request(`/api/matches/${encodeURIComponent(id)}`, { skipAuth: !getToken() });
}

export async function createMatch(data) {
  return await request('/api/matches', {
    method: 'POST',
    body: JSON.stringify(data)
  });
}

export async function applyMatch(id, data) {
  return await request(`/api/matches/${encodeURIComponent(id)}/apply`, {
    method: 'POST',
    body: JSON.stringify(data)
  });
}

export async function cancelMatchApply(id) {
  return await request(`/api/matches/${encodeURIComponent(id)}/apply`, {
    method: 'DELETE'
  });
}

export async function fetchMatchRequests(id) {
  return await request(`/api/matches/${encodeURIComponent(id)}/requests`);
}

export async function approveMatchRequest(id, reqId) {
  return await request(`/api/matches/${encodeURIComponent(id)}/requests/${encodeURIComponent(reqId)}/approve`, {
    method: 'POST'
  });
}

export async function rejectMatchRequest(id, reqId) {
  return await request(`/api/matches/${encodeURIComponent(id)}/requests/${encodeURIComponent(reqId)}/reject`, {
    method: 'POST'
  });
}

export async function removeMatchMember(id, memberUserId) {
  return await request(`/api/matches/${encodeURIComponent(id)}/members/${encodeURIComponent(memberUserId)}`, {
    method: 'DELETE'
  });
}

export async function deleteMatch(id) {
  return await request(`/api/matches/${encodeURIComponent(id)}`, {
    method: 'DELETE'
  });
}

export async function closeMatchSession(id) {
  return await request(`/api/matches/${encodeURIComponent(id)}/close`, { method: 'POST' });
}

export async function lockMatchSession(id) {
  return await request(`/api/matches/${encodeURIComponent(id)}/lock`, { method: 'POST' });
}

export async function payRemainingMatchSession(id, data = {}) {
  return await request(`/api/matches/${encodeURIComponent(id)}/pay-remaining`, {
    method: 'POST',
    body: JSON.stringify(data)
  });
}

export async function fetchMatchSessionPayments(id) {
  return await request(`/api/matches/${encodeURIComponent(id)}/payments`);
}

/* User Profile APIs */
export async function fetchUserProfile() {
  return await request('/api/users/me');
}

export async function updateUserProfile(data) {
  return await request('/api/users/me', {
    method: 'PUT',
    body: JSON.stringify(data)
  });
}

export async function updateUserAvatar(formData) {
  return await request('/api/users/me/avatar', {
    method: 'POST',
    body: formData
  });
}

/* Payments APIs */
export async function initializePayment(data) {
  let frontendReturnUrl = data?.frontendReturnUrl;
  if (!frontendReturnUrl && typeof window !== 'undefined' && window.location?.href) {
    try {
      frontendReturnUrl = new URL('vnpay_return.html', window.location.href).href;
    } catch (_) {}
  }
  return await request('/api/payments/initialize', {
    method: 'POST',
    body: JSON.stringify({ ...data, frontendReturnUrl })
  });
}

export async function fetchPaymentStatus(paymentId) {
  return await request(`/api/payments/${encodeURIComponent(paymentId)}/status`);
}

export async function fetchPaymentStatusByReference(reference) {
  return await request(`/api/payments/reference/${encodeURIComponent(reference)}/status`);
}

/* Owner Dashboard APIs */
export async function fetchOwnerVenue() {
  return await request('/api/owner/venues/my-venue' + (new URLSearchParams(window.location.search).get('venueId') ? '?venueId=' + encodeURIComponent(new URLSearchParams(window.location.search).get('venueId')) : ''));
}

export async function updateOwnerVenueStatus(venueId, data) {
  return await request(`/api/owner/venues/${encodeURIComponent(venueId)}/status`, {
    method: 'PATCH',
    body: JSON.stringify(data)
  });
}

export async function fetchOwnerCourts(venueId) {
  return await request(`/api/owner/venues/${encodeURIComponent(venueId)}/courts`);
}

export async function createOwnerCourt(venueId, data) {
  return await request(`/api/owner/venues/${encodeURIComponent(venueId)}/courts`, {
    method: 'POST',
    body: JSON.stringify(data)
  });
}

export async function updateOwnerCourt(courtId, data) {
  return await request(`/api/owner/courts/${encodeURIComponent(courtId)}`, {
    method: 'PUT',
    body: JSON.stringify(data)
  });
}

export async function deleteOwnerCourt(courtId) {
  return await request(`/api/owner/courts/${encodeURIComponent(courtId)}`, {
    method: 'DELETE'
  });
}

export async function toggleLockCourt(courtId) {
  return await request(`/api/owner/courts/${encodeURIComponent(courtId)}/toggle-lock`, {
    method: 'PATCH'
  });
}

export async function emergencyLockCourts(data) {
  return await request('/api/owner/courts/emergency-lock', {
    method: 'POST',
    body: JSON.stringify(data)
  });
}

export async function fetchOwnerSchedule(venueId, dateStr) {
  return await request(`/api/owner/venues/${encodeURIComponent(venueId)}/schedule?date=${encodeURIComponent(dateStr)}`);
}

export async function fetchOwnerBookings(params = {}) {
  const query = new URLSearchParams();
  if (params.venueId) query.set('venueId', params.venueId);
  if (params.status) query.set('status', params.status);
  if (params.date) query.set('date', params.date);
  const qs = query.toString();
  return await request(`/api/owner/bookings${qs ? `?${qs}` : ''}`);
}

export async function approveOwnerBooking(id) {
  return await request(`/api/owner/bookings/${encodeURIComponent(id)}/approve`, {
    method: 'POST'
  });
}

export async function rejectOwnerBooking(id, reason = '') {
  return await request(`/api/owner/bookings/${encodeURIComponent(id)}/reject`, {
    method: 'POST',
    body: JSON.stringify({ reason })
  });
}

export async function checkInOwnerBooking(id) {
  return await request(`/api/owner/bookings/${encodeURIComponent(id)}/check-in`, {
    method: 'POST'
  });
}

export async function createManualBooking(data) {
  return await request('/api/owner/bookings/manual', {
    method: 'POST',
    body: JSON.stringify(data)
  });
}

export async function fetchOwnerBill(id) {
  return await request(`/api/owner/bookings/${encodeURIComponent(id)}/bill`);
}

export async function fetchPricePolicy(venueId) {
  return await request(`/api/owner/venues/${encodeURIComponent(venueId)}/price-policy`);
}

export async function updatePricePolicy(venueId, data) {
  return await request(`/api/owner/venues/${encodeURIComponent(venueId)}/price-policy`, {
    method: 'PUT',
    body: JSON.stringify(data)
  });
}

export async function fetchOwnerRevenueReports(venueId, params = {}) {
  const query = new URLSearchParams();
  if (params.from) query.set('from', params.from);
  if (params.to) query.set('to', params.to);
  const qs = query.toString();
  return await request(`/api/owner/venues/${encodeURIComponent(venueId)}/reports/revenue${qs ? `?${qs}` : ''}`);
}

export async function updateOwnerVenueSettings(venueId, data) {
  return await request(`/api/owner/venues/${encodeURIComponent(venueId)}/settings`, {
    method: 'PUT',
    body: JSON.stringify(data)
  });
}

export async function fetchOwnerSettings(venueId) {
  const url = venueId ? `/api/owner/venues/${encodeURIComponent(venueId)}/settings` : '/api/owner/settings';
  return await request(url);
}

export async function updateOwnerSettings(venueId, data) {
  const url = venueId ? `/api/owner/venues/${encodeURIComponent(venueId)}/settings` : '/api/owner/settings';
  return await request(url, {
    method: 'PUT',
    body: JSON.stringify(data)
  });
}

export async function uploadOwnerVenueImage(venueId, file) {
  const formData = new FormData();
  formData.append('file', file);
  const url = venueId ? `/api/owner/venues/${encodeURIComponent(venueId)}/image` : '/api/owner/image';
  return await request(url, {
    method: 'POST',
    body: formData
  });
}

export async function fetchOwnerVenueDocuments(venueId) {
  return await request(`/api/owner/onboarding/${encodeURIComponent(venueId)}/documents`);
}

export async function uploadOwnerVenueDocument(venueId, documentType, file) {
  const formData = new FormData();
  formData.append('documentType', documentType);
  formData.append('file', file);
  return await request(`/api/owner/onboarding/${encodeURIComponent(venueId)}/documents`, {
    method: 'POST',
    body: formData
  });
}

export async function submitOwnerVenueForApproval(venueId) {
  return await request(`/api/owner/onboarding/${encodeURIComponent(venueId)}/submit`, {
    method: 'POST'
  });
}

/* Admin Dashboard APIs */
export async function fetchAdminStatistics() {
  return await request('/api/admin/statistics');
}

export async function fetchAdminVenueApplications() {
  return await request('/api/admin/venue-applications');
}

export async function fetchAdminVenueDetail(id) {
  return await request(`/api/admin/venue-applications/${encodeURIComponent(id)}`);
}

export async function fetchAdminVenueDocuments(venueId) {
  return await request(`/api/admin/venue-documents?venueId=${encodeURIComponent(venueId)}`);
}

export async function reviewAdminVenueDocument(docId, data) {
  return await request(`/api/admin/venue-documents/${encodeURIComponent(docId)}/review`, {
    method: 'POST',
    body: JSON.stringify(data)
  });
}

export async function approveAdminVenue(id, autoProvision = true) {
  const query = autoProvision ? '?autoProvision=true' : '';
  return await request(`/api/admin/venue-applications/${encodeURIComponent(id)}/approve${query}`, {
    method: 'POST'
  });
}

export async function rejectAdminVenue(id, reason = '') {
  return await request(`/api/admin/venue-applications/${encodeURIComponent(id)}/reject`, {
    method: 'POST',
    body: JSON.stringify({ reason })
  });
}

export async function updateAdminVenueStatus(id, data) {
  return await request(`/api/admin/venues/${encodeURIComponent(id)}/status`, {
    method: 'PATCH',
    body: JSON.stringify(data)
  });
}

export async function fetchAdminUsers(params = {}) {
  const query = new URLSearchParams();
  if (params.q) query.set('q', params.q);
  if (params.role) query.set('role', params.role);
  if (params.status) query.set('status', params.status);
  const qs = query.toString();
  return await request(`/api/admin/users${qs ? `?${qs}` : ''}`);
}

export async function updateAdminUserStatus(id, data) {
  return await request(`/api/admin/users/${encodeURIComponent(id)}/status`, {
    method: 'PATCH',
    body: JSON.stringify(data)
  });
}

/* Notifications APIs */
export async function fetchNotifications() {
  return await request('/api/notifications');
}

export async function fetchUnreadNotificationCount() {
  return await request('/api/notifications/unread-count');
}

export async function markNotificationAsRead(id) {
  return await request(`/api/notifications/${encodeURIComponent(id)}/read`, {
    method: 'PATCH'
  });
}

export async function markAllNotificationsAsRead() {
  return await request('/api/notifications/read-all', {
    method: 'POST'
  });
}

