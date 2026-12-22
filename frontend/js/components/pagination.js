/* Reusable Pagination Component - Badmi Booking Design System */

/**
 * Calculates page range with ellipsis for nice compact display.
 * Example for 10 pages, page 5: [1, '...', 4, 5, 6, '...', 10]
 */
function getPaginationRange(currentPage, totalPages, delta = 1) {
  const range = [];
  const rangeWithDots = [];
  let l;

  for (let i = 1; i <= totalPages; i++) {
    if (i === 1 || i === totalPages || (i >= currentPage - delta && i <= currentPage + delta)) {
      range.push(i);
    }
  }

  for (const i of range) {
    if (l) {
      if (i - l === 2) {
        rangeWithDots.push(l + 1);
      } else if (i - l !== 1) {
        rangeWithDots.push('...');
      }
    }
    rangeWithDots.push(i);
    l = i;
  }

  return rangeWithDots;
}

/**
 * Renders reusable pagination inside a target container.
 * 
 * @param {Object} options
 * @param {HTMLElement|string} options.container - DOM element or selector to render inside
 * @param {number} [options.currentPage=1] - Current active page (1-based)
 * @param {number} [options.totalPages=1] - Total number of pages
 * @param {number} [options.totalItems] - Optional total count of items
 * @param {number} [options.pageSize] - Optional page size (items per page)
 * @param {Function} options.onPageChange - Callback invoked with new page number: (page) => void
 * @param {boolean} [options.showSummary=false] - Whether to show "Hiển thị x-y trong tổng z" text
 * @param {boolean} [options.hideIfSinglePage=false] - Whether to hide container when totalPages <= 1
 * @returns {Object} Controller with { update, setPage }
 */
export function renderPagination({
  container,
  currentPage = 1,
  totalPages = 1,
  totalItems,
  pageSize,
  onPageChange,
  showSummary = false,
  hideIfSinglePage = false
}) {
  const el = typeof container === 'string' ? document.querySelector(container) : container;
  if (!el) {
    console.warn('[Pagination] Container element not found:', container);
    return null;
  }

  // Calculate totalPages if totalItems and pageSize are provided
  if (totalItems !== undefined && pageSize !== undefined && pageSize > 0) {
    totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  }

  let state = {
    currentPage: Math.max(1, Math.min(currentPage, totalPages)),
    totalPages: Math.max(1, totalPages),
    totalItems,
    pageSize
  };

  function render() {
    if (hideIfSinglePage && state.totalPages <= 1) {
      el.innerHTML = '';
      el.style.display = 'none';
      return;
    }
    el.style.display = '';

    const { currentPage, totalPages, totalItems, pageSize } = state;
    const isFirst = currentPage <= 1;
    const isLast = currentPage >= totalPages;

    const pageRange = getPaginationRange(currentPage, totalPages);

    let summaryHtml = '';
    if (showSummary && totalItems !== undefined) {
      const start = totalItems === 0 ? 0 : (currentPage - 1) * (pageSize || 1) + 1;
      const end = pageSize ? Math.min(currentPage * pageSize, totalItems) : totalItems;
      summaryHtml = `<div class="pagination__summary">Hiển thị <strong>${start}-${end}</strong> trên tổng số <strong>${totalItems}</strong></div>`;
    }

    const pagesHtml = pageRange.map(item => {
      if (item === '...') {
        return `<span class="pagination__ellipsis">•••</span>`;
      }
      const isActive = item === currentPage;
      return `
        <button
          type="button"
          class="pagination__btn ${isActive ? 'is-active' : ''}"
          data-page="${item}"
          aria-current="${isActive ? 'page' : 'false'}"
          aria-label="Trang ${item}">
          ${item}
        </button>
      `;
    }).join('');

    el.innerHTML = `
      <div class="pagination-container">
        <nav class="pagination" aria-label="Phân trang">
          <button
            type="button"
            class="pagination__btn pagination__prev"
            data-page="${currentPage - 1}"
            ${isFirst ? 'disabled aria-disabled="true"' : ''}
            aria-label="Trang trước"
            title="Trang trước">
            <span class="material-symbols-outlined pagination__btn-icon">chevron_left</span>
          </button>

          ${pagesHtml}

          <button
            type="button"
            class="pagination__btn pagination__next"
            data-page="${currentPage + 1}"
            ${isLast ? 'disabled aria-disabled="true"' : ''}
            aria-label="Trang sau"
            title="Trang sau">
            <span class="material-symbols-outlined pagination__btn-icon">chevron_right</span>
          </button>
        </nav>
        ${summaryHtml}
      </div>
    `;
  }

  // Event listener delegation
  function handleClick(e) {
    const btn = e.target.closest('.pagination__btn:not(:disabled):not(.is-active)');
    if (!btn || !el.contains(btn)) return;

    const targetPage = parseInt(btn.dataset.page, 10);
    if (!isNaN(targetPage) && targetPage >= 1 && targetPage <= state.totalPages && targetPage !== state.currentPage) {
      state.currentPage = targetPage;
      render();
      if (typeof onPageChange === 'function') {
        onPageChange(targetPage);
      }
    }
  }

  // Remove previous listeners if already attached
  if (el._paginationClickHandler) {
    el.removeEventListener('click', el._paginationClickHandler);
  }
  el._paginationClickHandler = handleClick;
  el.addEventListener('click', handleClick);

  // Initial render
  render();

  return {
    setPage(page) {
      state.currentPage = Math.max(1, Math.min(page, state.totalPages));
      render();
    },
    update(newOptions = {}) {
      if (newOptions.totalPages !== undefined) state.totalPages = Math.max(1, newOptions.totalPages);
      if (newOptions.totalItems !== undefined) state.totalItems = newOptions.totalItems;
      if (newOptions.pageSize !== undefined) state.pageSize = newOptions.pageSize;
      if (state.totalItems !== undefined && state.pageSize !== undefined && state.pageSize > 0) {
        state.totalPages = Math.max(1, Math.ceil(state.totalItems / state.pageSize));
      }
      if (newOptions.currentPage !== undefined) {
        state.currentPage = Math.max(1, Math.min(newOptions.currentPage, state.totalPages));
      } else {
        state.currentPage = Math.max(1, Math.min(state.currentPage, state.totalPages));
      }
      render();
    },
    destroy() {
      if (el._paginationClickHandler) {
        el.removeEventListener('click', el._paginationClickHandler);
        delete el._paginationClickHandler;
      }
      el.innerHTML = '';
    }
  };
}
