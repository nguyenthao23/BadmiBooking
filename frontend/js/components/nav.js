/* Modern Shared Header & Pill Navigation System (Restored from Mockup) */

import { getProfile, logout, getCurrentUser, resolveApiUrl, enforceRoleAccess } from '../services/auth.js';
import {
  fetchNotifications,
  fetchUnreadNotificationCount,
  markNotificationAsRead,
  markAllNotificationsAsRead,
  fetchFavorites
} from '../services/api.js';
import { showToast } from './toast.js';
import { escapeHtml } from '../utils/format.js';

export async function initNav(activeRoute = null) {
  const header = document.querySelector('.site-header');
  if (!header) return;

  // Auto-detect active route if not specified
  if (!activeRoute) {
    const p = window.location.pathname.toLowerCase();
    if (p.includes('danh_sach_san') || p.includes('dat_lich') || p.includes('chi_tiet_san')) {
      activeRoute = 'courts';
    } else if (p.includes('lich_dat_cua_toi')) {
      activeRoute = 'bookings';
    } else if (p.includes('ghep_san')) {
      activeRoute = 'match';
    } else if (p.includes('dang_nhap') || p.includes('thong_tin_ca_nhan') || p.includes('trang_admin') || p.includes('trang_chu_san')) {
      activeRoute = 'profile';
    } else {
      activeRoute = 'home';
    }
  }

  // 1. Build Header Shell
  header.innerHTML = `
    <div class="app-container">
      <div class="site-header__inner">
        <!-- Brand Logo -->
        <a href="trang_chu.html" class="site-brand">
          <img class="brand-logo-image" src="../assets/images/logo.png" alt="BadmiBook">
        </a>

        <!-- Center Pill Navigation -->
        <nav class="site-nav">
          <a href="trang_chu.html" class="nav-pill ${activeRoute === 'home' ? 'active' : ''}" ${activeRoute === 'home' ? 'aria-current="page"' : ''}>
            <span class="material-symbols-outlined nav-pill-icon">home</span>
            <span>Trang chủ</span>
          </a>
          <a href="danh_sach_san.html" class="nav-pill ${activeRoute === 'courts' ? 'active' : ''}" ${activeRoute === 'courts' ? 'aria-current="page"' : ''}>
            <span class="material-symbols-outlined nav-pill-icon">calendar_today</span>
            <span>Đặt sân</span>
          </a>
          <a href="lich_dat_cua_toi.html" class="nav-pill ${activeRoute === 'bookings' ? 'active' : ''}" ${activeRoute === 'bookings' ? 'aria-current="page"' : ''}>
            <span class="material-symbols-outlined nav-pill-icon">event_note</span>
            <span>Lịch đặt</span>
          </a>
          <a href="ghep_san.html" class="nav-pill ${activeRoute === 'match' ? 'active' : ''}" ${activeRoute === 'match' ? 'aria-current="page"' : ''}>
            <span class="material-symbols-outlined nav-pill-icon">groups</span>
            <span>Ghép cặp</span>
          </a>
        </nav>

        <!-- Right Header Actions -->
        <div class="header-actions" id="header-actions">
          <button type="button" class="nav-icon-btn" title="Thông báo" id="btn-notifications-placeholder">
            <span class="material-symbols-outlined" style="font-size:22px;">notifications</span>
            <span class="nav-icon-badge"></span>
          </button>
          <a href="dang_nhap.html" class="nav-pill" style="padding: 7px 16px;">Đăng nhập</a>
          <a href="dang_nhap.html#register" class="btn btn--primary btn--sm" style="border-radius:9999px; padding: 7px 18px; font-weight:700;">Đăng ký</a>
        </div>
      </div>
    </div>
  `;

  // 2. Render Auth & Profile State
  const actionsContainer = header.querySelector('#header-actions');

  function renderUser(user) {
    if (!actionsContainer) return;

    if (!user) {
      document.body.classList.remove('role-chu-san', 'role-admin');
      const siteNav = header.querySelector('.site-nav');
      if (siteNav) {
        const bookingsPill = siteNav.querySelector('a[href*="lich_dat_cua_toi"], a[href*="trang_chu_san"], a[href*="trang_admin"]');
        if (bookingsPill) {
          bookingsPill.href = 'lich_dat_cua_toi.html';
          bookingsPill.className = `nav-pill ${activeRoute === 'bookings' ? 'active' : ''}`;
          bookingsPill.innerHTML = `
            <span class="material-symbols-outlined nav-pill-icon">event_note</span>
            <span>Lịch đặt</span>
          `;
          bookingsPill.style.display = '';
        }
      }

      actionsContainer.innerHTML = `
        <button type="button" class="nav-icon-btn" title="Thông báo" id="btn-notifications-guest">
          <span class="material-symbols-outlined" style="font-size:22px;">notifications</span>
          <span class="nav-icon-badge"></span>
        </button>
        <a href="dang_nhap.html" class="nav-pill" style="padding: 7px 16px;">Đăng nhập</a>
        <a href="dang_nhap.html#register" class="btn btn--primary btn--sm" style="border-radius:9999px; padding: 7px 18px; font-weight:700;">Đăng ký</a>
      `;

      const notifGuest = actionsContainer.querySelector('#btn-notifications-guest');
      if (notifGuest) {
        notifGuest.addEventListener('click', () => {
          showToast('Vui lòng đăng nhập để xem thông báo.', 'info');
        });
      }
      return;
    }

    if (user.role === 'CHU_SAN') {
      document.body.classList.add('role-chu-san');
      document.body.classList.remove('role-admin');
    } else if (user.role === 'ADMIN') {
      document.body.classList.add('role-admin');
      document.body.classList.remove('role-chu-san');
    } else {
      document.body.classList.remove('role-chu-san', 'role-admin');
    }

    // Role-based pill navigation: Court owner manages venue; customer manages personal bookings
    const siteNav = header.querySelector('.site-nav');
    if (siteNav) {
      const bookingsPill = siteNav.querySelector('a[href*="lich_dat_cua_toi"], a[href*="trang_chu_san"], a[href*="trang_admin"]');
      if (bookingsPill) {
        if (user.role === 'CHU_SAN') {
          bookingsPill.href = 'trang_chu_san.html';
          bookingsPill.className = `nav-pill ${activeRoute === 'owner' ? 'active' : ''}`;
          bookingsPill.innerHTML = `
            <span class="material-symbols-outlined nav-pill-icon">dashboard</span>
            <span>Quản lý sân</span>
          `;
          bookingsPill.style.display = '';
        } else {
          bookingsPill.href = 'lich_dat_cua_toi.html';
          bookingsPill.className = `nav-pill ${activeRoute === 'bookings' ? 'active' : ''}`;
          bookingsPill.innerHTML = `
            <span class="material-symbols-outlined nav-pill-icon">event_note</span>
            <span>Lịch đặt</span>
          `;
          bookingsPill.style.display = '';
        }
      }
    }

    const displayName = user.fullName || user.email || 'Khách hàng';
    const safeDisplayName = escapeHtml(displayName);
    const roleName = user.role === 'CHU_SAN' ? 'Chủ sân' : user.role === 'ADMIN' ? 'Quản trị' : 'Khách hàng';
    const dashboardLink = user.role === 'CHU_SAN' ? 'trang_chu_san.html' : user.role === 'ADMIN' ? 'trang_admin.html' : 'lich_dat_cua_toi.html';
    const avatarPath = String(user.avatarUrl || '');
    const avatarSrc = avatarPath && !/user_avatar\.png|\/assets\/images\/avatar\.png/i.test(avatarPath)
      ? resolveApiUrl(avatarPath) : '../assets/images/avatar.png';

    // If user menu is already rendered with matching role, update avatar and name in place smoothly
    const existingAvatar = actionsContainer.querySelector('.user-avatar-circle');
    const existingName = actionsContainer.querySelector('.user-name-text');
    const existingRole = actionsContainer.querySelector('.user-role-text');
    if (existingAvatar && existingName && existingRole && existingRole.dataset.role === user.role) {
      existingAvatar.src = avatarSrc;
      existingAvatar.alt = safeDisplayName;
      existingName.textContent = safeDisplayName;
      return;
    }

    actionsContainer.innerHTML = `
      <div style="position: relative;">
        <button type="button" class="nav-icon-btn" title="Thông báo" id="btn-notifications" aria-haspopup="true" aria-expanded="false">
          <span class="material-symbols-outlined" style="font-size:22px;">notifications</span>
          <span class="nav-icon-badge" id="notif-badge" style="display:none;"></span>
        </button>

        <div id="notif-dropdown" class="user-dropdown-menu" style="width: 320px; right: 0; left: auto; padding: 0; max-height: 400px; overflow-y: auto;">
          <div style="padding: 12px 16px; border-bottom: 1px solid var(--line);">
            <strong style="font-size:14px; color:var(--ink);">Thông báo</strong>
          </div>
          <div id="notif-list-container">
            <div style="padding: 20px; text-align: center; color: var(--muted); font-size: 13px;">Đang tải...</div>
          </div>
        </div>
      </div>

      <div class="user-menu-wrapper">
        <button type="button" class="user-profile-trigger" id="user-menu-btn" aria-haspopup="true" aria-expanded="false">
          <img src="${escapeHtml(avatarSrc)}" alt="${safeDisplayName}" class="user-avatar-circle" onerror="this.onerror=null;this.src='../assets/images/avatar.png';">
          <span class="user-name-text">${safeDisplayName}</span>
          <span class="material-symbols-outlined user-chevron">keyboard_arrow_down</span>
        </button>

        <div class="user-dropdown-menu" id="user-dropdown">
          <div style="padding: 10px 16px; border-bottom: 1px solid var(--line); margin-bottom: 4px;">
            <div style="font-weight: 700; font-size: 13.5px; color: var(--ink);">${safeDisplayName}</div>
            <div class="user-role-text" data-role="${escapeHtml(user.role || '')}" style="font-size: 11px; color: var(--accent); font-weight: 600;">${roleName}</div>
          </div>
          ${user.role === 'CHU_SAN' ? `
            <a href="trang_chu_san.html" class="dropdown-item" style="font-weight:700; color:var(--accent);">
              <span class="material-symbols-outlined" style="font-size:18px;">dashboard</span>
              <span>Bảng điều khiển Chủ Sân</span>
            </a>
          ` : user.role === 'ADMIN' ? `
            <a href="trang_admin.html" class="dropdown-item" style="font-weight:700; color:#ef4444;">
              <span class="material-symbols-outlined" style="font-size:18px;">admin_panel_settings</span>
              <span>Quản trị hệ thống</span>
            </a>
          ` : ''}
          <a href="thong_tin_ca_nhan.html" class="dropdown-item">
            <span class="material-symbols-outlined" style="font-size:18px;">account_circle</span>
            <span>Hồ sơ cá nhân</span>
          </a>
          ${user.role !== 'CHU_SAN' ? `
            <a href="lich_dat_cua_toi.html" class="dropdown-item">
              <span class="material-symbols-outlined" style="font-size:18px;">event_note</span>
              <span>Lịch đặt của tôi</span>
            </a>
            <button type="button" class="dropdown-item" id="btn-dropdown-favorites">
              <span class="material-symbols-outlined" style="font-size:18px; color:#ef4444;">favorite</span>
              <span>Sân yêu thích</span>
            </button>
          ` : ''}
          <a href="doi_pass.html" class="dropdown-item">
            <span class="material-symbols-outlined" style="font-size:18px;">lock_reset</span>
            <span>Đổi mật khẩu</span>
          </a>
          <button type="button" class="dropdown-item danger" id="btn-logout">
            <span class="material-symbols-outlined" style="font-size:18px;">logout</span>
            <span>Đăng xuất</span>
          </button>
        </div>
      </div>
    `;

    // Dropdown toggling
    const menuBtn = actionsContainer.querySelector('#user-menu-btn');
    const dropdown = actionsContainer.querySelector('#user-dropdown');
    const notifBtn = actionsContainer.querySelector('#btn-notifications');
    const notifDropdown = actionsContainer.querySelector('#notif-dropdown');
    const notifBadge = actionsContainer.querySelector('#notif-badge');
    const favBtn = actionsContainer.querySelector('#btn-dropdown-favorites');

    // Load unread count
    async function refreshUnreadBadge() {
      try {
        const res = await fetchUnreadNotificationCount();
        const count = res?.unreadCount || 0;
        if (count > 0) {
          notifBadge.style.display = 'block';
          notifBadge.textContent = count > 99 ? '99+' : count;
        } else {
          notifBadge.style.display = 'none';
        }
      } catch (e) {
        notifBadge.style.display = 'none';
      }
    }
    refreshUnreadBadge();

    // Auto-refresh notifications every 15s & on window focus/visibility/custom events
    const notifPollTimer = setInterval(refreshUnreadBadge, 15000);
    window.addEventListener('beforeunload', () => clearInterval(notifPollTimer));
    window.addEventListener('focus', refreshUnreadBadge);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) refreshUnreadBadge();
    });
    window.addEventListener('badmi:refresh-notifications', refreshUnreadBadge);

    // Toggle Notifications Dropdown
    if (notifBtn && notifDropdown) {
      notifBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        if (dropdown) dropdown.classList.remove('show');
        const isOpen = notifDropdown.classList.contains('show');
        notifDropdown.classList.toggle('show', !isOpen);
        notifBtn.setAttribute('aria-expanded', String(!isOpen));

        if (!isOpen) {
          const container = actionsContainer.querySelector('#notif-list-container');
          container.innerHTML = '<div style="padding: 20px; text-align: center; color: var(--muted); font-size: 13px;">Đang tải...</div>';

          try {
            const list = await fetchNotifications() || [];
            if (!list.length) {
              container.innerHTML = '<div style="padding: 24px; text-align: center; color: var(--muted); font-size: 13px;">Bạn chưa có thông báo nào.</div>';
            } else {
              container.innerHTML = list.map(item => `
                <div class="notif-item" data-id="${escapeHtml(String(item.id ?? ''))}" data-link="${escapeHtml(item.link || '')}" style="padding: 10px 16px; border-bottom: 1px solid var(--line); cursor: pointer; background: ${item.isRead ? 'transparent' : 'rgba(16, 185, 129, 0.08)'}; transition: background 0.2s;">
                  <div style="display:flex; align-items:center; justify-content:space-between; margin-bottom: 2px;">
                    <div style="font-weight: ${item.isRead ? '600' : '700'}; font-size: 13px; color: ${item.isRead ? 'var(--ink)' : 'var(--accent)'};">${escapeHtml(item.title)}</div>
                    ${!item.isRead ? '<span style="width:7px; height:7px; border-radius:50%; background:var(--accent); display:inline-block; margin-left:6px; flex-shrink:0;"></span>' : ''}
                  </div>
                  <div style="font-size: 12px; color: var(--muted); line-height: 1.4;">${escapeHtml(item.content)}</div>
                  <div style="font-size: 10.5px; color: var(--line-strong); margin-top: 4px;">${new Date(item.createdAt).toLocaleString('vi-VN')}</div>
                </div>
              `).join('');

              container.querySelectorAll('.notif-item').forEach(el => {
                el.addEventListener('click', async () => {
                  const id = el.dataset.id;
                  const link = el.dataset.link;
                  try {
                    if (id) await markNotificationAsRead(id);
                  } catch (_) {}

                  if (link && link !== '#' && !/^\s*(javascript|data|vbscript):/i.test(link)) {
                    // If already on ghep_san.html and link targets a tab, switch tab smoothly
                    if (window.location.pathname.toLowerCase().includes('ghep_san') && link.includes('tab=')) {
                      try {
                        const url = new URL(link, window.location.href);
                        const targetTab = url.searchParams.get('tab');
                        if (targetTab) {
                          const tabBtn = document.querySelector(`.match-tab[data-tab="${targetTab}"]`);
                          if (tabBtn) {
                            tabBtn.click();
                            notifDropdown.classList.remove('show');
                            notifBtn.setAttribute('aria-expanded', 'false');
                            return;
                          }
                        }
                      } catch (_) {}
                    }
                    window.location.href = link;
                  }
                });
              });
            }

            // Mark all as read in background after viewing
            try {
              await markAllNotificationsAsRead();
              if (notifBadge) notifBadge.style.display = 'none';
            } catch (_) {}
          } catch (err) {
            container.innerHTML = '<div style="padding: 16px; text-align: center; color: var(--danger-ink); font-size: 12px;">Không thể tải thông báo.</div>';
          }
        }
      });
    }

    if (favBtn) {
      favBtn.addEventListener('click', async () => {
        try {
          const favoriteResponse = await fetchFavorites() || {};
          const favs = favoriteResponse.data || favoriteResponse.favorites || [];
          if (Array.isArray(favs) && favs.length > 0) {
            showToast(`Bạn đang có ${favs.length} cơ sở trong danh sách yêu thích.`, 'info');
            setTimeout(() => {
              window.location.href = 'danh_sach_san.html?favorites=1';
            }, 600);
          } else {
            showToast('Bạn chưa lưu cơ sở sân yêu thích nào. Hãy nhấn icon trái tim trên sân bạn thích!', 'info');
          }
        } catch (err) {
          showToast(err.message || 'Không thể tải danh sách sân yêu thích.', 'error');
        }
        if (dropdown) dropdown.classList.remove('show');
      });
    }

    if (menuBtn && dropdown) {
      menuBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (notifDropdown) notifDropdown.classList.remove('show');
        const isOpen = dropdown.classList.contains('show');
        dropdown.classList.toggle('show', !isOpen);
        menuBtn.setAttribute('aria-expanded', String(!isOpen));
      });

      document.addEventListener('click', (e) => {
        if (!actionsContainer.contains(e.target)) {
          dropdown.classList.remove('show');
          if (notifDropdown) notifDropdown.classList.remove('show');
          menuBtn.setAttribute('aria-expanded', 'false');
          if (notifBtn) notifBtn.setAttribute('aria-expanded', 'false');
        }
      });
    }

    // Logout
    const logoutBtn = actionsContainer.querySelector('#btn-logout');
    if (logoutBtn) {
      logoutBtn.addEventListener('click', async () => {
        await logout();
        showToast('Đã đăng xuất tài khoản.', 'info');
        setTimeout(() => {
          window.location.href = 'trang_chu.html';
        }, 400);
      });
    }
  }

  // Load current profile
  const session = await getProfile();
  const currentUser = session?.user;

  // Enforce role guard using shared auth service logic
  if (!enforceRoleAccess(currentUser)) {
    return;
  }

  renderUser(currentUser);

  window.addEventListener('badmi:auth-changed', (e) => {
    const user = e.detail?.user;
    if (!enforceRoleAccess(user)) {
      return;
    }
    renderUser(user);
  });
}

export function updateNavAvatar(avatarUrl) {
  const avatarPath = String(avatarUrl || '');
  const avatarSrc = avatarPath && !/user_avatar\.png|\/assets\/images\/avatar\.png/i.test(avatarPath)
    ? resolveApiUrl(avatarPath) : '../assets/images/avatar.png';
  const navAvatars = document.querySelectorAll('.site-header .user-avatar-circle');
  navAvatars.forEach(img => {
    img.src = avatarSrc;
  });
}
