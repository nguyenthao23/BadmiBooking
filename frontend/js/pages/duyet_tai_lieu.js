/* BadmiBook - Venue Legal Documents Review Logic */

import { request, getToken, getProfile, enforceRoleAccess } from '../services/auth.js';
import { escapeHtml, formatCurrency } from '../utils/format.js';
import { showToast } from '../components/toast.js';
import { showConfirmModal, showPromptModal, showAlertModal } from '../components/modal.js';

function setStatus(text, type = 'info') {
  const el = document.getElementById('status');
  if (!el) return;
  if (!text) {
    el.classList.add('hidden');
    el.textContent = '';
    return;
  }
  el.classList.remove('hidden', 'bg-emerald-50', 'text-emerald-800', 'border-emerald-200', 'bg-rose-50', 'text-rose-800', 'border-rose-200', 'bg-sky-50', 'text-sky-800', 'border-sky-200');
  
  if (type === 'success') {
    el.classList.add('bg-emerald-50', 'text-emerald-800', 'border', 'border-emerald-200');
  } else if (type === 'error') {
    el.classList.add('bg-rose-50', 'text-rose-800', 'border', 'border-rose-200');
  } else {
    el.classList.add('bg-sky-50', 'text-sky-800', 'border', 'border-sky-200');
  }
  el.textContent = text;
}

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

function formatDocTypeName(type) {
  if (!type) return 'Tài liệu pháp lý';
  const map = {
    'GIAY_PHEP_KINH_DOANH': 'Giấy phép đăng ký kinh doanh (ĐKKD)',
    'CHUNG_NHAN_PCCC': 'Giấy chứng nhận an toàn PCCC',
    'HOP_DONG_MAT_BANG': 'Hợp đồng thuê mặt bằng / Sở hữu đất',
    'DU_DIEU_KIEN_THE_THAO': 'Giấy chứng nhận đủ điều kiện hoạt động thể thao',
    'CAN_CUOC_CHU_SAN': 'Căn cước công dân / Định danh chủ cơ sở'
  };
  return map[type] || type.replace(/_/g, ' ');
}

async function checkAdminAuth() {
  let user = null;
  try {
    const session = await getProfile();
    user = session?.user;
  } catch (_) {}

  return enforceRoleAccess(user);
}

async function loadVenueData() {
  const inputEl = document.getElementById('venue-id');
  const id = Number(inputEl.value);
  if (!id || id <= 0) {
    setStatus('Vui lòng nhập mã cơ sở hợp lệ.', 'error');
    return;
  }

  setStatus('Đang tải dữ liệu hồ sơ cơ sở...', 'info');
  const detailsEl = document.getElementById('venue-details');
  const docsEl = document.getElementById('docs');

  try {
    const [detail, docs] = await Promise.all([
      request(`/api/admin/venue-applications/${id}`),
      request(`/api/admin/venue-documents?venueId=${id}`).catch(() => [])
    ]);

    setStatus('');

    // 1. Render Venue Details Card
    const isPending = detail.approvalStatus === 'CHO_DUYET';
    const isApproved = detail.approvalStatus === 'DA_DUYET';
    const isRejected = detail.approvalStatus === 'TU_CHOI';

    let statusBadge = '';
    if (isPending) {
      statusBadge = '<span class="px-3 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-800 border border-amber-200">Chờ duyệt hồ sơ</span>';
    } else if (isApproved) {
      statusBadge = '<span class="px-3 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">Đã phê duyệt</span>';
    } else {
      statusBadge = '<span class="px-3 py-1 rounded-full text-xs font-bold bg-rose-100 text-rose-800 border border-rose-200">Bị từ chối</span>';
    }

    const hours = detail.hours || [];
    const courts = detail.courts || [];
    const history = detail.history || [];

    detailsEl.innerHTML = `
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div class="flex items-center gap-3.5">
          <div class="w-12 h-12 rounded-2xl bg-primary text-white flex items-center justify-center font-bold text-lg shadow-xs">
            <span class="material-symbols-outlined text-2xl">domain</span>
          </div>
          <div>
            <div class="flex items-center gap-2.5 flex-wrap">
              <h2 class="text-xl font-bold text-slate-900">${escapeHtml(detail.name || 'Cơ sở sân')}</h2>
              ${statusBadge}
            </div>
            <p class="text-xs text-slate-500 mt-1 flex items-center gap-1">
              <span class="material-symbols-outlined text-sm text-slate-400">location_on</span>
              <span>${escapeHtml(detail.address || '—')}</span>
            </p>
          </div>
        </div>

        <div class="flex items-center gap-2">
          ${isPending ? `
            <button type="button" id="btn-quick-approve" class="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 transition-all shadow-xs cursor-pointer">
              <span class="material-symbols-outlined text-base">check</span>
              <span>Duyệt hồ sơ cơ sở</span>
            </button>
            <button type="button" id="btn-quick-reject" class="px-3.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer">
              <span class="material-symbols-outlined text-base">close</span>
              <span>Từ chối</span>
            </button>
          ` : ''}
        </div>
      </div>

      <!-- 3 Info Columns -->
      <div class="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs pt-2">
        <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80">
          <span class="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-1">Chủ cơ sở đại diện</span>
          <div class="font-bold text-slate-900 text-sm">${escapeHtml(detail.ownerName || '—')}</div>
          <div class="text-slate-500 mt-1 flex items-center gap-1">
            <span class="material-symbols-outlined text-xs">phone</span>
            <span>${escapeHtml(detail.phoneNumber || '—')}</span>
          </div>
          <div class="text-slate-500 flex items-center gap-1">
            <span class="material-symbols-outlined text-xs">mail</span>
            <span>${escapeHtml(detail.ownerEmail || '—')}</span>
          </div>
        </div>

        <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80">
          <span class="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-1">Khu vực & Địa bàn</span>
          <div class="font-bold text-slate-900 text-sm">${escapeHtml(detail.areaName || 'Đà Nẵng')}</div>
          <div class="text-slate-500 mt-1">${escapeHtml(detail.address || '—')}</div>
        </div>

        <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80">
          <span class="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-1">Quy mô cơ sở</span>
          <div class="font-bold text-slate-900 text-sm">${courts.length} Sân cầu lông</div>
          <div class="text-slate-500 mt-1">${hours.length > 0 ? `${hours.filter(h => !h.isClosed).length} ngày mở cửa/tuần` : 'Chưa cập nhật giờ'}</div>
        </div>
      </div>

      <!-- Operating Hours & Courts -->
      <div class="pt-2 grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
        <div>
          <h4 class="font-bold text-slate-800 mb-2 flex items-center gap-1.5">
            <span class="material-symbols-outlined text-base text-slate-500">schedule</span>
            <span>Khung giờ hoạt động</span>
          </h4>
          <div class="grid grid-cols-2 gap-1.5 text-[11px]">
            ${hours.map(h => {
              const day = h.dayOfWeek === 7 ? 'Chủ nhật' : `Thứ ${h.dayOfWeek + 1}`;
              return `
                <div class="p-1.5 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between">
                  <span class="font-semibold text-slate-700">${day}:</span>
                  <span class="${h.isClosed ? 'text-rose-500 font-bold' : 'text-slate-600'}">${h.isClosed ? 'Đóng cửa' : `${h.openTime} - ${h.closeTime}`}</span>
                </div>
              `;
            }).join('') || '<div class="text-slate-400 italic">Chưa thiết lập giờ</div>'}
          </div>
        </div>

        <div>
          <h4 class="font-bold text-slate-800 mb-2 flex items-center gap-1.5">
            <span class="material-symbols-outlined text-base text-slate-500">sports_tennis</span>
            <span>Danh sách sân (${courts.length})</span>
          </h4>
          <div class="space-y-1.5 max-h-36 overflow-y-auto">
            ${courts.map(c => `
              <div class="p-2 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between text-[11px]">
                <span class="font-bold text-slate-900">${escapeHtml(c.name)}</span>
                <span class="text-slate-500">${formatCurrency(c.dayPrice)} - ${formatCurrency(c.nightPrice)}/h</span>
                <span class="px-1.5 py-0.5 rounded text-[10px] font-bold ${c.status === 'HOAT_DONG' ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-700'}">${c.status}</span>
              </div>
            `).join('') || '<div class="text-slate-400 italic">Chưa có sân nào</div>'}
          </div>
        </div>
      </div>

      <!-- History Log if any -->
      ${history.length > 0 ? `
        <div class="pt-3 border-t border-slate-200">
          <h4 class="font-bold text-slate-800 mb-2 text-xs flex items-center gap-1.5">
            <span class="material-symbols-outlined text-base text-slate-500">history</span>
            <span>Lịch sử xét duyệt</span>
          </h4>
          <div class="space-y-1.5 text-[11px]">
            ${history.map(h => `
              <div class="p-2 rounded-lg bg-slate-50 border border-slate-200/70 text-slate-600">
                <span class="font-bold text-slate-800">${escapeHtml(h.previousStatus || 'Nộp hồ sơ')} ➔ ${escapeHtml(h.newStatus)}</span>
                <span class="text-slate-400 ml-1">(${formatDate(h.changedAt)})</span>
                ${h.reason ? `<span class="italic block mt-0.5 text-slate-500">Lý do: "${escapeHtml(h.reason)}"</span>` : ''}
              </div>
            `).join('')}
          </div>
        </div>
      ` : ''}
    `;

    // Bind Quick Action Buttons for Venue
    document.getElementById('btn-quick-approve')?.addEventListener('click', async () => {
      const ok = await showConfirmModal({
        title: 'Phê duyệt cơ sở',
        message: `Xác nhận phê duyệt công khai cho cơ sở "${detail.name}"?`,
        note: 'Cơ sở sẽ được kích hoạt công khai và người chơi có thể bắt đầu đặt sân.',
        confirmText: 'Phê duyệt',
        cancelText: 'Hủy bỏ',
        isDanger: false,
        icon: 'verified'
      });
      if (!ok) return;
      try {
        await request(`/api/admin/venue-applications/${id}/approve?autoProvision=true`, { method: 'POST' });
        showToast('Đã phê duyệt cơ sở thành công!', 'success');
        await loadVenueData();
      } catch (err) {
        showToast(err.message || 'Lỗi phê duyệt cơ sở.', 'error');
      }
    });

    document.getElementById('btn-quick-reject')?.addEventListener('click', async () => {
      const reason = await showPromptModal({
        title: 'Từ chối cơ sở',
        message: `Nhập lý do từ chối cơ sở "${detail.name}":`,
        placeholder: 'Ví dụ: Thiếu giấy phép kinh doanh, thông tin chưa chính xác...',
        confirmText: 'Từ chối cơ sở',
        cancelText: 'Hủy',
        icon: 'block'
      });
      if (!reason?.trim()) return;
      try {
        await request(`/api/admin/venue-applications/${id}/reject`, {
          method: 'POST',
          body: JSON.stringify({ reason: reason.trim() })
        });
        showToast('Đã từ chối hồ sơ cơ sở.', 'info');
        await loadVenueData();
      } catch (err) {
        showToast(err.message || 'Lỗi từ chối cơ sở.', 'error');
      }
    });

    // 2. Render Attached Documents Cards
    if (!docs.length) {
      docsEl.innerHTML = `
        <div class="p-8 rounded-xl bg-slate-50 border border-slate-200 text-center flex flex-col items-center gap-2 text-slate-500">
          <span class="material-symbols-outlined text-4xl text-slate-300">description</span>
          <div class="font-bold text-slate-700">Chưa có tài liệu thẩm định nào</div>
          <p class="text-xs text-slate-400 max-w-md">Chủ sân chưa tải lên các tệp hồ sơ (Giấy phép kinh doanh, PCCC, hợp đồng thuê mặt bằng).</p>
        </div>
      `;
      return;
    }

    docsEl.innerHTML = docs.map(doc => {
      const isDocPending = doc.status === 'CHO_DUYET';
      const isDocAccepted = doc.status === 'DA_CHAP_NHAN';

      let statusBadge = '';
      if (isDocPending) {
        statusBadge = '<span class="px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-800 border border-amber-200">Chờ duyệt</span>';
      } else if (isDocAccepted) {
        statusBadge = '<span class="px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">Đã chấp nhận</span>';
      } else {
        statusBadge = '<span class="px-2.5 py-0.5 rounded-full text-xs font-bold bg-rose-100 text-rose-800 border border-rose-200">Bị từ chối</span>';
      }

      return `
        <div class="p-4 rounded-xl border border-slate-200 bg-white hover:border-slate-300 transition-all shadow-xs flex flex-col gap-3">
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div class="flex items-center gap-3">
              <div class="w-10 h-10 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center font-bold">
                <span class="material-symbols-outlined text-2xl">picture_as_pdf</span>
              </div>
              <div>
                <div class="font-bold text-slate-900 text-sm">${escapeHtml(formatDocTypeName(doc.documentType))}</div>
                <div class="text-[11px] text-slate-400 mt-0.5">
                  Ngày tải: ${formatDate(doc.uploadedAt)} ${doc.reviewedAt ? `• Thẩm định: ${formatDate(doc.reviewedAt)}` : ''}
                </div>
              </div>
            </div>

            <div class="flex items-center gap-2.5 self-end sm:self-auto">
              ${statusBadge}
              <button type="button" class="btn-download-doc px-3 py-1.5 rounded-lg text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center gap-1.5 transition-all cursor-pointer" data-id="${doc.id}" data-type="${escapeHtml(doc.documentType)}">
                <span class="material-symbols-outlined text-sm">download</span>
                <span>Tải tệp kiểm tra</span>
              </button>
            </div>
          </div>

          <!-- Document Review Actions -->
          ${isDocPending ? `
            <div class="pt-3 border-t border-slate-100 flex flex-col sm:flex-row items-center gap-2">
              <input type="text" id="doc-reason-${doc.id}" placeholder="Nhập lý do từ chối nếu không hợp lệ..." class="flex-1 py-1.5 px-3 rounded-lg border border-slate-200 text-xs bg-slate-50 focus:bg-white focus:outline-primary">
              <div class="flex items-center gap-2 w-full sm:w-auto justify-end">
                <button type="button" class="btn-review-doc px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-1 transition-all cursor-pointer" data-id="${doc.id}" data-accept="true">
                  <span class="material-symbols-outlined text-sm">check</span>
                  <span>Chấp nhận</span>
                </button>
                <button type="button" class="btn-review-doc px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold text-xs flex items-center gap-1 transition-all cursor-pointer" data-id="${doc.id}" data-accept="false">
                  <span class="material-symbols-outlined text-sm">close</span>
                  <span>Từ chối</span>
                </button>
              </div>
            </div>
          ` : doc.rejectionReason ? `
            <div class="pt-2 border-t border-slate-100 text-rose-700 text-xs bg-rose-50/60 p-2.5 rounded-lg">
              <strong>Lý do từ chối:</strong> ${escapeHtml(doc.rejectionReason)}
            </div>
          ` : ''}
        </div>
      `;
    }).join('');

    // Bind doc downloads & reviews
    docsEl.querySelectorAll('.btn-download-doc').forEach(btn => {
      btn.addEventListener('click', async () => {
        const docId = btn.dataset.id;
        const type = btn.dataset.type;
        try {
          showToast('Đang tải tệp hồ sơ...', 'info');
          const defaultHost = (typeof window !== 'undefined' && window.location.hostname === '127.0.0.1')
            ? 'http://127.0.0.1:5000'
            : 'http://localhost:5000';
          const base = String(window.BADMI_API_BASE || localStorage.getItem('badmi_api_base') || defaultHost).replace(/\/$/, '');
          const response = await fetch(`${base}/api/admin/venue-documents/${docId}/download`, {
            headers: { Authorization: `Bearer ${getToken()}` },
            credentials: 'include'
          });
          if (!response.ok) {
            const errData = await response.json().catch(() => ({}));
            throw new Error(errData.message || 'Không thể tải xuống tệp');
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
          showToast('Tải tệp thành công!', 'success');
        } catch (err) {
          showToast(err.message || 'Lỗi khi tải tệp.', 'error');
        }
      });
    });

    docsEl.querySelectorAll('.btn-review-doc').forEach(btn => {
      btn.addEventListener('click', async () => {
        const docId = btn.dataset.id;
        const accept = btn.dataset.accept === 'true';
        let reason = '';
        if (!accept) {
          const input = document.getElementById(`doc-reason-${docId}`);
          reason = input?.value.trim() || '';
          if (!reason) {
            showToast('Vui lòng nhập lý do từ chối tài liệu!', 'warning');
            input?.focus();
            return;
          }
        }

        try {
          await request(`/api/admin/venue-documents/${docId}/review`, {
            method: 'POST',
            body: JSON.stringify({ accept, reason })
          });
          showToast(`Đã ${accept ? 'chấp nhận' : 'từ chối'} tài liệu thành công!`, 'success');
          await loadVenueData();
        } catch (err) {
          showToast(err.message || 'Lỗi khi thẩm định tài liệu.', 'error');
        }
      });
    });

  } catch (err) {
    setStatus(`Lỗi khi tải hồ sơ: ${err.message}`, 'error');
    detailsEl.innerHTML = `
      <div class="text-center py-8 text-rose-600 font-semibold">
        <span class="material-symbols-outlined text-3xl mb-1">error</span>
        <div>Không thể tải thông tin cơ sở: ${escapeHtml(err.message)}</div>
      </div>
    `;
    docsEl.innerHTML = '<div class="text-slate-400 text-xs py-4 text-center">Không có dữ liệu.</div>';
  }
}

async function init() {
  const isAuthed = await checkAdminAuth();
  if (!isAuthed) return;

  document.getElementById('load')?.addEventListener('submit', (e) => {
    e.preventDefault();
    loadVenueData();
  });

  const initial = new URLSearchParams(window.location.search).get('venueId');
  if (initial && /^\d+$/.test(initial)) {
    document.getElementById('venue-id').value = initial;
    loadVenueData();
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
