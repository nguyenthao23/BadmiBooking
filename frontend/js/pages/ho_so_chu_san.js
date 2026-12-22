/*
 * =========================================================================
 * BadmiBook - Quản lý Hồ sơ & Tài liệu Pháp lý Chủ sân
 * =========================================================================
 * Module này đã được hợp nhất trực tiếp vào Trang Quản lý Chủ Sân:
 * -> trang_chu_san.html (Tab: Cài đặt hệ thống & Hồ sơ pháp lý)
 *
 * Mọi thao tác tải lên giấy phép kinh doanh, xem trạng thái phê duyệt cơ sở
 * và gửi duyệt hồ sơ lên Quản trị viên hiện được thực hiện tập trung tại đó.
 * =========================================================================
 */

// Tự động chuyển hướng mượt mà sang tab Cài đặt & Hồ sơ pháp lý trong trang chủ sân
(function redirectCleanly() {
  const targetUrl = 'trang_chu_san.html?tab=cai-dat-he-thong';
  if (typeof window !== 'undefined' && window.location) {
    window.location.replace(targetUrl);
  }
})();
