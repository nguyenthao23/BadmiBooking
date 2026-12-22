/* BadmiBook - Executive Admin Dashboard Logic */

import {
  fetchAdminStatistics,
  fetchAdminVenueApplications,
  fetchAdminVenueDetail,
  fetchAdminVenueDocuments,
  reviewAdminVenueDocument,
  approveAdminVenue,
  rejectAdminVenue,
  updateAdminVenueStatus,
  fetchAdminUsers,
  updateAdminUserStatus
} from '../services/api.js';
import { getProfile, logout, getToken, enforceRoleAccess } from '../services/auth.js';
import { escapeHtml, formatCurrency } from '../utils/format.js';
import { showToast } from '../components/toast.js';
import { showConfirmModal } from '../components/modal.js';

let venuesList = [];
let usersList = [];
let currentViewingVenue = null;

// Helper: Format Date
function formatDate(dateStr) {
  if (!dateStr) return '—';
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    return d.toLocaleString('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch (_) {
    return dateStr;
  }
}

// Document readable name mapping
function formatDocTypeName(type) {
  if (!type) return 'Tài liệu pháp lý';
  const map = {
    'GIAY_PHEP_KINH_DOANH': 'Giấy phép đăng ký kinh doanh (ĐKKD)',
    'CHUNG_NHAN_PCCC': 'Giấy chứng nhận an toàn PCCC',
    'HOP_DONG_MAT_BANG': 'Hợp đồng thuê địa điểm / Quyền sử dụng đất',
    'DU_DIEU_KIEN_THE_THAO': 'Giấy chứng nhận đủ điều kiện hoạt động thể thao',
    'CAN_CUOC_CHU_SAN': 'Căn cước công dân / Định danh chủ sở hữu'
  };
  return map[type] || type.replace(/_/g, ' ');
}

async function initAdminDashboard() {
  // 1. Check Authentication & Admin Role
  let user = null;
  try {
    const session = await getProfile();
    user = session?.user;
  } catch (_) {}

  if (!enforceRoleAccess(user)) {
    return;
  }

  // Update header profile info
  const nameEl = document.getElementById('admin-header-name');
  const emailEl = document.getElementById('admin-header-email');
  if (nameEl) nameEl.textContent = user.fullName || user.name || 'Quản Trị Viên';
  if (emailEl) emailEl.textContent = user.email || 'admin@gmail.com';

  // Logout handler
  document.getElementById('admin-logout')?.addEventListener('click', async () => {
    try {
      await logout();
    } catch (_) {}
    showToast('Đã đăng xuất khỏi cổng Quản trị.', 'info');
    setTimeout(() => {
      window.location.href = 'dang_nhap.html';
    }, 500);
  });

  // Refresh button
  const refreshBtn = document.getElementById('btn-refresh-data');
  const refreshIcon = document.getElementById('refresh-icon');
  refreshBtn?.addEventListener('click', async () => {
    if (refreshIcon) refreshIcon.classList.add('animate-spin');
    await Promise.all([loadStatistics(), loadAdminVenues(), loadUsers()]);
    setTimeout(() => {
      if (refreshIcon) refreshIcon.classList.remove('animate-spin');
      showToast('Đã đồng bộ dữ liệu mới nhất!', 'success');
    }, 400);
  });

  // Tab switching
  const tabBtns = document.querySelectorAll('.admin-tab');
  const tabPanes = document.querySelectorAll('.tab-pane');
  const statusFilterSelect = document.getElementById('admin-status-filter');
  const searchInput = document.getElementById('admin-search-input');

  function updateFilterOptions(tab) {
    if (!statusFilterSelect) return;
    if (tab === 'tab-venues') {
      statusFilterSelect.innerHTML = `
        <option value="ALL">Tất cả cơ sở</option>
        <option value="CHO_DUYET" selected>Chờ duyệt hồ sơ</option>
        <option value="DA_DUYET">Đã duyệt (Hoạt động)</option>
        <option value="TAM_NGUNG">Tạm ngừng</option>
        <option value="TU_CHOI">Bị từ chối</option>
      `;
    } else {
      statusFilterSelect.innerHTML = `
        <option value="ALL" selected>Tất cả tài khoản</option>
        <option value="ACTIVE">Đang hoạt động</option>
        <option value="LOCKED">Đang bị khóa</option>
        <option value="ROLE_CHU_SAN">Chủ sân</option>
        <option value="ROLE_KHACH_HANG">Khách hàng</option>
      `;
    }
  }

  tabBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      tabBtns.forEach(b => {
        b.classList.remove('active', 'bg-white', 'text-primary', 'shadow-xs');
        b.classList.add('text-slate-600');
      });
      tabPanes.forEach(p => p.classList.add('hidden'));

      btn.classList.add('active', 'bg-white', 'text-primary', 'shadow-xs');
      btn.classList.remove('text-slate-600');
      const targetPane = document.getElementById(btn.dataset.tab);
      if (targetPane) targetPane.classList.remove('hidden');

      // Update search placeholder & status options based on active tab
      if (searchInput) {
        searchInput.placeholder = btn.dataset.tab === 'tab-venues'
          ? 'Tìm tên cơ sở, chủ sân, SĐT...'
          : 'Tìm tên người dùng, email, SĐT...';
        searchInput.value = '';
      }
      updateFilterOptions(btn.dataset.tab);
      applyFilters();
    });
  });

  // Search & Filter event listeners
  document.getElementById('admin-search-input')?.addEventListener('input', applyFilters);
  document.getElementById('admin-status-filter')?.addEventListener('change', applyFilters);

  // 2. Load KPI Stats
  async function loadStatistics() {
    try {
      const stats = await fetchAdminStatistics();
      if (stats) {
        const venuesCount = stats.activeVenues ?? stats.coSoHoatDong ?? '0';
        const pendingCount = stats.pendingApplications ?? stats.hoSoChoDuyet ?? '0';
        const usersCount = stats.totalUsers ?? stats.tongNguoiDung ?? '0';
        const bookingsCount = stats.monthlyBookings ?? stats.tongLuotDatThang ?? '0';

        document.getElementById('stat-venues').textContent = venuesCount;
        document.getElementById('stat-pending').textContent = pendingCount;
        document.getElementById('stat-users').textContent = usersCount;
        document.getElementById('stat-bookings').textContent = bookingsCount;

        const badgePending = document.getElementById('badge-pending-count');
        if (badgePending) badgePending.textContent = pendingCount;
      }
    } catch (err) {
      console.warn('Could not load admin stats:', err);
    }
  }

  // 3. Load Venue Applications
  async function loadAdminVenues() {
    const tbody = document.getElementById('admin-venues-tbody');
    try {
      venuesList = await fetchAdminVenueApplications() || [];
      const pendingCount = venuesList.filter(v => (v.approvalStatus || v.status) === 'CHO_DUYET').length;
      const badgePending = document.getElementById('badge-pending-count');
      if (badgePending) badgePending.textContent = pendingCount;

      renderVenues(venuesList);
    } catch (err) {
      tbody.innerHTML = `
        <tr>
          <td colspan="6" class="py-12 text-center text-rose-600 font-semibold">
            <div class="flex flex-col items-center gap-2">
              <span class="material-symbols-outlined text-3xl">error</span>
              <span>Không thể tải danh sách cơ sở: ${escapeHtml(err.message || 'Lỗi kết nối')}</span>
            </div>
          </td>
        </tr>`;
    }
  }

  function renderVenues(items) {
    const tbody = document.getElementById('admin-venues-tbody');
    if (!items.length) {
      tbody.innerHTML = `
        <tr>
          <td colspan="6" class="py-12 text-center text-slate-400">
            <div class="flex flex-col items-center gap-2">
              <span class="material-symbols-outlined text-4xl text-slate-300">inbox</span>
              <span class="font-medium">Không tìm thấy cơ sở sân nào phù hợp với bộ lọc.</span>
            </div>
          </td>
        </tr>`;
      return;
    }

    tbody.innerHTML = items.map(v => {
      const isPending = (v.approvalStatus || v.status) === 'CHO_DUYET';
      const isApproved = (v.approvalStatus || v.status) === 'DA_DUYET';
      const isRejected = (v.approvalStatus || v.status) === 'TU_CHOI';
      const isSuspended = v.operatingStatus === 'TAM_NGUNG';

      let statusBadgeHtml = '';
      if (isPending) {
        statusBadgeHtml = `
          <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-700 border border-amber-200">
            <span class="w-2 h-2 rounded-full bg-amber-500 animate-pulse"></span>
            Chờ duyệt hồ sơ
          </span>`;
      } else if (isApproved) {
        if (isSuspended) {
          statusBadgeHtml = `
            <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-200">
              <span class="w-2 h-2 rounded-full bg-slate-400"></span>
              Tạm ngừng
            </span>`;
        } else {
          statusBadgeHtml = `
            <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
              <span class="w-2 h-2 rounded-full bg-emerald-500"></span>
              Hoạt động
            </span>`;
        }
      } else if (isRejected) {
        statusBadgeHtml = `
          <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200">
            <span class="w-2 h-2 rounded-full bg-rose-500"></span>
            Đã từ chối
          </span>`;
      } else {
        statusBadgeHtml = `<span class="px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-600">${escapeHtml(v.approvalStatus || 'Khác')}</span>`;
      }

      const venueName = v.name || v.tenCoSo || 'Sân Cầu Lông';
      const venueAddress = v.address || v.diaChiChiTiet || 'Chưa cập nhật địa chỉ';
      const areaName = v.areaName || v.tenKhuVuc || 'Đà Nẵng';
      const ownerName = v.owner || v.ownerName || 'Chủ sân đối tác';
      const ownerPhone = v.phoneNumber || v.soDienThoai || '—';
      const dateText = formatDate(v.createdAt);

      return `
        <tr class="hover:bg-slate-50/70 transition-colors" data-id="${v.id}">
          <!-- Col 1: Venue Name & Address -->
          <td class="py-4 px-5">
            <button type="button" class="text-left font-bold text-slate-900 hover:text-accent flex flex-col items-start gap-0.5 cursor-pointer btn-open-detail" data-id="${v.id}">
              <span class="text-sm font-bold text-slate-900 hover:text-accent transition-colors">${escapeHtml(venueName)}</span>
              <span class="text-[11px] text-slate-500 font-normal line-clamp-1 flex items-center gap-1">
                <span class="material-symbols-outlined text-[13px] text-slate-400">location_on</span>
                ${escapeHtml(venueAddress)}
              </span>
            </button>
          </td>

          <!-- Col 2: Area -->
          <td class="py-4 px-4 whitespace-nowrap">
            <span class="inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-medium bg-slate-100 text-slate-700 border border-slate-200/80">
              ${escapeHtml(areaName)}
            </span>
          </td>

          <!-- Col 3: Owner & Contact -->
          <td class="py-4 px-4 whitespace-nowrap">
            <div class="font-bold text-slate-900 text-xs">${escapeHtml(ownerName)}</div>
            <div class="text-[11px] text-slate-500 flex items-center gap-1 mt-0.5">
              <span class="material-symbols-outlined text-xs text-slate-400">call</span>
              ${ownerPhone !== '—' ? `<a href="tel:${escapeHtml(ownerPhone)}" class="hover:underline">${escapeHtml(ownerPhone)}</a>` : '—'}
            </div>
          </td>

          <!-- Col 4: Created At -->
          <td class="py-4 px-4 whitespace-nowrap text-slate-500 text-[11px]">
            ${dateText}
          </td>

          <!-- Col 5: Status -->
          <td class="py-4 px-4 whitespace-nowrap text-center">
            ${statusBadgeHtml}
          </td>

          <!-- Col 6: Actions -->
          <td class="py-4 px-5 text-right whitespace-nowrap">
            <div class="flex items-center justify-end gap-1.5">
              <!-- View Detail & Docs Button -->
              <button type="button" class="px-3 py-1.5 rounded-lg bg-sky-50 text-sky-700 hover:bg-sky-100 border border-sky-200 text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer btn-open-detail" data-id="${v.id}" title="Xem chi tiết hồ sơ & thẩm định tài liệu">
                <span class="material-symbols-outlined text-base">folder_open</span>
                <span>Hồ sơ & Tài liệu</span>
              </button>

              ${isPending ? `
                <button type="button" class="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1 transition-all shadow-xs cursor-pointer btn-approve-venue" data-id="${v.id}" data-name="${escapeHtml(venueName)}" title="Phê duyệt cơ sở công khai">
                  <span class="material-symbols-outlined text-base">check</span>
                  <span class="hidden sm:inline">Duyệt</span>
                </button>
                <button type="button" class="px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold flex items-center gap-1 transition-all cursor-pointer btn-reject-venue" data-id="${v.id}" data-name="${escapeHtml(venueName)}" title="Từ chối hồ sơ này">
                  <span class="material-symbols-outlined text-base">close</span>
                  <span class="hidden sm:inline">Từ chối</span>
                </button>
              ` : isApproved ? `
                <button type="button" class="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold flex items-center gap-1 transition-all cursor-pointer btn-toggle-venue" data-id="${v.id}" data-name="${escapeHtml(venueName)}" data-status="${v.operatingStatus}" title="${isSuspended ? 'Kích hoạt lại cơ sở' : 'Tạm ngừng cơ sở'}">
                  <span class="material-symbols-outlined text-base">${isSuspended ? 'play_arrow' : 'pause'}</span>
                  <span>${isSuspended ? 'Kích hoạt' : 'Tạm ngừng'}</span>
                </button>
              ` : ''}
            </div>
          </td>
        </tr>
      `;
    }).join('');
  }

  // 4. Load Users
  async function loadUsers() {
    const tbody = document.getElementById('admin-users-tbody');
    try {
      usersList = await fetchAdminUsers() || [];
      const badgeUsers = document.getElementById('badge-users-count');
      if (badgeUsers) badgeUsers.textContent = usersList.length;
      renderUsers(usersList);
    } catch (err) {
      tbody.innerHTML = `
        <tr>
          <td colspan="6" class="py-12 text-center text-rose-600 font-semibold">
            Không thể tải danh sách tài khoản: ${escapeHtml(err.message || 'Lỗi hệ thống')}
          </td>
        </tr>`;
    }
  }

  function renderUsers(items) {
    const tbody = document.getElementById('admin-users-tbody');
    if (!items.length) {
      tbody.innerHTML = `
        <tr>
          <td colspan="6" class="py-12 text-center text-slate-400">
            <div class="flex flex-col items-center gap-2">
              <span class="material-symbols-outlined text-4xl text-slate-300">group_off</span>
              <span class="font-medium">Chưa có người dùng nào khớp với bộ lọc.</span>
            </div>
          </td>
        </tr>`;
      return;
    }

    tbody.innerHTML = items.map(u => {
      const role = u.role || 'KHACH_HANG';
      let roleBadge = '';
      if (role === 'ADMIN') {
        roleBadge = '<span class="px-2.5 py-0.5 rounded-full text-xs font-bold bg-rose-50 text-rose-700 border border-rose-200">Quản trị viên</span>';
      } else if (role === 'CHU_SAN') {
        roleBadge = '<span class="px-2.5 py-0.5 rounded-full text-xs font-bold bg-sky-50 text-sky-700 border border-sky-200">Chủ sân</span>';
      } else {
        roleBadge = '<span class="px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">Khách hàng</span>';
      }

      const isActive = u.active ?? (u.status === 'HOAT_DONG');
      const statusBadge = isActive
        ? '<span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200"><span class="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>Hoạt động</span>'
        : '<span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200"><span class="w-1.5 h-1.5 rounded-full bg-rose-500"></span>Bị khóa</span>';

      const userName = u.name || u.fullName || 'Người dùng';
      const initial = userName.charAt(0).toUpperCase();

      return `
        <tr class="hover:bg-slate-50/70 transition-colors" data-id="${u.id}">
          <td class="py-4 px-5">
            <div class="flex items-center gap-3">
              <div class="w-8 h-8 rounded-full bg-slate-200 text-slate-700 flex items-center justify-center font-bold text-xs">
                ${initial}
              </div>
              <div>
                <strong class="text-sm font-bold text-slate-900 block">${escapeHtml(userName)}</strong>
                <span class="text-[11px] text-slate-400">ID: #${u.id} • ${formatDate(u.createdAt)}</span>
              </div>
            </div>
          </td>
          <td class="py-4 px-4 text-slate-600 font-medium">${escapeHtml(u.email || '')}</td>
          <td class="py-4 px-4 text-slate-600">${escapeHtml(u.phone || u.phoneNumber || '—')}</td>
          <td class="py-4 px-4 whitespace-nowrap">${roleBadge}</td>
          <td class="py-4 px-4 whitespace-nowrap text-center">${statusBadge}</td>
          <td class="py-4 px-5 text-right whitespace-nowrap">
            ${role === 'ADMIN' ? '<span class="text-slate-400 text-xs italic">Cố định</span>' : `
              <button type="button" class="px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                isActive
                  ? 'bg-rose-50 text-rose-700 hover:bg-rose-100 border border-rose-200'
                  : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200'
              } btn-toggle-user" data-id="${u.id}" data-name="${escapeHtml(u.fullName || u.email || 'Người dùng')}" data-active="${isActive}">
                ${isActive ? 'Khóa tài khoản' : 'Mở khóa'}
              </button>
            `}
          </td>
        </tr>
      `;
    }).join('');
  }

  // 5. Apply Search & Status Filter
  function applyFilters() {
    const activeTab = document.querySelector('.admin-tab.active')?.dataset.tab || 'tab-venues';
    const query = (document.getElementById('admin-search-input')?.value || '').trim().toLowerCase();
    const statusFilter = document.getElementById('admin-status-filter')?.value || 'ALL';

    if (activeTab === 'tab-venues') {
      let filtered = [...venuesList];
      if (statusFilter !== 'ALL') {
        filtered = filtered.filter(v => {
          const st = v.approvalStatus || v.status;
          if (statusFilter === 'TAM_NGUNG') return v.operatingStatus === 'TAM_NGUNG';
          return st === statusFilter;
        });
      }
      if (query) {
        filtered = filtered.filter(v =>
          (v.name || v.tenCoSo || '').toLowerCase().includes(query) ||
          (v.owner || v.ownerName || '').toLowerCase().includes(query) ||
          (v.phoneNumber || v.soDienThoai || '').includes(query) ||
          (v.address || v.diaChiChiTiet || '').toLowerCase().includes(query)
        );
      }
      renderVenues(filtered);
    } else {
      let filtered = [...usersList];
      if (statusFilter === 'ACTIVE') {
        filtered = filtered.filter(u => u.active ?? (u.status === 'HOAT_DONG'));
      } else if (statusFilter === 'LOCKED') {
        filtered = filtered.filter(u => !(u.active ?? (u.status === 'HOAT_DONG')));
      } else if (statusFilter === 'ROLE_CHU_SAN') {
        filtered = filtered.filter(u => u.role === 'CHU_SAN');
      } else if (statusFilter === 'ROLE_KHACH_HANG') {
        filtered = filtered.filter(u => u.role === 'KHACH_HANG' || !u.role);
      }

      if (query) {
        filtered = filtered.filter(u =>
          (u.name || u.fullName || '').toLowerCase().includes(query) ||
          (u.email || '').toLowerCase().includes(query) ||
          (u.phone || u.phoneNumber || '').includes(query)
        );
      }
      renderUsers(filtered);
    }
  }

  // 6. Venue Table Action Delegation
  document.getElementById('admin-venues-tbody')?.addEventListener('click', async (e) => {
    const detailBtn = e.target.closest('.btn-open-detail');
    const approveBtn = e.target.closest('.btn-approve-venue');
    const rejectBtn = e.target.closest('.btn-reject-venue');
    const toggleBtn = e.target.closest('.btn-toggle-venue');

    if (detailBtn) {
      const id = parseInt(detailBtn.dataset.id, 10);
      openVenueModal(id);
      return;
    }

    if (approveBtn) {
      const id = parseInt(approveBtn.dataset.id, 10);
      const name = approveBtn.dataset.name || 'cơ sở này';
      openApproveModal(id, name, false);
      return;
    }

    if (rejectBtn) {
      const id = parseInt(rejectBtn.dataset.id, 10);
      const name = rejectBtn.dataset.name || 'cơ sở';
      openRejectModal(id, name);
      return;
    }

    if (toggleBtn) {
      const id = parseInt(toggleBtn.dataset.id, 10);
      const name = toggleBtn.dataset.name || 'cơ sở này';
      const currentStatus = toggleBtn.dataset.status;
      const nextStatus = currentStatus === 'TAM_NGUNG' ? 'HOAT_DONG' : 'TAM_NGUNG';
      const actionName = nextStatus === 'HOAT_DONG' ? 'kích hoạt' : 'tạm ngừng';
      const defaultReason = actionName === 'tạm ngừng' ? 'Tạm ngừng hoạt động cơ sở' : 'Kích hoạt lại hoạt động cơ sở';

      const reason = await showConfirmAction({
        title: nextStatus === 'HOAT_DONG' ? 'Kích hoạt lại cơ sở' : 'Tạm ngừng hoạt động cơ sở',
        subtitle: 'Quản lý trạng thái vận hành cơ sở thể thao',
        message: nextStatus === 'HOAT_DONG' 
          ? 'Cơ sở sẽ được mở lại cho khách hàng đặt lịch bình thường.' 
          : 'Cơ sở sẽ tạm ẩn các khung giờ và không tiếp nhận lịch đặt mới trong thời gian tạm ngừng.',
        detailLabel: 'Cơ sở thể thao',
        detailText: name,
        variant: nextStatus === 'HOAT_DONG' ? 'emerald' : 'amber',
        confirmText: nextStatus === 'HOAT_DONG' ? 'Kích hoạt' : 'Tạm ngừng',
        confirmIcon: nextStatus === 'HOAT_DONG' ? 'play_arrow' : 'pause',
        needInput: true,
        inputLabel: `Lý do ${actionName} cơ sở`,
        defaultValue: defaultReason
      });

      if (!reason) return;
      const reasonText = typeof reason === 'string' ? reason : defaultReason;

      try {
        await updateAdminVenueStatus(id, { operatingStatus: nextStatus, reason: reasonText });
        showToast(`Đã đổi trạng thái cơ sở sang ${nextStatus === 'HOAT_DONG' ? 'Hoạt động' : 'Tạm ngừng'}.`, 'success');
        await Promise.all([loadStatistics(), loadAdminVenues()]);
      } catch (err) {
        showToast(err.message || 'Lỗi khi cập nhật trạng thái cơ sở.', 'error');
      }
    }
  });

  // 7. Users Table Action Delegation
  document.getElementById('admin-users-tbody')?.addEventListener('click', async (e) => {
    const toggleBtn = e.target.closest('.btn-toggle-user');
    if (!toggleBtn) return;

    const id = parseInt(toggleBtn.dataset.id, 10);
    const name = toggleBtn.dataset.name || 'người dùng này';
    const currentActive = toggleBtn.dataset.active === 'true';
    const nextActive = !currentActive;

    const confirmed = await showConfirmAction({
      title: nextActive ? 'Mở khóa tài khoản' : 'Khóa tài khoản người dùng',
      subtitle: 'Quản lý quyền truy cập hệ thống',
      message: nextActive
        ? 'Người dùng sẽ có thể đăng nhập và sử dụng các dịch vụ đặt sân bình thường.'
        : 'Tài khoản sau khi khóa sẽ bị chặn đăng nhập và ngắt phiên làm việc ngay lập tức.',
      detailLabel: 'Tài khoản người dùng',
      detailText: name,
      variant: nextActive ? 'emerald' : 'rose',
      confirmText: nextActive ? 'Mở khóa' : 'Khóa tài khoản',
      confirmIcon: nextActive ? 'lock_open' : 'lock'
    });

    if (!confirmed) return;

    try {
      await updateAdminUserStatus(id, {
        active: nextActive,
        reason: nextActive ? 'Quản trị viên mở khóa tài khoản' : 'Khóa tài khoản do vi phạm chính sách'
      });
      showToast(`Đã ${nextActive ? 'mở khóa' : 'khóa'} tài khoản thành công!`, 'info');
      await Promise.all([loadStatistics(), loadUsers()]);
    } catch (err) {
      showToast(err.message || 'Lỗi khi cập nhật tài khoản.', 'error');
    }
  });

  // =========================================================================
  // 8. STATE-OF-THE-ART VENUE & DOCUMENT INSPECTION MODAL LOGIC
  // =========================================================================
  async function openVenueModal(venueId) {
    const modal = document.getElementById('venue-detail-modal');
    if (!modal) return;

    modal.classList.remove('hidden');
    modal.classList.add('flex');
    modal.style.display = 'flex';

    // Set loading state
    document.getElementById('modal-venue-name').textContent = 'Đang tải thông tin cơ sở...';
    document.getElementById('modal-venue-address').textContent = 'Đang đồng bộ dữ liệu...';
    document.getElementById('modal-docs-list').innerHTML = `
      <div class="text-center py-8 text-slate-400 bg-slate-50 rounded-xl border border-dashed border-slate-200">
        <span class="material-symbols-outlined text-3xl animate-spin text-slate-400 mb-1">sync</span>
        <div>Đang tải hồ sơ tài liệu từ hệ thống...</div>
      </div>`;
    document.getElementById('modal-courts-list').innerHTML = '<div class="text-slate-400 text-xs">Đang tải danh sách sân...</div>';
    document.getElementById('modal-history-list').innerHTML = '';
    document.getElementById('modal-action-buttons').innerHTML = '';

    try {
      // Parallel fetch: Venue application details & attached documents
      const [detail, docs] = await Promise.all([
        fetchAdminVenueDetail(venueId),
        fetchAdminVenueDocuments(venueId).catch(() => [])
      ]);

      currentViewingVenue = detail;

      // Header info
      document.getElementById('modal-venue-name').textContent = detail.name || detail.tenCoSo || 'Cơ sở sân';
      document.getElementById('modal-venue-address').textContent = `${detail.address || '—'} (${detail.areaName || 'Khu vực'})`;
      
      const isPending = detail.approvalStatus === 'CHO_DUYET';
      const isApproved = detail.approvalStatus === 'DA_DUYET';
      const isRejected = detail.approvalStatus === 'TU_CHOI';

      const statusBadge = document.getElementById('modal-venue-status-badge');
      if (statusBadge) {
        if (isPending) {
          statusBadge.className = 'px-3 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-800 border border-amber-200';
          statusBadge.textContent = 'Chờ duyệt hồ sơ';
        } else if (isApproved) {
          statusBadge.className = 'px-3 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 border border-emerald-200';
          statusBadge.textContent = 'Đã duyệt';
        } else {
          statusBadge.className = 'px-3 py-1 rounded-full text-xs font-bold bg-rose-100 text-rose-800 border border-rose-200';
          statusBadge.textContent = 'Đã từ chối';
        }
      }

      // Summary grid
      document.getElementById('modal-owner-name').textContent = detail.ownerName || 'Chủ sân đối tác';
      document.getElementById('modal-owner-phone').textContent = detail.phoneNumber || '—';
      document.getElementById('modal-owner-email').textContent = detail.ownerEmail || '—';
      document.getElementById('modal-area-name').textContent = detail.areaName || 'Đà Nẵng';
      document.getElementById('modal-detail-address').textContent = detail.address || '—';

      const courtsCount = detail.courts?.length || 0;
      document.getElementById('modal-court-count').textContent = `${courtsCount} Sân cầu lông`;

      // Operating hours summary
      const hours = detail.hours || [];
      if (hours.length > 0) {
        const openDays = hours.filter(h => !h.isClosed);
        const sampleHour = openDays[0];
        document.getElementById('modal-operating-hours-summary').textContent = sampleHour
          ? `Mở cửa: ${sampleHour.openTime} – ${sampleHour.closeTime}`
          : 'Chưa cập nhật giờ';
      } else {
        document.getElementById('modal-operating-hours-summary').textContent = 'Chưa thiết lập giờ';
      }

      // Description
      const descBox = document.getElementById('modal-desc-container');
      const descText = document.getElementById('modal-desc-text');
      if (detail.description) {
        descBox.classList.remove('hidden');
        descText.textContent = detail.description;
      } else {
        descBox.classList.add('hidden');
      }

      // Render Attached Documents
      renderModalDocuments(venueId, docs);

      // Render Courts List
      const courtsContainer = document.getElementById('modal-courts-list');
      if (courtsCount === 0) {
        courtsContainer.innerHTML = '<div class="text-slate-400 text-xs col-span-full">Chưa có sân nào được tạo trong hồ sơ cơ sở này.</div>';
      } else {
        courtsContainer.innerHTML = detail.courts.map(c => `
          <div class="p-3 rounded-xl bg-slate-50 border border-slate-200 flex flex-col justify-between">
            <div class="flex items-center justify-between mb-1.5">
              <span class="font-bold text-slate-900">${escapeHtml(c.name)}</span>
              <span class="px-2 py-0.5 rounded text-[10px] font-bold ${c.status === 'HOAT_DONG' ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-700'}">${c.status === 'HOAT_DONG' ? 'Hoạt động' : 'Tạm khóa'}</span>
            </div>
            <div class="text-[11px] text-slate-500">
              <div>Sáng: <strong class="text-slate-800">${formatCurrency(c.dayPrice)}</strong>/h</div>
              <div>Tối: <strong class="text-slate-800">${formatCurrency(c.nightPrice)}</strong>/h</div>
            </div>
          </div>
        `).join('');
      }

      // Render History
      const historyContainer = document.getElementById('modal-history-list');
      const historyList = detail.history || [];
      if (historyList.length === 0) {
        historyContainer.innerHTML = '<div class="text-slate-400 text-xs italic">Chưa có lịch sử thay đổi trạng thái nào được ghi nhận.</div>';
      } else {
        historyContainer.innerHTML = historyList.map(h => `
          <div class="p-2.5 rounded-lg bg-slate-50 border border-slate-200/70 flex items-start gap-2">
            <span class="material-symbols-outlined text-sm text-slate-400 mt-0.5">arrow_right</span>
            <div>
              <div class="text-slate-800 font-semibold">
                ${escapeHtml(h.previousStatus || 'Mới nộp')} ➔ <strong class="text-primary">${escapeHtml(h.newStatus || '')}</strong>
                <span class="text-[11px] text-slate-400 ml-1">(${formatDate(h.changedAt)})</span>
              </div>
              ${h.reason ? `<div class="text-slate-500 mt-0.5">Lý do: "${escapeHtml(h.reason)}"</div>` : ''}
            </div>
          </div>
        `).join('');
      }

      // Action buttons in modal footer
      const actionBox = document.getElementById('modal-action-buttons');
      if (isPending) {
        actionBox.innerHTML = `
          <button type="button" class="px-4 py-2 rounded-xl text-xs font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 flex items-center gap-1.5 transition-all cursor-pointer" onclick="openRejectModalFromDetail(${detail.id}, '${escapeHtml(detail.name || '')}')">
            <span class="material-symbols-outlined text-base">close</span>
            <span>Từ chối hồ sơ</span>
          </button>
          <button type="button" class="px-4 py-2 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 shadow-xs flex items-center gap-1.5 transition-all cursor-pointer" onclick="approveFromDetailModal(${detail.id}, '${escapeHtml(detail.name || '')}')">
            <span class="material-symbols-outlined text-base">check</span>
            <span>Phê duyệt cơ sở</span>
          </button>
        `;
      } else if (isApproved) {
        actionBox.innerHTML = `
          <span class="text-xs text-emerald-700 font-bold flex items-center gap-1">
            <span class="material-symbols-outlined text-base">verified</span>
            Cơ sở đã được duyệt công khai
          </span>
        `;
      } else {
        actionBox.innerHTML = `
          <span class="text-xs text-rose-600 font-bold flex items-center gap-1">
            <span class="material-symbols-outlined text-base">block</span>
            Hồ sơ đã bị từ chối
          </span>
        `;
      }

    } catch (err) {
      document.getElementById('modal-venue-name').textContent = 'Lỗi tải chi tiết cơ sở';
      document.getElementById('modal-venue-address').textContent = err.message || 'Không thể kết nối API';
      document.getElementById('modal-docs-list').innerHTML = `
        <div class="text-center py-6 text-rose-600 font-semibold">
          ${escapeHtml(err.message || 'Không thể tải dữ liệu')}
        </div>`;
    }
  }

  // Render Documents List Inside Modal
  function renderModalDocuments(venueId, docs) {
    const container = document.getElementById('modal-docs-list');
    const countBadge = document.getElementById('modal-docs-count-badge');
    if (countBadge) countBadge.textContent = `${docs.length} tệp đính kèm`;

    if (!docs.length) {
      container.innerHTML = `
        <div class="p-6 rounded-xl bg-slate-50 border border-slate-200 text-center flex flex-col items-center gap-2 text-slate-500">
          <span class="material-symbols-outlined text-4xl text-slate-300">description</span>
          <div class="font-bold text-slate-700">Chưa có tài liệu thẩm định nào</div>
          <p class="text-[11px] text-slate-400 max-w-md">Chủ sân chưa tải lên các tệp hồ sơ (Giấy phép kinh doanh, PCCC, hợp đồng thuê mặt bằng). Quản trị viên có thể yêu cầu bổ sung trước khi duyệt.</p>
        </div>`;
      return;
    }

    container.innerHTML = docs.map(doc => {
      const isDocPending = doc.status === 'CHO_DUYET';
      const isDocAccepted = doc.status === 'DA_CHAP_NHAN';
      const isDocRejected = doc.status === 'TU_CHOI';

      let statusBadge = '';
      if (isDocPending) {
        statusBadge = '<span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800 border border-amber-200">Chờ duyệt</span>';
      } else if (isDocAccepted) {
        statusBadge = '<span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">Đã chấp nhận</span>';
      } else {
        statusBadge = '<span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-rose-100 text-rose-800 border border-rose-200">Bị từ chối</span>';
      }

      return `
        <div class="p-4 rounded-xl border border-slate-200 bg-white hover:border-slate-300 transition-all shadow-2xs flex flex-col gap-3" id="doc-card-${doc.id}">
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div class="flex items-center gap-3">
              <div class="w-10 h-10 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center font-bold">
                <span class="material-symbols-outlined text-2xl">picture_as_pdf</span>
              </div>
              <div>
                <div class="font-bold text-slate-900 text-sm">${escapeHtml(formatDocTypeName(doc.documentType))}</div>
                <div class="text-[11px] text-slate-400 mt-0.5">
                  Ngày tải: ${formatDate(doc.uploadedAt)} ${doc.reviewedAt ? `• Duyệt lúc: ${formatDate(doc.reviewedAt)}` : ''}
                </div>
              </div>
            </div>
            
            <div class="flex items-center gap-2 self-end sm:self-auto">
              ${statusBadge}
              <button type="button" class="px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center gap-1.5 transition-all cursor-pointer" onclick="downloadDocument(${doc.id}, '${escapeHtml(doc.documentType)}')">
                <span class="material-symbols-outlined text-sm">download</span>
                <span>Tải tệp</span>
              </button>
            </div>
          </div>

          <!-- Document Review Actions if Pending -->
          ${isDocPending ? `
            <div class="pt-3 border-t border-slate-100 flex flex-col sm:flex-row items-center gap-2">
              <input type="text" id="doc-reject-reason-${doc.id}" placeholder="Lý do từ chối tệp này (nếu từ chối)..." class="flex-1 py-1.5 px-3 rounded-lg border border-slate-200 text-xs bg-slate-50 focus:bg-white focus:outline-primary">
              <div class="flex items-center gap-2 w-full sm:w-auto justify-end">
                <button type="button" class="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-1 transition-all cursor-pointer" onclick="reviewDocumentAction(${doc.id}, ${venueId}, true)">
                  <span class="material-symbols-outlined text-sm">check</span>
                  <span>Chấp nhận</span>
                </button>
                <button type="button" class="px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold text-xs flex items-center gap-1 transition-all cursor-pointer" onclick="reviewDocumentAction(${doc.id}, ${venueId}, false)">
                  <span class="material-symbols-outlined text-sm">close</span>
                  <span>Từ chối</span>
                </button>
              </div>
            </div>
          ` : doc.rejectionReason ? `
            <div class="pt-2 border-t border-slate-100 text-rose-700 text-[11px] bg-rose-50/50 p-2 rounded-lg">
              <strong>Lý do từ chối:</strong> ${escapeHtml(doc.rejectionReason)}
            </div>
          ` : ''}
        </div>
      `;
    }).join('');
  }

  // Window helper: Download doc
  window.downloadDocument = async function(docId, type) {
    try {
      showToast('Đang khởi tạo tải tệp...', 'info');
      const defaultHost = (typeof window !== 'undefined' && window.location.hostname === '127.0.0.1')
        ? 'http://127.0.0.1:5000'
        : 'http://localhost:5000';
      const base = String(window.BADMI_API_BASE || localStorage.getItem('badmi_api_base') || defaultHost).replace(/\/$/, '');
      const response = await fetch(`${base}/api/admin/venue-documents/${docId}/download`, {
        headers: { Authorization: `Bearer ${getToken()}` },
        credentials: 'include'
      });
      if (!response.ok) {
        const err = await response.json().catch(() => ({}));
        throw new Error(err.message || 'Không thể tải xuống tệp này.');
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `TaiLieu_${type}_${docId}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast('Tải tệp hoàn tất!', 'success');
    } catch (err) {
      showToast(err.message || 'Lỗi tải tệp.', 'error');
    }
  };

  // Window helper: Review single document
  window.reviewDocumentAction = async function(docId, venueId, accept) {
    let reason = '';
    if (!accept) {
      const input = document.getElementById(`doc-reject-reason-${docId}`);
      reason = input?.value.trim() || '';
      if (!reason) {
        showToast('Vui lòng nhập lý do từ chối tài liệu!', 'warning');
        input?.focus();
        return;
      }
    }

    try {
      await reviewAdminVenueDocument(docId, { accept, reason });
      showToast(`Đã ${accept ? 'chấp nhận' : 'từ chối'} tài liệu thành công!`, 'success');
      // Reload documents list in modal
      const docs = await fetchAdminVenueDocuments(venueId).catch(() => []);
      renderModalDocuments(venueId, docs);
    } catch (err) {
      showToast(err.message || 'Lỗi thẩm định tài liệu.', 'error');
    }
  };

  // ── APPROVE MODAL LOGIC ──
  let pendingApproveVenueId = null;
  let pendingApproveVenueName = '';
  let approveFromDetail = false;

  window.openApproveModal = function(venueId, name, fromDetail = false) {
    const modal = document.getElementById('approve-venue-modal');
    if (!modal) return;
    pendingApproveVenueId = venueId;
    pendingApproveVenueName = name;
    approveFromDetail = fromDetail;

    const idInput = document.getElementById('approve-venue-id');
    if (idInput) idInput.value = venueId;
    const nameDisplay = document.getElementById('approve-modal-venue-name');
    if (nameDisplay) nameDisplay.textContent = name || 'Cơ sở này';

    const confirmBtn = document.getElementById('btn-confirm-approve-venue');
    if (confirmBtn) confirmBtn.disabled = false;
    const confirmText = document.getElementById('btn-confirm-approve-text');
    if (confirmText) confirmText.textContent = 'Xác nhận phê duyệt';

    modal.classList.remove('hidden');
    modal.classList.add('flex');
    modal.style.display = 'flex';
  };

  window.closeApproveModal = function() {
    const modal = document.getElementById('approve-venue-modal');
    if (modal) {
      modal.classList.add('hidden');
      modal.classList.remove('flex');
      modal.style.display = 'none';
    }
    pendingApproveVenueId = null;
  };

  document.getElementById('btn-confirm-approve-venue')?.addEventListener('click', async () => {
    if (!pendingApproveVenueId) return;
    const id = pendingApproveVenueId;
    const name = pendingApproveVenueName;
    const confirmBtn = document.getElementById('btn-confirm-approve-venue');
    const confirmText = document.getElementById('btn-confirm-approve-text');

    try {
      if (confirmBtn) confirmBtn.disabled = true;
      if (confirmText) confirmText.textContent = 'Đang phê duyệt...';

      await approveAdminVenue(id);
      showToast(`Đã phê duyệt cơ sở "${name}" thành công!`, 'success');
      closeApproveModal();
      if (approveFromDetail) {
        closeVenueModal();
      }
      await Promise.all([loadStatistics(), loadAdminVenues()]);
    } catch (err) {
      showToast(err.message || 'Lỗi khi duyệt cơ sở.', 'error');
    } finally {
      if (confirmBtn) confirmBtn.disabled = false;
      if (confirmText) confirmText.textContent = 'Xác nhận phê duyệt';
    }
  });

  // Window helper: Approve from detail modal
  window.approveFromDetailModal = function(venueId, name) {
    openApproveModal(venueId, name, true);
  };

  // ── UNIVERSAL CONFIRM ACTION MODAL LOGIC ──
  let actionModalResolve = null;

  window.closeActionModal = function() {
    const modal = document.getElementById('confirm-action-modal');
    if (modal) {
      modal.classList.add('hidden');
      modal.classList.remove('flex');
      modal.style.display = 'none';
    }
    if (actionModalResolve) {
      actionModalResolve(null);
      actionModalResolve = null;
    }
  };

  function showConfirmAction({
    title = 'Xác nhận thao tác',
    subtitle = 'Vui lòng kiểm tra kỹ trước khi xác nhận',
    message = '',
    detailLabel = 'Đối tượng',
    detailText = '',
    variant = 'primary',
    confirmText = 'Xác nhận',
    confirmIcon = 'check',
    needInput = false,
    inputLabel = 'Lý do thực hiện',
    defaultValue = ''
  }) {
    return new Promise((resolve) => {
      actionModalResolve = resolve;
      const modal = document.getElementById('confirm-action-modal');
      if (!modal) {
        showConfirmModal({ title, message, isDanger: variant === 'rose' || variant === 'danger' }).then(resolve);
        return;
      }

      const titleEl = document.getElementById('action-modal-title');
      if (titleEl) titleEl.textContent = title;
      const subtitleEl = document.getElementById('action-modal-subtitle');
      if (subtitleEl) subtitleEl.textContent = subtitle;
      const messageEl = document.getElementById('action-modal-message');
      if (messageEl) messageEl.textContent = message;

      const detailCard = document.getElementById('action-modal-detail-card');
      if (detailText && detailCard) {
        const detailLabelEl = document.getElementById('action-modal-detail-label');
        if (detailLabelEl) detailLabelEl.textContent = detailLabel;
        const detailTextEl = document.getElementById('action-modal-detail-text');
        if (detailTextEl) detailTextEl.textContent = detailText;
        detailCard.classList.remove('hidden');
      } else if (detailCard) {
        detailCard.classList.add('hidden');
      }

      const inputContainer = document.getElementById('action-modal-input-container');
      const inputEl = document.getElementById('action-modal-input');
      if (needInput && inputContainer && inputEl) {
        const inputLabelEl = document.getElementById('action-modal-input-label');
        if (inputLabelEl) inputLabelEl.textContent = inputLabel;
        inputEl.value = defaultValue;
        inputContainer.classList.remove('hidden');
      } else if (inputContainer) {
        inputContainer.classList.add('hidden');
      }

      const topBar = document.getElementById('action-modal-top-accent');
      const iconBox = document.getElementById('action-modal-icon-box');
      const iconEl = document.getElementById('action-modal-icon');
      const confirmBtn = document.getElementById('btn-action-modal-confirm');
      const confirmIconEl = document.getElementById('action-modal-confirm-icon');
      const confirmTextEl = document.getElementById('action-modal-confirm-text');

      if (confirmTextEl) confirmTextEl.textContent = confirmText;
      if (confirmIconEl) confirmIconEl.textContent = confirmIcon;

      if (topBar) {
        topBar.className = 'absolute top-0 left-0 right-0 h-1.5 ' + (
          variant === 'amber' ? 'bg-amber-500' :
          variant === 'rose' ? 'bg-rose-500' :
          variant === 'emerald' ? 'bg-emerald-500' : 'bg-primary'
        );
      }

      if (iconBox) {
        iconBox.className = 'w-11 h-11 rounded-xl flex items-center justify-center shrink-0 shadow-xs ' + (
          variant === 'amber' ? 'bg-amber-50 text-amber-600 border border-amber-100/90' :
          variant === 'rose' ? 'bg-rose-50 text-rose-600 border border-rose-100/90' :
          variant === 'emerald' ? 'bg-emerald-50 text-emerald-600 border border-emerald-100/90' : 'bg-slate-100 text-primary border border-slate-200'
        );
      }

      if (iconEl) {
        iconEl.textContent = (
          variant === 'amber' ? 'pause_circle' :
          variant === 'rose' ? 'block' :
          variant === 'emerald' ? 'verified' : 'help_outline'
        );
      }

      if (confirmBtn) {
        confirmBtn.className = 'px-4 py-2 rounded-xl text-xs font-bold text-white shadow-xs flex items-center gap-1.5 cursor-pointer transition-all active:scale-[0.98] ' + (
          variant === 'amber' ? 'bg-amber-600 hover:bg-amber-700' :
          variant === 'rose' ? 'bg-rose-600 hover:bg-rose-700' :
          variant === 'emerald' ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-primary hover:bg-primary-hover'
        );
      }

      modal.classList.remove('hidden');
      modal.classList.add('flex');
      modal.style.display = 'flex';

      if (needInput && inputEl) {
        setTimeout(() => inputEl.focus(), 60);
      }
    });
  }

  document.getElementById('btn-action-modal-confirm')?.addEventListener('click', () => {
    if (!actionModalResolve) return;
    const inputEl = document.getElementById('action-modal-input');
    const inputContainer = document.getElementById('action-modal-input-container');
    const needInput = inputContainer && !inputContainer.classList.contains('hidden');
    const value = needInput ? ((inputEl?.value || '').trim() || true) : true;
    
    const resolve = actionModalResolve;
    actionModalResolve = null;
    closeActionModal();
    resolve(value);
  });

  // Window helper: Open Reject Modal from detail
  window.openRejectModalFromDetail = function(venueId, name) {
    closeVenueModal();
    openRejectModal(venueId, name);
  };

  // 9. REJECT MODAL LOGIC
  function openRejectModal(venueId, name) {
    const modal = document.getElementById('reject-venue-modal');
    if (!modal) return;
    document.getElementById('reject-venue-id').value = venueId;
    document.getElementById('reject-modal-venue-name').textContent = `Từ chối cơ sở: ${name}`;
    document.getElementById('reject-reason-input').value = '';
    modal.classList.remove('hidden');
    modal.classList.add('flex');
    modal.style.display = 'flex';
  }

  window.closeRejectModal = function() {
    const modal = document.getElementById('reject-venue-modal');
    if (modal) {
      modal.classList.add('hidden');
      modal.classList.remove('flex');
      modal.style.display = 'none';
    }
  };

  window.closeVenueModal = function() {
    const modal = document.getElementById('venue-detail-modal');
    if (modal) {
      modal.classList.add('hidden');
      modal.classList.remove('flex');
      modal.style.display = 'none';
    }
  };

  window.setRejectReason = function(reason) {
    const input = document.getElementById('reject-reason-input');
    if (input) {
      input.value = reason;
      input.focus();
    }
  };

  // Confirm Reject Button
  document.getElementById('btn-confirm-reject-venue')?.addEventListener('click', async () => {
    const id = parseInt(document.getElementById('reject-venue-id').value, 10);
    const reason = document.getElementById('reject-reason-input').value.trim();
    if (!reason) {
      showToast('Vui lòng nhập lý do từ chối hồ sơ cơ sở!', 'warning');
      document.getElementById('reject-reason-input').focus();
      return;
    }

    const btn = document.getElementById('btn-confirm-reject-venue');
    try {
      if (btn) btn.disabled = true;
      await rejectAdminVenue(id, reason);
      showToast('Đã từ chối hồ sơ cơ sở thành công.', 'info');
      closeRejectModal();
      await Promise.all([loadStatistics(), loadAdminVenues()]);
    } catch (err) {
      showToast(err.message || 'Lỗi khi từ chối cơ sở.', 'error');
    } finally {
      if (btn) btn.disabled = false;
    }
  });

  // ESC Key listener to close active modals
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' || e.keyCode === 27) {
      closeVenueModal();
      closeRejectModal();
      closeApproveModal();
      closeActionModal();
    }
  });

  // 10. Initial load execution
  await Promise.all([
    loadStatistics(),
    loadAdminVenues(),
    loadUsers()
  ]);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initAdminDashboard);
} else {
  initAdminDashboard();
}
