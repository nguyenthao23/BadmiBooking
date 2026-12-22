# BadmiBooking — Nền Tảng Đặt Sân Cầu Lông Trực Tuyến

BadmiBooking là nền tảng trực tuyến kết nối người chơi cầu lông với các chủ sân thể thao tại Đà Nẵng. Hệ thống hỗ trợ tìm kiếm sân, đặt lịch theo khung giờ thực tế, thanh toán trực tuyến qua VNPay, quản lý cơ sở vật chất, duyệt lịch đặt, thống kê doanh thu và ghép trận giao lưu.

---

## Kiến Trúc Hệ Thống & Công Nghệ

```mermaid
graph TD
    Client["Frontend (HTML5 / Vanilla JS ES6+ / CSS Design System)<br>Port: 5500"]
    API["Backend (ASP.NET Core 8 Web API)<br>Port: 5000"]
    DB[(Microsoft SQL Server<br>Database: BadmiBook)]

    Client -->|HTTP / RESTful API + Bearer JWT| API
    API -->|EF Core 8 / ADO.NET + Stored Procedures| DB
```

- **Backend**:
  - ASP.NET Core 8 Web API (C# 12).
  - Entity Framework Core 8 kết hợp Stored Procedures (`usp_*`) cho các luồng giao dịch quan trọng (chống trùng lịch, khóa slot, tính tiền, thanh toán, ghép sân).
  - Xác thực & phân quyền: ASP.NET Core Identity PasswordHasher, JWT Bearer Tokens, Google Sign-In, phân quyền theo vai trò (`KHACH_HANG`, `CHU_SAN`, `ADMIN`).
  - Tích hợp Swagger / OpenAPI UI và cổng thanh toán VNPay Sandbox.
- **Frontend**:
  - HTML5, CSS3 (Design System tách module) và Vanilla JavaScript ES Modules.
- **Database**:
  - Microsoft SQL Server (2016 SP1 trở lên, khuyến nghị SQL Server 2019/2022 hoặc SQL Server Express/Docker).
  - 24 bảng nghiệp vụ chuẩn, chỉ mục, 6 triggers và 51 stored procedures.

---

## Cấu Trúc Thư Mục Dự Án

```text
badmi-booking/
├── backend/                      # Mã nguồn Backend (.NET 8 Web API)
│   ├── App_Data/                 # Tài liệu pháp lý mẫu phục vụ seed dữ liệu
│   ├── Controllers/              # API Controllers (Auth, PublicData, Bookings, Payments, Matches, Owner, Admin...)
│   ├── Data/                     # AppDbContext, UnitOfWork, Entity Configurations
│   ├── Domain/                   # Domain Entities, Enums & Pricing Logic
│   ├── Dtos/                     # Request & Response DTOs
│   ├── Exceptions/               # Custom Application Exceptions
│   ├── Infrastructure/           # JWT, PasswordHasher, Clock, CurrentUser, Background Service, Email
│   ├── Middleware/               # GlobalExceptionHandler
│   ├── Options/                  # Strongly-typed Options (JWT, VNPay, Google, BootstrapAdmin)
│   ├── Properties/               # launchSettings.json
│   ├── Repositories/             # Repositories & Interfaces
│   ├── Services/                 # Business Logic Layer & VNPay Gateway
│   ├── wwwroot/uploads/venues/   # Ảnh sân được phục vụ tĩnh qua /uploads/venues/...
│   ├── appsettings.json          # Cấu hình mặc định
│   ├── appsettings.Development.json
│   ├── BadmiBooking.Api.csproj
│   ├── Program.cs                # Entrypoint & DI Configuration
│   └── Run-BadmiBook.ps1         # Script restore, build và chạy nhanh backend
├── database/                     # Script cơ sở dữ liệu SQL Server
│   ├── 01_schema_master.sql      # Master DDL: 24 bảng, chỉ mục, 6 triggers, 51 stored procedures
│   ├── 02_seed_master.sql        # Dữ liệu mẫu: 15 phường/xã, 22 cơ sở sân, sân con, lịch đặt, ghép sân
│   └── 03_create_admin_account.sql # Tạo hoặc cấp quyền tài khoản Quản trị viên
├── frontend/                     # Mã nguồn Giao diện người dùng
│   ├── assets/images/            # Banner, logo, avatar, ảnh đăng nhập
│   ├── css/                      # Design System (tokens, base, layout, components, pages)
│   ├── js/                       # ES Modules (services, components, utils, pages)
│   ├── pages/                    # Các trang HTML chức năng
│   └── index.html                # Trang điều hướng gốc vào pages/trang_chu.html
├── docker-compose.yml            # Khởi chạy SQL Server 2022 bằng Docker (tùy chọn)
├── .gitignore
└── README.md
```

---

## Hướng Dẫn Cài Đặt & Khởi Chạy

### 1. Yêu Cầu Môi Trường
- **.NET SDK**: Phiên bản `8.0` trở lên (`dotnet --version`).
- **SQL Server**: SQL Server Express (`localhost\SQLEXPRESS`), LocalDB hoặc Docker (`docker-compose.yml`).
- **Web Server tĩnh** cho frontend: Node.js (`npx http-server`) hoặc extension Live Server trong VS Code.

---

### 2. Thiết Lập Cơ Sở Dữ Liệu (SQL Server)

> **Tùy chọn Docker**: Nếu dùng Docker, chạy `docker compose up -d` tại thư mục gốc để khởi động container SQL Server 2022 (cổng `1433`). Khi dùng Docker, cập nhật connection string tương ứng cho backend.

Chạy tuần tự 3 script SQL bằng `sqlcmd` hoặc SQL Server Management Studio (SSMS):

```powershell
# 1. Tạo database BadmiBook cùng toàn bộ 24 bảng, chỉ mục, 6 triggers và 51 stored procedures
sqlcmd -S "localhost\SQLEXPRESS" -d master -C -l 60 -i "database\01_schema_master.sql" -b

# 2. Nạp dữ liệu mẫu (15 phường/xã, 22 cơ sở sân, sân con, tài khoản mẫu, lịch đặt, ghép sân)
sqlcmd -S "localhost\SQLEXPRESS" -d BadmiBook -C -l 60 -i "database\02_seed_master.sql" -b

# 3. Tạo hoặc cấp quyền tài khoản Quản trị viên (admin@gmail.com)
sqlcmd -S "localhost\SQLEXPRESS" -d BadmiBook -C -l 60 -i "database\03_create_admin_account.sql" -b
```

#### Danh mục 24 bảng nghiệp vụ chính
1. **Người dùng & Phân quyền**: `TAI_KHOAN`, `AspNetRoles`, `AspNetUserRoles`, `AspNetUserTokens`
2. **Khu vực & Cơ sở sân**: `KHU_VUC`, `CO_SO_SAN`, `GIO_HOAT_DONG`, `YEU_THICH_CO_SO`
3. **Sân & Khung giờ**: `SAN`, `KHUNG_GIO_KHOA`
4. **Đặt lịch & Lịch sử**: `LICH_DAT`, `LICH_SU_TRANG_THAI_DAT`
5. **Thanh toán trực tuyến (VNPay)**: `THANH_TOAN`, `THANH_TOAN_SU_KIEN`
6. **Ghép sân & Phân bổ chi phí**: `PHIEN_GHEP_SAN`, `THAM_GIA_GHEP_SAN`, `PHAN_BO_THANH_TOAN_GHEP_SAN`
7. **Đánh giá & Hồ sơ pháp lý**: `DANH_GIA`, `HO_SO_CO_SO`, `LICH_SU_DUYET_CO_SO`
8. **Hệ thống & Giám sát**: `THONG_BAO`, `NHAT_KY_HE_THONG`, `NHAT_KY_QUAN_TRI`, `PHIEN_BAN_CSDL`

#### Ghi chú thiết kế CSDL
- Ảnh đại diện cơ sở lưu trực tiếp tại cột `HinhAnh` của `CO_SO_SAN` (đường dẫn tĩnh `/uploads/venues/...`).
- Luồng đăng ký tham gia ghép sân được quản lý tập trung tại `THAM_GIA_GHEP_SAN` (`CHO_DUYET`, `DA_DUYET`, `TU_CHOI`, `DA_HUY`).
- Thanh toán sử dụng cổng VNPay trực tuyến; khi lịch đặt bị hủy, trạng thái thanh toán được cập nhật thành `DA_HUY`.
- `LICH_DAT` dùng `MaDat` (`BIGINT IDENTITY`) làm khóa chính và `MaDatCode` (định dạng `BB-yyyyMMdd-XXXXXX`) sinh tự động bởi trigger để hiển thị/đối soát.

---

### 3. Cấu Hình & Khởi Chạy Backend

Mở PowerShell tại thư mục `backend` (nơi chứa `BadmiBooking.Api.csproj`):

```powershell

# Restore, build và chạy
dotnet restore .\BadmiBooking.Api.csproj
dotnet build .\BadmiBooking.Api.csproj --no-restore
dotnet run --project .\BadmiBooking.Api.csproj --launch-profile BadmiBooking.Api
```

Hoặc dùng script có sẵn trong thư mục `backend`:

```powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
.\Run-BadmiBook.ps1
```

Backend mặc định lắng nghe tại `http://localhost:5000`:
- **Swagger UI**: `http://localhost:5000/swagger`
- **Health Check**: `http://localhost:5000/api/health`
- **Database Health Check**: `http://localhost:5000/api/health/db`
- **Readiness Check**: `http://localhost:5000/api/health/ready`

Thứ tự ưu tiên cấu hình: biến môi trường > User Secrets (`Development`) > `appsettings.Development.json` > `appsettings.json`.

---

### 4. Khởi Chạy Frontend

Mở terminal mới tại thư mục gốc của dự án và chạy máy chủ tĩnh phục vụ thư mục `frontend` ở cổng `5500`:

```powershell
npx http-server frontend -p 5500 -c-1 --cors
```

*(Hoặc mở thư mục `frontend` bằng VS Code và chạy extension **Live Server**).*

Truy cập:
- `http://localhost:5500/` hoặc `http://localhost:5500/pages/trang_chu.html`

> **Lưu ý VNPay Return URL**: Trong `backend/appsettings.json`, `Vnpay:FrontendReturnUrl` đang trỏ tới `http://127.0.0.1:5500/frontend/pages/vnpay_return.html`. Hãy điều chỉnh lại nếu bạn serve trực tiếp từ thư mục gốc `frontend/` (`/pages/vnpay_return.html`).

---

## Tài Khoản Mẫu Sau Khi Seed

| Vai trò | Email | Mật khẩu | Nguồn tạo | Ghi chú |
|:---|:---|:---|:---|:---|
| **Khách hàng** (`KHACH_HANG`) | `khachhang.mau@gmail.com` | `Password123@` | `database/02_seed_master.sql` | `EmailConfirmed = 1` · Tìm kiếm sân, đặt lịch, thanh toán, ghép sân, đánh giá |
| **Chủ sân** (`CHU_SAN`) | `chusan.mau@gmail.com` | `Password123@` | `database/02_seed_master.sql` | `EmailConfirmed = 1` · Quản lý 22 cơ sở mẫu, ma trận lịch, duyệt đơn, bảng giá, doanh thu |
| **Quản trị viên** (`ADMIN`) | `admin@gmail.com` | `12345678` | `database/02_seed_master.sql` / `database/03_create_admin_account.sql` | `EmailConfirmed = 1` · KPI toàn sàn, duyệt hồ sơ pháp lý cơ sở, quản lý người dùng |

> **Lưu ý về xác thực Gmail / OTP**: Các tài khoản mẫu trên đã đúng định dạng `@gmail.com` và được đánh dấu `EmailConfirmed = 1` để đăng nhập trực tiếp bằng email + mật khẩu. Tuy nhiên, đây là địa chỉ Gmail giả lập (không phải hộp thư thật) nên không thể nhận mã OTP thật cho luồng **Quên mật khẩu** hoặc dùng cho **Đăng nhập Google** — khi kiểm thử các luồng đó, hãy tự đăng ký bằng một Gmail thật trên trang `pages/dang_nhap.html`.

---

## Luồng Nghiệp Vụ Chính

1. **Khách hàng (`KHACH_HANG`)**:
   - Duyệt danh sách sân (`pages/danh_sach_san.html`) → xem chi tiết (`pages/chi_tiet_san.html`).
   - Chọn ngày, khung giờ và sân con (`pages/dat_lich.html`) → xác nhận & thanh toán (`pages/xac_nhan_thanh_toan.html`, `pages/vnpay_return.html`, `pages/dat_lich_thanh_cong.html`).
   - Quản lý lịch đặt (`pages/lich_dat_cua_toi.html`) và tham gia/tạo phòng ghép sân (`pages/ghep_san.html`).
2. **Chủ sân (`CHU_SAN`)**:
   - Quản trị cơ sở, ma trận lịch theo ngày, duyệt/từ chối phiếu đặt, khóa khung giờ, cấu hình bảng giá, hồ sơ pháp lý và báo cáo doanh thu tại `pages/trang_chu_san.html`.
   - *(Đường dẫn cũ `pages/ho_so_chu_san.html` tự động chuyển hướng sang `trang_chu_san.html?tab=cai-dat-he-thong`.)*
3. **Quản trị viên (`ADMIN`)**:
   - Xem KPI toàn sàn, duyệt hồ sơ pháp lý cơ sở mới và quản lý người dùng tại `pages/trang_admin.html` và `pages/duyet_tai_lieu.html`.

---

## Nhóm API Chính

Xem chi tiết toàn bộ request/response và thử gọi trực tiếp trên **Swagger UI** (`http://localhost:5000/swagger`):
- **Auth & Users**: Đăng ký, đăng nhập, Google login, làm mới token, hồ sơ cá nhân, đổi/khôi phục mật khẩu.
- **Public Data**: Khu vực, danh sách/chi tiết sân, lịch khả dụng, đánh giá.
- **Bookings & Payments**: Tạo/xem/hủy lịch đặt, khởi tạo và xử lý callback thanh toán VNPay.
- **Matches**: Tạo/tìm phòng ghép sân, gửi/duyệt yêu cầu tham gia, phân bổ thanh toán.
- **Owner & Onboarding**: Ma trận lịch, duyệt đơn, khóa slot, quản lý sân con, bảng giá, doanh thu, hồ sơ cơ sở.
- **Admin & Venue Documents**: Thống kê hệ thống, duyệt cơ sở, quản lý tài khoản, tải/duyệt tài liệu pháp lý.
- **Notifications, Favorites & Health**: Thông báo, sân yêu thích, kiểm tra sức khỏe API/CSDL.

---

## Lưu Ý Kỹ Thuật

1. **Cấu hình Base URL API phía Frontend**: Mặc định là `http://localhost:5000`. Có thể ghi đè qua `window.BADMI_API_BASE` hoặc `localStorage.getItem('badmi_api_base')` (xử lý tại `frontend/js/services/auth.js`).
2. **Định dạng ngày giờ**: Backend/SQL lưu theo chuẩn ISO 8601 (`YYYY-MM-DD`), Frontend định dạng hiển thị tiếng Việt (`DD/MM/YYYY`, `HH:mm`).
