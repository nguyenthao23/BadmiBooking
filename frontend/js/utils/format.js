/* Formatting & String Utilities */

export function formatCurrency(amount) {
  if (amount == null || isNaN(amount)) return '0 đ';
  return new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' })
    .format(amount)
    .replace('₫', 'đ');
}

export function formatDate(dateStr) {
  if (!dateStr) return '';
  if (typeof dateStr === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    const [y, m, d] = dateStr.split('-');
    return `${d}/${m}/${y}`;
  }
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric'
  });
}

export function formatTime(timeStr) {
  if (!timeStr) return '';
  return timeStr.slice(0, 5);
}

export function escapeHtml(str) {
  if (str == null) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/* Vietnamese Phone Number Utilities & Input Binder */
export function normalizeVietnamesePhone(raw) {
  if (!raw) return '';
  let s = String(raw).trim().replace(/[\s().-]/g, '');
  if (s.startsWith('+84')) s = '0' + s.slice(3);
  else if (s.startsWith('84') && s.length >= 11) s = '0' + s.slice(2);
  return s.replace(/\D/g, '');
}

export function isValidVietnamesePhone(phone) {
  const normalized = normalizeVietnamesePhone(phone);
  return /^0(3|5|7|8|9)[0-9]{8}$/.test(normalized);
}

export function validatePhoneDetailed(phone) {
  const cleaned = normalizeVietnamesePhone(phone);
  if (!cleaned) {
    return { valid: false, message: 'Vui lòng nhập số điện thoại.', phone: '' };
  }
  if (!cleaned.startsWith('0')) {
    return { valid: false, message: 'Số điện thoại phải bắt đầu bằng chữ số 0.', phone: cleaned };
  }
  if (cleaned.length >= 2 && !/^0[35789]/.test(cleaned)) {
    return { valid: false, message: 'Đầu số không hợp lệ. Phải bắt đầu bằng 03, 05, 07, 08 hoặc 09.', phone: cleaned };
  }
  if (cleaned.length < 10) {
    return { valid: false, message: `Chưa đủ 10 chữ số (đã nhập ${cleaned.length}/10 số).`, phone: cleaned };
  }
  if (cleaned.length > 10) {
    return { valid: false, message: 'Số điện thoại chỉ được có đúng 10 chữ số.', phone: cleaned.slice(0, 10) };
  }
  if (!/^0(3|5|7|8|9)[0-9]{8}$/.test(cleaned)) {
    return { valid: false, message: 'Số điện thoại không đúng định dạng di động Việt Nam.', phone: cleaned };
  }
  return { valid: true, message: '✓ Số điện thoại hợp lệ (10 số)', phone: cleaned };
}

export function bindPhoneInput(inputElement, hintElement, options = {}) {
  if (!inputElement) return;

  inputElement.setAttribute('maxlength', '10');
  inputElement.setAttribute('inputmode', 'numeric');
  inputElement.setAttribute('autocomplete', 'tel');
  inputElement.setAttribute('pattern', '^0(3|5|7|8|9)[0-9]{8}$');

  const defaultHint = options.defaultHint || 'Nhập đúng 10 số di động (VD: 0912345678)';

  function update() {
    let raw = inputElement.value;
    if (raw.startsWith('+84')) raw = '0' + raw.slice(3);
    else if (raw.startsWith('84') && raw.length >= 11) raw = '0' + raw.slice(2);
    const digits = raw.replace(/\D/g, '').slice(0, 10);
    if (inputElement.value !== digits) {
      inputElement.value = digits;
    }

    if (!hintElement) return;

    if (!digits) {
      hintElement.innerHTML = defaultHint;
      hintElement.style.color = '#64748b';
      inputElement.style.borderColor = '';
      return;
    }

    const res = validatePhoneDetailed(digits);
    if (res.valid) {
      hintElement.innerHTML = `<span style="color:#16a34a; font-weight:700; display:inline-flex; align-items:center; gap:4px;"><span class="material-symbols-outlined" style="font-size:15px;">check_circle</span> ${res.message}</span>`;
      hintElement.style.color = '#16a34a';
      inputElement.style.borderColor = '#16a34a';
    } else {
      hintElement.innerHTML = `<span style="color:#dc2626; font-weight:600; display:inline-flex; align-items:center; gap:4px;"><span class="material-symbols-outlined" style="font-size:15px;">error</span> ${res.message}</span>`;
      hintElement.style.color = '#dc2626';
      inputElement.style.borderColor = '#ef4444';
    }
  }

  inputElement.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || ['Backspace', 'Delete', 'ArrowLeft', 'ArrowRight', 'Tab', 'Enter'].includes(e.key)) {
      return;
    }
    if (!/^[0-9]$/.test(e.key)) {
      e.preventDefault();
      return;
    }
    const selection = (inputElement.selectionEnd ?? 0) - (inputElement.selectionStart ?? 0);
    if (inputElement.value.length >= 10 && selection === 0) {
      e.preventDefault();
    }
  });

  inputElement.addEventListener('input', update);
  inputElement.addEventListener('paste', () => setTimeout(update, 0));
  inputElement.addEventListener('blur', update);

  // Initial trigger if input already has value
  if (inputElement.value) {
    update();
  }
}
