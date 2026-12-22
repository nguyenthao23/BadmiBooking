USE BadmiBook;
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
SET NOCOUNT ON;
GO

/* ============================================================
   DU LIEU MAU BADMI BOOKING - 15 PHUONG/XA, 22 CO SO SAN
   ============================================================ */

/* 1. DANH MUC 15 PHUONG, XA MOI */
DECLARE @KhuVucMoi TABLE
(
    TenKhuVuc NVARCHAR(100) PRIMARY KEY
);

INSERT INTO @KhuVucMoi (TenKhuVuc)
VALUES
    (N'Phường Hải Châu'),
    (N'Phường Hòa Cường'),
    (N'Phường Thanh Khê'),
    (N'Phường An Khê'),
    (N'Phường An Hải'),
    (N'Phường Sơn Trà'),
    (N'Phường Ngũ Hành Sơn'),
    (N'Phường Hòa Khánh'),
    (N'Phường Liên Chiểu'),
    (N'Phường Hải Vân'),
    (N'Phường Cẩm Lệ'),
    (N'Phường Hòa Xuân'),
    (N'Xã Hòa Vang'),
    (N'Xã Hòa Tiến'),
    (N'Xã Bà Nà');

INSERT INTO dbo.KHU_VUC (TenKhuVuc, TrangThai)
SELECT kvm.TenKhuVuc, 1
FROM @KhuVucMoi AS kvm
WHERE NOT EXISTS
(
    SELECT 1
    FROM dbo.KHU_VUC AS kv
    WHERE kv.TenKhuVuc = kvm.TenKhuVuc
);
GO

/* 2. DAM BAO CO TAI KHOAN CHU SAN VA KHACH HANG MAU (DUNG DUOI @gmail.com & EmailConfirmed = 1) */
DECLARE @ChuSanRoleId INT = (SELECT TOP 1 Id FROM dbo.AspNetRoles WHERE NormalizedName = 'CHU_SAN');
DECLARE @ChuSanId INT = (SELECT TOP 1 MaTK FROM dbo.TAI_KHOAN WHERE Email = 'chusan.mau@gmail.com');

-- Nang cap tai khoan mau cu (chusan.mau@badmibooking.com) neu co de giu nguyen lien ket 22 co so san
IF @ChuSanId IS NULL AND EXISTS (SELECT 1 FROM dbo.TAI_KHOAN WHERE Email = 'chusan.mau@badmibooking.com')
BEGIN
    UPDATE dbo.TAI_KHOAN
    SET Email = 'chusan.mau@gmail.com',
        MatKhau = 'AQAAAAIAAYagAAAAEKLzVblZfRxv5B447aUgolnqXrAs1vV75/fv2lGh6wfxxYQeq8DWNZPVZiLZ7VhKeg==', -- hash cua 'Password123@'
        VaiTro = 'CHU_SAN',
        TrangThai = 'HOAT_DONG',
        UserName = 'chusan.mau@gmail.com',
        NormalizedUserName = 'CHUSAN.MAU@GMAIL.COM',
        NormalizedEmail = 'CHUSAN.MAU@GMAIL.COM',
        EmailConfirmed = 1,
        LockoutEnabled = 1,
        LockoutEnd = NULL,
        AccessFailedCount = 0,
        SecurityStamp = CONVERT(NVARCHAR(36), NEWID()),
        ConcurrencyStamp = CONVERT(NVARCHAR(36), NEWID())
    WHERE Email = 'chusan.mau@badmibooking.com';

    SET @ChuSanId = (SELECT TOP 1 MaTK FROM dbo.TAI_KHOAN WHERE Email = 'chusan.mau@gmail.com');
END;

IF @ChuSanId IS NULL
BEGIN
    -- Mat khau mac dinh: Password123@
    INSERT INTO dbo.TAI_KHOAN
    (
        HoTen, Email, MatKhau, SoDienThoai, VaiTro, TrangThai,
        UserName, NormalizedUserName, NormalizedEmail,
        EmailConfirmed, PhoneNumberConfirmed, TwoFactorEnabled,
        LockoutEnabled, AccessFailedCount, SecurityStamp, ConcurrencyStamp, NgayTao
    )
    VALUES
    (
        N'Chủ Sân Mẫu', 'chusan.mau@gmail.com',
        'AQAAAAIAAYagAAAAEKLzVblZfRxv5B447aUgolnqXrAs1vV75/fv2lGh6wfxxYQeq8DWNZPVZiLZ7VhKeg==', '0905111222', 'CHU_SAN', 'HOAT_DONG',
        'chusan.mau@gmail.com', 'CHUSAN.MAU@GMAIL.COM', 'CHUSAN.MAU@GMAIL.COM',
        1, 0, 0,
        1, 0, CONVERT(NVARCHAR(36), NEWID()), CONVERT(NVARCHAR(36), NEWID()), SYSUTCDATETIME()
    );

    SET @ChuSanId = SCOPE_IDENTITY();
END
ELSE
BEGIN
    UPDATE dbo.TAI_KHOAN
    SET MatKhau = 'AQAAAAIAAYagAAAAEKLzVblZfRxv5B447aUgolnqXrAs1vV75/fv2lGh6wfxxYQeq8DWNZPVZiLZ7VhKeg==', -- hash cua 'Password123@'
        VaiTro = 'CHU_SAN',
        TrangThai = 'HOAT_DONG',
        UserName = 'chusan.mau@gmail.com',
        NormalizedUserName = 'CHUSAN.MAU@GMAIL.COM',
        NormalizedEmail = 'CHUSAN.MAU@GMAIL.COM',
        EmailConfirmed = 1,
        LockoutEnabled = 1,
        LockoutEnd = NULL,
        AccessFailedCount = 0,
        SecurityStamp = COALESCE(NULLIF(SecurityStamp, ''), CONVERT(NVARCHAR(36), NEWID())),
        ConcurrencyStamp = COALESCE(NULLIF(ConcurrencyStamp, ''), CONVERT(NVARCHAR(36), NEWID()))
    WHERE MaTK = @ChuSanId;
END;

IF @ChuSanRoleId IS NOT NULL
   AND NOT EXISTS
   (
       SELECT 1
       FROM dbo.AspNetUserRoles
       WHERE UserId = @ChuSanId AND RoleId = @ChuSanRoleId
   )
BEGIN
    INSERT INTO dbo.AspNetUserRoles (UserId, RoleId)
    VALUES (@ChuSanId, @ChuSanRoleId);
END;

-- Repair role mappings and username metadata for every seeded/existing owner account.
IF @ChuSanRoleId IS NOT NULL
BEGIN
    UPDATE dbo.TAI_KHOAN
    SET UserName = COALESCE(NULLIF(UserName, ''), Email),
        NormalizedUserName = COALESCE(NULLIF(NormalizedUserName, ''), UPPER(Email)),
        NormalizedEmail = COALESCE(NULLIF(NormalizedEmail, ''), UPPER(Email))
    WHERE VaiTro = 'CHU_SAN';

    INSERT INTO dbo.AspNetUserRoles (UserId, RoleId)
    SELECT tk.MaTK, @ChuSanRoleId
    FROM dbo.TAI_KHOAN tk
    WHERE tk.VaiTro = 'CHU_SAN'
      AND NOT EXISTS (SELECT 1 FROM dbo.AspNetUserRoles ur WHERE ur.UserId = tk.MaTK AND ur.RoleId = @ChuSanRoleId);
END;

DECLARE @KhachRoleId INT = (SELECT TOP 1 Id FROM dbo.AspNetRoles WHERE NormalizedName = 'KHACH_HANG');
DECLARE @KhachHangId INT = (SELECT TOP 1 MaTK FROM dbo.TAI_KHOAN WHERE Email = 'khachhang.mau@gmail.com');

-- Nang cap tai khoan mau cu (khachhang.mau@badmibooking.com) neu co de giu nguyen lien ket lich dat va danh gia
IF @KhachHangId IS NULL AND EXISTS (SELECT 1 FROM dbo.TAI_KHOAN WHERE Email = 'khachhang.mau@badmibooking.com')
BEGIN
    UPDATE dbo.TAI_KHOAN
    SET Email = 'khachhang.mau@gmail.com',
        MatKhau = 'AQAAAAIAAYagAAAAEKLzVblZfRxv5B447aUgolnqXrAs1vV75/fv2lGh6wfxxYQeq8DWNZPVZiLZ7VhKeg==', -- hash cua 'Password123@'
        VaiTro = 'KHACH_HANG',
        TrangThai = 'HOAT_DONG',
        UserName = 'khachhang.mau@gmail.com',
        NormalizedUserName = 'KHACHHANG.MAU@GMAIL.COM',
        NormalizedEmail = 'KHACHHANG.MAU@GMAIL.COM',
        EmailConfirmed = 1,
        LockoutEnabled = 1,
        LockoutEnd = NULL,
        AccessFailedCount = 0,
        SecurityStamp = CONVERT(NVARCHAR(36), NEWID()),
        ConcurrencyStamp = CONVERT(NVARCHAR(36), NEWID())
    WHERE Email = 'khachhang.mau@badmibooking.com';

    SET @KhachHangId = (SELECT TOP 1 MaTK FROM dbo.TAI_KHOAN WHERE Email = 'khachhang.mau@gmail.com');
END;

IF @KhachHangId IS NULL
BEGIN
    -- Mat khau mac dinh: Password123@
    INSERT INTO dbo.TAI_KHOAN
    (
        HoTen, Email, MatKhau, SoDienThoai, VaiTro, TrangThai,
        UserName, NormalizedUserName, NormalizedEmail,
        EmailConfirmed, PhoneNumberConfirmed, TwoFactorEnabled,
        LockoutEnabled, AccessFailedCount, SecurityStamp, ConcurrencyStamp, NgayTao
    )
    VALUES
    (
        N'Khách Hàng Mẫu', 'khachhang.mau@gmail.com',
        'AQAAAAIAAYagAAAAEKLzVblZfRxv5B447aUgolnqXrAs1vV75/fv2lGh6wfxxYQeq8DWNZPVZiLZ7VhKeg==', '0905333444', 'KHACH_HANG', 'HOAT_DONG',
        'khachhang.mau@gmail.com', 'KHACHHANG.MAU@GMAIL.COM', 'KHACHHANG.MAU@GMAIL.COM',
        1, 0, 0,
        1, 0, CONVERT(NVARCHAR(36), NEWID()), CONVERT(NVARCHAR(36), NEWID()), SYSUTCDATETIME()
    );

    SET @KhachHangId = SCOPE_IDENTITY();
END
ELSE
BEGIN
    UPDATE dbo.TAI_KHOAN
    SET MatKhau = 'AQAAAAIAAYagAAAAEKLzVblZfRxv5B447aUgolnqXrAs1vV75/fv2lGh6wfxxYQeq8DWNZPVZiLZ7VhKeg==', -- hash cua 'Password123@'
        VaiTro = 'KHACH_HANG',
        TrangThai = 'HOAT_DONG',
        UserName = 'khachhang.mau@gmail.com',
        NormalizedUserName = 'KHACHHANG.MAU@GMAIL.COM',
        NormalizedEmail = 'KHACHHANG.MAU@GMAIL.COM',
        EmailConfirmed = 1,
        LockoutEnabled = 1,
        LockoutEnd = NULL,
        AccessFailedCount = 0,
        SecurityStamp = COALESCE(NULLIF(SecurityStamp, ''), CONVERT(NVARCHAR(36), NEWID())),
        ConcurrencyStamp = COALESCE(NULLIF(ConcurrencyStamp, ''), CONVERT(NVARCHAR(36), NEWID()))
    WHERE MaTK = @KhachHangId;
END;

IF @KhachRoleId IS NOT NULL
   AND NOT EXISTS
   (
       SELECT 1
       FROM dbo.AspNetUserRoles
       WHERE UserId = @KhachHangId AND RoleId = @KhachRoleId
   )
BEGIN
    INSERT INTO dbo.AspNetUserRoles (UserId, RoleId)
    VALUES (@KhachHangId, @KhachRoleId);
END;

/* 2.1. DAM BAO CO TAI KHOAN ADMIN (DUNG DUOI @gmail.com & DONG BO VOI 03_create_admin_account.sql) */
DECLARE @AdminRoleId INT = (SELECT TOP 1 Id FROM dbo.AspNetRoles WHERE NormalizedName = 'ADMIN');
IF @AdminRoleId IS NULL
BEGIN
    INSERT INTO dbo.AspNetRoles (Name, NormalizedName, ConcurrencyStamp)
    VALUES ('ADMIN', 'ADMIN', NEWID());
    SET @AdminRoleId = SCOPE_IDENTITY();
END;

IF NOT EXISTS (SELECT 1 FROM dbo.TAI_KHOAN WHERE Email = 'admin@gmail.com')
BEGIN
    -- Mat khau mac dinh: 12345678
    INSERT INTO dbo.TAI_KHOAN
    (
        HoTen, Email, MatKhau, SoDienThoai, VaiTro, TrangThai,
        UserName, NormalizedUserName, NormalizedEmail,
        SecurityStamp, ConcurrencyStamp, NgayTao, EmailConfirmed,
        PhoneNumberConfirmed, TwoFactorEnabled, LockoutEnabled, AccessFailedCount
    )
    VALUES
    (
        N'Quản Trị Viên Hệ Thống', 'admin@gmail.com',
        'AQAAAAIAAYagAAAAELtEDyt7vVilkcbMR/tDgbLUC4qAX10fE85kUTZWzWQwdOi/glVErSHwzeQFu+KFZg==', '0905000002', 'ADMIN', 'HOAT_DONG',
        'admin@gmail.com', 'ADMIN@GMAIL.COM',
        'ADMIN@GMAIL.COM', CONVERT(NVARCHAR(36), NEWID()), CONVERT(NVARCHAR(36), NEWID()), SYSUTCDATETIME(), 1,
        1, 0, 1, 0
    );
END
ELSE
BEGIN
    UPDATE dbo.TAI_KHOAN
    SET MatKhau = 'AQAAAAIAAYagAAAAELtEDyt7vVilkcbMR/tDgbLUC4qAX10fE85kUTZWzWQwdOi/glVErSHwzeQFu+KFZg==', -- hash cua '12345678'
        VaiTro = 'ADMIN',
        TrangThai = 'HOAT_DONG',
        UserName = 'admin@gmail.com',
        NormalizedUserName = 'ADMIN@GMAIL.COM',
        NormalizedEmail = 'ADMIN@GMAIL.COM',
        EmailConfirmed = 1,
        LockoutEnabled = 1,
        LockoutEnd = NULL,
        AccessFailedCount = 0,
        SecurityStamp = COALESCE(NULLIF(SecurityStamp, ''), CONVERT(NVARCHAR(36), NEWID())),
        ConcurrencyStamp = COALESCE(NULLIF(ConcurrencyStamp, ''), CONVERT(NVARCHAR(36), NEWID()))
    WHERE Email = 'admin@gmail.com';
END;

-- Gan quyen ADMIN trong AspNetUserRoles cho tat ca tai khoan co vai tro ADMIN
INSERT INTO dbo.AspNetUserRoles (UserId, RoleId)
SELECT u.MaTK, @AdminRoleId
FROM dbo.TAI_KHOAN u
WHERE u.VaiTro = 'ADMIN'
  AND NOT EXISTS (
      SELECT 1 FROM dbo.AspNetUserRoles ur
      WHERE ur.UserId = u.MaTK AND ur.RoleId = @AdminRoleId
  );
GO

-- Dọn dẹp để đảm bảo mỗi tài khoản chỉ mang đúng 1 role duy nhất tương ứng với VaiTro
DELETE ur
FROM dbo.AspNetUserRoles ur
INNER JOIN dbo.TAI_KHOAN tk ON tk.MaTK = ur.UserId
INNER JOIN dbo.AspNetRoles r ON r.Id = ur.RoleId
WHERE r.NormalizedName <> UPPER(tk.VaiTro);
GO

/* 3. KHAI BAO 22 CO SO, GIO HOAT DONG, SO SAN VA BANG GIA RIENG */
DECLARE @ChuSanId INT = COALESCE(
    (SELECT TOP 1 MaTK FROM dbo.TAI_KHOAN WHERE Email = 'chusan.mau@gmail.com'),
    (SELECT TOP 1 MaTK FROM dbo.TAI_KHOAN WHERE VaiTro = 'CHU_SAN' ORDER BY MaTK)
);

DECLARE @CoSoMau TABLE
(
    TenCoSo NVARCHAR(200) PRIMARY KEY,
    DiaChiChiTiet NVARCHAR(500) NOT NULL,
    SoDienThoai VARCHAR(20) NOT NULL,
    MoTa NVARCHAR(1000) NOT NULL,
    HinhAnh NVARCHAR(1000) NOT NULL,
    TenKhuVuc NVARCHAR(100) NOT NULL,
    GioMo TIME(0) NOT NULL,
    GioDong TIME(0) NOT NULL,
    SoLuongSan INT NOT NULL,
    SoLuongSanVIP INT NOT NULL,
    GiaNgayVIP INT NOT NULL,
    GiaToiVIP INT NOT NULL,
    GiaNgayThuong INT NOT NULL,
    GiaToiThuong INT NOT NULL
);

INSERT INTO @CoSoMau
(
    TenCoSo, DiaChiChiTiet, SoDienThoai, MoTa, HinhAnh,
    TenKhuVuc, GioMo, GioDong, SoLuongSan, SoLuongSanVIP,
    GiaNgayVIP, GiaToiVIP, GiaNgayThuong, GiaToiThuong
)
VALUES

(N'CLB Cầu Lông Chi Lăng',
 N'Đường Hùng Vương, Phường Hải Châu, Thành phố Đà Nẵng',
 '0905123456',
 N'Khu vực trung tâm phường Hải Châu, thảm sân chống trơn trượt, máy bán nước tự động và khu nghỉ chờ máy lạnh.',
 N'/uploads/venues/venue_card_1.jpg',
 N'Phường Hải Châu', '05:00', '23:00', 6, 2, 90000, 140000, 70000, 105000),
(N'Sân Cầu Lông Quân Đội',
 N'07 Duy Tân, Phường Hòa Cường, Thành phố Đà Nẵng',
 '0905234567',
 N'Cụm sân Quân Đội tại phường Hòa Cường, trần cao thoáng mát, đèn LED chống chói.',
 N'/uploads/venues/venue_card_2.jpg',
 N'Phường Hòa Cường', '06:00', '23:59:59', 8, 2, 90000, 135000, 65000, 95000),
(N'Sân Cầu Lông Tuyên Sơn',
 N'Đường 2/9, Phường Hòa Cường, Thành phố Đà Nẵng',
 '0905345678',
 N'Trung tâm thể thao Tuyên Sơn thuộc khu vực phường Hòa Cường, có 12 sân rộng rãi và căn tin phục vụ người chơi.',
 N'/uploads/venues/venue_card_3.jpg',
 N'Phường Hòa Cường', '05:00', '22:00', 12, 3, 100000, 150000, 75000, 110000),
(N'Sân Cầu Lông Hòa Xuân',
 N'Khu đô thị sinh thái Hòa Xuân, Phường Hòa Xuân, Thành phố Đà Nẵng',
 '0905456789',
 N'Cụm sân hiện đại tại phường Hòa Xuân, không gian yên tĩnh, bãi giữ xe ô tô rộng rãi.',
 N'/uploads/venues/venue_card_4.jpg',
 N'Phường Hòa Xuân', '06:00', '23:00', 6, 2, 90000, 135000, 70000, 100000),
(N'Sân Cầu Lông Kỳ Đồng',
 N'32 Kỳ Đồng, Phường Thanh Khê, Thành phố Đà Nẵng',
 '0905789333',
 N'Cụm sân tại phường Thanh Khê, mở cửa từ sáng sớm đến tối muộn, phục vụ cộng đồng người chơi cầu lông.',
 N'/uploads/venues/venue_card_5.jpg',
 N'Phường Thanh Khê', '05:00', '23:00', 6, 2, 85000, 125000, 65000, 95000),
(N'CLB Cầu Lông Điện Biên Phủ',
 N'450 Điện Biên Phủ, Phường Thanh Khê, Thành phố Đà Nẵng',
 '0905567890',
 N'Mặt tiền Điện Biên Phủ dễ tìm, mặt thảm êm ái, phù hợp tập luyện thường xuyên.',
 N'/uploads/venues/venue_card_6.jpg',
 N'Phường Thanh Khê', '05:00', '22:00', 4, 1, 80000, 120000, 60000, 90000),
(N'CLB Cầu Lông Sông Hàn',
 N'Đường Trần Hưng Đạo, Phường An Hải, Thành phố Đà Nẵng',
 '0905678901',
 N'Cụm sân gần sông Hàn, không gian thoáng mát, phù hợp giao lưu và tập luyện.',
 N'/uploads/venues/venue_card_7.jpg',
 N'Phường An Hải', '06:00', '23:59:59', 7, 2, 95000, 145000, 75000, 110000),
(N'Sân Cầu Lông Biển Mỹ Khê',
 N'Võ Nguyên Giáp, Phường An Hải, Thành phố Đà Nẵng',
 '0905789012',
 N'Gần bãi biển Mỹ Khê, cụm sân khang trang, có dịch vụ đan vợt và cho thuê dụng cụ.',
 N'/uploads/venues/anh_san_cau9.jpg',
 N'Phường An Hải', '05:00', '23:00', 8, 2, 100000, 150000, 80000, 120000),
(N'Sân Cầu Lông Lâm Gia',
 N'17 Bàu Năng 11, Phường Hòa Khánh, Thành phố Đà Nẵng',
 '0981647647',
 N'Cơ sở cầu lông Lâm Gia tại phường Hòa Khánh, phục vụ nhu cầu tập luyện và đặt sân trong khu vực.',
 N'/uploads/venues/anh_san_cau10.jpg',
 N'Phường Hòa Khánh', '05:00', '23:00', 6, 2, 90000, 135000, 70000, 105000),
(N'Sân Cầu Lông Win Win Badminton',
 N'642 Tôn Đức Thắng, Phường Liên Chiểu, Thành phố Đà Nẵng',
 '0927990909',
 N'Cơ sở Win Win Badminton trên đường Tôn Đức Thắng, phục vụ nhu cầu tập luyện và đặt sân cầu lông.',
 N'/uploads/venues/anh_san_cau11.jpg',
 N'Phường Liên Chiểu', '06:00', '23:59:59', 8, 3, 90000, 135000, 65000, 100000),
(N'Sân Cầu Lông Arena.03',
 N'38 Hoàng Văn Thái, Phường Hòa Khánh, Thành phố Đà Nẵng',
 '0788818585',
 N'Cơ sở cầu lông Arena.03 tại đường Hoàng Văn Thái, phường Hòa Khánh.',
 N'/uploads/venues/anh_san_cau12.jpg',
 N'Phường Hòa Khánh', '05:00', '22:00', 4, 1, 85000, 125000, 65000, 95000),
(N'Sân Cầu Lông Aurora Sport',
 N'Đường số 6, Khu công nghiệp An Đồn, Phường An Hải, Thành phố Đà Nẵng',
 '0905690989',
 N'Cơ sở Aurora Sport tại khu vực An Hải, phục vụ nhu cầu tập luyện và đặt sân cầu lông.',
 N'/uploads/venues/anh_san_cau13.jpg',
 N'Phường An Hải', '05:00', '23:30', 7, 2, 95000, 140000, 75000, 110000),
(N'Sân Cầu Lông Trọng Nghĩa - Trong Nghia Badminton Court',
 N'194 Bế Văn Đàn, Phường Thanh Khê, Thành phố Đà Nẵng',
 '0702365369',
 N'Cơ sở Trọng Nghĩa Badminton Court tại đường Bế Văn Đàn, phục vụ nhu cầu tập luyện và đặt sân.',
 N'/uploads/venues/anh_san_cau14.jpg',
 N'Phường Thanh Khê', '04:00', '23:30', 6, 2, 90000, 140000, 70000, 105000),
(N'ICON BADMINTON',
 N'122 Tôn Đản, Phường An Khê, Thành phố Đà Nẵng',
 '0905591379',
 N'Cụm sân cầu lông trong nhà tại phường An Khê, phù hợp đặt sân theo giờ và tập luyện nhóm.',
 N'/uploads/venues/venue_card_1.jpg',
 N'Phường An Khê', '05:00', '23:00', 8, 3, 95000, 145000, 75000, 110000),
(N'BetaEra Badminton & Pickleball (275 NTP)',
 N'273–275 Nguyễn Tri Phương, Phường Hòa Cường, Thành phố Đà Nẵng',
 '0935665976',
 N'Cụm sân thể thao trong nhà tại Nguyễn Tri Phương, phục vụ cầu lông và pickleball.',
 N'/uploads/venues/venue_card_2.jpg',
 N'Phường Hòa Cường', '05:00', '23:00', 16, 3, 110000, 160000, 85000, 125000),
(N'Trung tâm Thể thao Hải Châu',
 N'49 Tân An 3, Phường Hòa Cường, Thành phố Đà Nẵng',
 '0905806626',
 N'Cơ sở thể thao tại khu vực Hòa Cường, có sân cầu lông phục vụ luyện tập và giao lưu.',
 N'/uploads/venues/venue_card_3.jpg',
 N'Phường Hòa Cường', '05:00', '21:15', 7, 2, 90000, 135000, 70000, 105000),
(N'ACE BADMINTON',
 N'2A Hòa Nam 6, Phường Hòa Khánh, Thành phố Đà Nẵng',
 '0943209797',
 N'Cụm sân cầu lông trong nhà tại Hòa Khánh, phục vụ người chơi phong trào và các nhóm tập luyện.',
 N'/uploads/venues/anh_san_cau9.jpg',
 N'Phường Hòa Khánh', '05:00', '23:30', 6, 2, 85000, 130000, 65000, 95000),
(N'Sân Cầu Lông Số 4 Lê Duẩn',
 N'04 Lê Duẩn, Phường Hải Châu, Thành phố Đà Nẵng',
 '0905401655',
 N'Sân cầu lông tại khu vực trung tâm Hải Châu, thuận tiện cho người chơi trong nội thành.',
 N'/uploads/venues/anh_san_cau10.jpg',
 N'Phường Hải Châu', '06:00', '22:00', 5, 1, 85000, 125000, 65000, 95000),

/* Bốn cơ sở bổ sung; địa chỉ, số sân và khung giờ lấy từ danh sách địa điểm công khai.
   Giá và phân loại VIP là dữ liệu demo để phục vụ PBL, không phải bảng giá chính thức. */
(N'Sân Cầu Lông Hiếu Con',
 N'72-182 Đỗ Quỳ, Phường Hòa Xuân, Thành phố Đà Nẵng',
 '0905403222',
 N'Cụm sân tại Hòa Xuân, có thảm cầu lông, khu vực chờ và máy bắn cầu phục vụ luyện tập.',
 N'/uploads/venues/anh_san_cau11.jpg',
 N'Phường Hòa Xuân', '05:00', '22:00', 4, 1, 75000, 90000, 65000, 75000),
(N'Sân Cầu Lông Phúc Đăng',
 N'39 Thanh Lương 19, Phường Hòa Xuân, Thành phố Đà Nẵng',
 '0931717991',
 N'Cụm sân cầu lông trong nhà tại Hòa Xuân, phù hợp luyện tập và giao lưu nhóm.',
 N'/uploads/venues/anh_san_cau12.jpg',
 N'Phường Hòa Xuân', '05:00', '23:30', 3, 1, 70000, 90000, 60000, 80000),
(N'Sân Cầu Lông KingSport',
 N'85 Tôn Thất Dương Kỵ, Phường Hòa Xuân, Thành phố Đà Nẵng',
 '0399069999',
 N'Cụm 3 sân cầu lông tại Hòa Xuân, có khu vực đỗ xe và dịch vụ nước uống.',
 N'/uploads/venues/anh_san_cau13.jpg',
 N'Phường Hòa Xuân', '05:00', '23:30', 3, 1, 70000, 90000, 60000, 80000),
(N'Sân Cầu Lông Dương Gia HX',
 N'207 Quách Thị Trang, Phường Hòa Xuân, Thành phố Đà Nẵng',
 '0396665599',
 N'Cụm 6 sân cầu lông tại Hòa Xuân, phù hợp cho nhóm bạn và câu lạc bộ tập luyện, giao lưu.',
 N'/uploads/venues/anh_san_cau14.jpg',
 N'Phường Hòa Xuân', '04:00', '23:00', 6, 2, 80000, 100000, 65000, 85000);


/* Them cac co so chua co trong database. Khong UPDATE/DELETE du lieu cu. */
INSERT INTO dbo.CO_SO_SAN
(
    TenCoSo, DiaChiChiTiet, SoDienThoai, MoTa, HinhAnh,
    GioDoiGia, TenNganHang, SoTaiKhoanNH, ChuTaiKhoanNH,
    MaKhuVuc, MaChuSan, TrangThaiDuyet, TrangThaiHoatDong
)
SELECT
    m.TenCoSo,
    m.DiaChiChiTiet,
    m.SoDienThoai,
    m.MoTa,
    m.HinhAnh,
    '17:00',
    N'Vietcombank',
    '9988776655',
    N'NGUYEN VAN CHU SAN',
    kv.MaKhuVuc,
    @ChuSanId,
    'DA_DUYET',
    'HOAT_DONG'
FROM @CoSoMau AS m
INNER JOIN dbo.KHU_VUC AS kv
    ON kv.TenKhuVuc = m.TenKhuVuc
WHERE NOT EXISTS
(
    SELECT 1
    FROM dbo.CO_SO_SAN AS cs
    WHERE cs.TenCoSo = m.TenCoSo
);

/* Cap nhat thong tin ngan hang va gio doi gia cho cac co so hien co neu chua co */
UPDATE cs
SET 
    cs.GioDoiGia = COALESCE(cs.GioDoiGia, '17:00'),
    cs.TenNganHang = COALESCE(cs.TenNganHang, N'Vietcombank'),
    cs.SoTaiKhoanNH = COALESCE(cs.SoTaiKhoanNH, '9988776655'),
    cs.ChuTaiKhoanNH = COALESCE(cs.ChuTaiKhoanNH, N'NGUYEN VAN CHU SAN')
FROM dbo.CO_SO_SAN cs
WHERE cs.GioDoiGia IS NULL 
   OR cs.TenNganHang IS NULL 
   OR cs.SoTaiKhoanNH IS NULL 
   OR cs.ChuTaiKhoanNH IS NULL;

/* 4. GIO_HOAT_DONG RIENG CHO TUNG CO SO
   Moi co so ap dung gio rieng khai bao o tren cho ca 7 ngay.
   SQL Server TIME khong luu duoc 24:00; gio dong gan 24h duoc luu la 23:59:59.
*/
INSERT INTO dbo.GIO_HOAT_DONG
(
    MaCoSo, Thu, GioMo, GioDong, DongCua
)
SELECT
    cs.MaCoSo,
    thu.Thu,
    m.GioMo,
    m.GioDong,
    0
FROM @CoSoMau AS m
INNER JOIN dbo.CO_SO_SAN AS cs
    ON cs.TenCoSo = m.TenCoSo
CROSS JOIN (VALUES (1),(2),(3),(4),(5),(6),(7)) AS thu(Thu)
WHERE NOT EXISTS
(
    SELECT 1
    FROM dbo.GIO_HOAT_DONG AS gh
    WHERE gh.MaCoSo = cs.MaCoSo
      AND gh.Thu = thu.Thu
);

/* 5. TAO SAN CON: SO LUONG, SO SAN VIP VA GIA RIENG THEO TUNG SAN
   - SoLuongSanVIP duoc khai bao rieng cho tung co so (1-3 san VIP).
   - Moi san co GiaBanNgay va GiaBuoiToi rieng.
   - Don gia la du lieu mau de demo, co the dieu chinh theo gia thuc te.
*/
;WITH SoThuTuSan AS
(
    SELECT SoThuTu
    FROM (VALUES (1),(2),(3),(4),(5),(6),(7),(8),
                 (9),(10),(11),(12),(13),(14),(15),(16)) AS n(SoThuTu)
)
INSERT INTO dbo.SAN
(
    MaCoSo, TenSan, GiaBanNgay, GiaBuoiToi, TrangThai, GhiChu, LoaiSan, ThuTu
)
SELECT
    cs.MaCoSo,
    CASE
        WHEN st.SoThuTu <= m.SoLuongSanVIP
            THEN N'Sân ' + CAST(st.SoThuTu AS NVARCHAR(10)) + N' (VIP)'
        ELSE N'Sân ' + CAST(st.SoThuTu AS NVARCHAR(10)) + N' (Tiêu chuẩn)'
    END,
    CASE
        WHEN st.SoThuTu <= m.SoLuongSanVIP
            THEN m.GiaNgayVIP + (st.SoThuTu - 1) * 5000
        ELSE m.GiaNgayThuong + (st.SoThuTu - m.SoLuongSanVIP - 1) * 5000
    END,
    CASE
        WHEN st.SoThuTu <= m.SoLuongSanVIP
            THEN m.GiaToiVIP + (st.SoThuTu - 1) * 5000
        ELSE m.GiaToiThuong + (st.SoThuTu - m.SoLuongSanVIP - 1) * 5000
    END,
    'HOAT_DONG',
    CASE
        WHEN st.SoThuTu <= m.SoLuongSanVIP
            THEN N'Sân VIP - giá riêng theo sân, thảm và tiện ích cao cấp'
        ELSE N'Sân tiêu chuẩn - giá riêng theo sân'
    END,
    CASE WHEN st.SoThuTu <= m.SoLuongSanVIP THEN N'VIP' ELSE N'TIEU_CHUAN' END,
    st.SoThuTu
FROM @CoSoMau AS m
INNER JOIN dbo.CO_SO_SAN AS cs
    ON cs.TenCoSo = m.TenCoSo
CROSS JOIN SoThuTuSan AS st
WHERE st.SoThuTu <= m.SoLuongSan
  AND NOT EXISTS
  (
      SELECT 1
      FROM dbo.SAN AS s
      WHERE s.MaCoSo = cs.MaCoSo
        AND s.TenSan = CASE
            WHEN st.SoThuTu <= m.SoLuongSanVIP
                THEN N'Sân ' + CAST(st.SoThuTu AS NVARCHAR(10)) + N' (VIP)'
            ELSE N'Sân ' + CAST(st.SoThuTu AS NVARCHAR(10)) + N' (Tiêu chuẩn)'
        END
  );
GO
/* 6. TAO DU LIEU LICH DAT VA DANH GIA MAU
   - 44 lich dat da hoan thanh, da thanh toan, trai tren 22 co so.
   - Phan bo lan luot cho cac tai khoan KHACH_HANG dang co trong database.
   - 33 danh gia mau lien ket voi lich dat da hoan thanh.
   - Noi dung danh gia la du lieu gia lap phuc vu demo PBL, khong phai review khach that.
   - Moi lich dat dung MaSan co that; TongTien tinh theo GiaBuoiToi va thoi luong dat.
   - Ngay dat mau dua tren moc 04/11/2026 va co kiem tra trung; chay lai se khong tao them bo booking mau moi.
*/
DECLARE @TaiKhoanKhachHang TABLE
(
    STT INT PRIMARY KEY,
    MaTK INT NOT NULL UNIQUE
);

INSERT INTO @TaiKhoanKhachHang (STT, MaTK)
SELECT ROW_NUMBER() OVER (ORDER BY MaTK), MaTK
FROM dbo.TAI_KHOAN
WHERE VaiTro = 'KHACH_HANG';

DECLARE @SoTaiKhoanKhachHang INT = (SELECT COUNT(*) FROM @TaiKhoanKhachHang);
DECLARE @NgayMocDuLieu DATE = '20261104'; -- Moc ngay co dinh de chay lai khong tao bo booking moi.

IF ISNULL(@SoTaiKhoanKhachHang, 0) = 0
BEGIN
    RAISERROR(N'Khong tim thay tai khoan KHACH_HANG de tao lich dat mau.', 16, 1);
    RETURN;
END;

DECLARE @LichDatMau TABLE
(
    TenCoSo NVARCHAR(200) NOT NULL,
    SoThuTuSan INT NOT NULL,
    NgayTruoc INT NOT NULL,
    GioBatDau TIME(0) NOT NULL,
    GioKetThuc TIME(0) NOT NULL,
    SoSao INT NULL,
    NoiDung NVARCHAR(500) NULL
);

INSERT INTO @LichDatMau
(
    TenCoSo, SoThuTuSan, NgayTruoc, GioBatDau, GioKetThuc, SoSao, NoiDung
)
VALUES
    (N'CLB Cầu Lông Chi Lăng', 1, 2, '18:00', '20:00', 5, N'Mặt sân sạch, ánh sáng đều và đặt lịch khá thuận tiện.'),
    (N'CLB Cầu Lông Chi Lăng', 2, 1, '19:00', '20:00', 5, N'Tôi đã quay lại lần thứ hai, chất lượng sân vẫn ổn định.'),
    (N'Sân Cầu Lông Quân Đội', 1, 3, '18:00', '20:00', 4, N'Sân rộng, trần cao, chơi buổi tối vẫn nhìn cầu rõ.'),
    (N'Sân Cầu Lông Quân Đội', 2, 2, '19:00', '20:00', 4, N'Khung giờ tối khá thuận tiện, sân được chuẩn bị trước khi nhận.'),
    (N'Sân Cầu Lông Tuyên Sơn', 1, 4, '18:00', '20:00', 5, N'Thảm có độ bám tốt, khu vực nghỉ ngơi tương đối thoải mái.'),
    (N'Sân Cầu Lông Tuyên Sơn', 2, 3, '19:00', '20:00', 5, N'Nhân viên hỗ trợ nhanh khi cần đổi khung giờ.'),
    (N'Sân Cầu Lông Hòa Xuân', 1, 5, '18:00', '20:00', 5, N'Nhân viên hỗ trợ nhiệt tình, thời gian nhận sân đúng lịch.'),
    (N'Sân Cầu Lông Hòa Xuân', 2, 4, '19:00', '20:00', 4, N'Sân phù hợp với nhóm người chơi phong trào như chúng tôi.'),
    (N'Sân Cầu Lông Kỳ Đồng', 1, 6, '18:00', '20:00', 5, N'Không gian thoáng, giá thuê phù hợp với nhóm bạn.'),
    (N'Sân Cầu Lông Kỳ Đồng', 2, 5, '19:00', '20:00', 5, N'Khu vực chờ và gửi xe giúp buổi chơi thoải mái hơn.'),
    (N'CLB Cầu Lông Điện Biên Phủ', 1, 7, '18:00', '20:00', 4, N'Đèn sân sáng, lưới và vạch sân được bố trí rõ ràng.'),
    (N'CLB Cầu Lông Điện Biên Phủ', 2, 6, '19:00', '20:00', 4, N'Mặt sân được vệ sinh khá tốt, sẽ tiếp tục đặt vào tuần sau.'),
    (N'CLB Cầu Lông Sông Hàn', 1, 8, '18:00', '20:00', 5, N'Sân dễ tìm, khu vực gửi xe thuận tiện.'),
    (N'CLB Cầu Lông Sông Hàn', 2, 7, '19:00', '20:00', 5, N'Đèn sáng và không gian đủ rộng cho các trận đôi.'),
    (N'Sân Cầu Lông Biển Mỹ Khê', 1, 9, '18:00', '20:00', 5, N'Mặt sân ổn định, phù hợp cho buổi giao lưu cuối tuần.'),
    (N'Sân Cầu Lông Biển Mỹ Khê', 2, 8, '19:00', '20:00', 4, N'Đặt lịch trước giúp nhóm không phải chờ lâu.'),
    (N'Sân Cầu Lông Lâm Gia', 1, 10, '18:00', '20:00', 5, N'Sân mới và sạch, khu vực chờ khá tiện.'),
    (N'Sân Cầu Lông Lâm Gia', 2, 9, '19:00', '20:00', 5, N'Giá thuê và chất lượng sân ở mức hợp lý.'),
    (N'Sân Cầu Lông Win Win Badminton', 1, 11, '18:00', '20:00', 4, N'Không gian chơi thoải mái, có thể đặt sân theo khung giờ mong muốn.'),
    (N'Sân Cầu Lông Win Win Badminton', 2, 10, '19:00', '20:00', 4, N'Trải nghiệm tốt, thông tin đặt sân rõ ràng.'),
    (N'Sân Cầu Lông Arena.03', 1, 12, '18:00', '20:00', 5, N'Mặt thảm tương đối êm, ánh sáng không gây chói mắt.'),
    (N'Sân Cầu Lông Arena.03', 2, 11, '19:00', '20:00', 5, N'Sân có nhiều khung giờ phù hợp với lịch cá nhân.'),
    (N'Sân Cầu Lông Aurora Sport', 1, 13, '18:00', '20:00', 5, N'Sân có giờ hoạt động linh hoạt, phù hợp lịch tập sau giờ làm.'),
    (N'Sân Cầu Lông Aurora Sport', 2, 12, '19:00', '20:00', NULL, NULL),
    (N'Sân Cầu Lông Trọng Nghĩa - Trong Nghia Badminton Court', 1, 14, '18:00', '20:00', 5, N'Sân rộng rãi, nhân viên hướng dẫn thủ tục nhận sân nhanh.'),
    (N'Sân Cầu Lông Trọng Nghĩa - Trong Nghia Badminton Court', 2, 13, '19:00', '20:00', NULL, NULL),
    (N'ICON BADMINTON', 1, 15, '18:00', '20:00', 4, N'Mặt sân sạch sẽ, hệ thống đèn đáp ứng tốt nhu cầu tập luyện.'),
    (N'ICON BADMINTON', 2, 14, '19:00', '20:00', NULL, NULL),
    (N'BetaEra Badminton & Pickleball (275 NTP)', 1, 16, '18:00', '20:00', 5, N'Nhiều sân để lựa chọn, phù hợp nhóm đông người.'),
    (N'BetaEra Badminton & Pickleball (275 NTP)', 2, 15, '19:00', '20:00', NULL, NULL),
    (N'Trung tâm Thể thao Hải Châu', 1, 17, '18:00', '20:00', 5, N'Vị trí thuận tiện, khu vực sân được bố trí gọn gàng.'),
    (N'Trung tâm Thể thao Hải Châu', 2, 16, '19:00', '20:00', NULL, NULL),
    (N'ACE BADMINTON', 1, 18, '18:00', '20:00', 5, N'Sân phù hợp để tập luyện thường xuyên, trải nghiệm nhìn chung tốt.'),
    (N'ACE BADMINTON', 2, 17, '19:00', '20:00', NULL, NULL),
    (N'Sân Cầu Lông Số 4 Lê Duẩn', 1, 19, '18:00', '20:00', 4, N'Không gian trung tâm, đặt sân và thanh toán thuận lợi.'),
    (N'Sân Cầu Lông Số 4 Lê Duẩn', 2, 18, '19:00', '20:00', NULL, NULL),
    (N'Sân Cầu Lông Hiếu Con', 1, 20, '18:00', '20:00', 5, N'Thảm có độ bám tốt, có khu vực nghỉ và dụng cụ tập luyện.'),
    (N'Sân Cầu Lông Hiếu Con', 2, 19, '19:00', '20:00', NULL, NULL),
    (N'Sân Cầu Lông Phúc Đăng', 1, 21, '18:00', '20:00', 5, N'Sân bố trí hợp lý, phù hợp cho cả luyện tập và giao lưu.'),
    (N'Sân Cầu Lông Phúc Đăng', 2, 20, '19:00', '20:00', NULL, NULL),
    (N'Sân Cầu Lông KingSport', 1, 22, '18:00', '20:00', 5, N'Sân sạch, ánh sáng tốt và khu vực gửi xe thuận tiện.'),
    (N'Sân Cầu Lông KingSport', 2, 21, '19:00', '20:00', NULL, NULL),
    (N'Sân Cầu Lông Dương Gia HX', 1, 23, '18:00', '20:00', 4, N'Cụm sân rộng, phù hợp tổ chức buổi đánh nhóm và giao lưu.'),
    (N'Sân Cầu Lông Dương Gia HX', 2, 22, '19:00', '20:00', NULL, NULL);

/* Them cac lich dat mau neu chua ton tai */
;WITH BookingSeed AS
(
    SELECT
        b.*,
        ROW_NUMBER() OVER
        (
            ORDER BY b.TenCoSo, b.NgayTruoc, b.SoThuTuSan, b.GioBatDau
        ) AS STT
    FROM @LichDatMau AS b
),
BookingsWithCustomer AS
(
    SELECT
        b.*,
        kh.MaTK
    FROM BookingSeed AS b
    INNER JOIN @TaiKhoanKhachHang AS kh
        ON kh.STT = ((b.STT - 1) % @SoTaiKhoanKhachHang) + 1
)
INSERT INTO dbo.LICH_DAT
(
    MaSan, MaTK, NgaySuDung, GioBatDau, GioKetThuc,
    TongTien, LoaiDat, TrangThai, TrangThaiThanhToan,
    ThoiGianDat, MaNguoiTao
)
SELECT
    s.MaSan,
    b.MaTK,
    DATEADD(DAY, -b.NgayTruoc, @NgayMocDuLieu),
    b.GioBatDau,
    b.GioKetThuc,
    CAST(s.GiaBuoiToi * (DATEDIFF(MINUTE, b.GioBatDau, b.GioKetThuc) / 60.0) AS INT),
    'ONLINE',
    'DA_HOAN_THANH',
    'DA_THANH_TOAN',
    DATEADD(HOUR, -36, DATEADD(DAY, -b.NgayTruoc, CAST(@NgayMocDuLieu AS DATETIME2))),
    b.MaTK
FROM BookingsWithCustomer AS b
INNER JOIN dbo.CO_SO_SAN AS cs ON cs.TenCoSo = b.TenCoSo
INNER JOIN dbo.SAN AS s
    ON s.MaCoSo = cs.MaCoSo
   AND s.TenSan LIKE N'Sân ' + CAST(b.SoThuTuSan AS NVARCHAR(10)) + N' (%'
WHERE NOT EXISTS
(
    SELECT 1
    FROM dbo.LICH_DAT AS ld
    WHERE ld.MaSan = s.MaSan
      AND ld.MaTK = b.MaTK
      AND ld.NgaySuDung = DATEADD(DAY, -b.NgayTruoc, @NgayMocDuLieu)
      AND ld.GioBatDau = b.GioBatDau
      AND ld.GioKetThuc = b.GioKetThuc
);

/* Tao thanh toan tuong ung cho cac lich dat mau da thanh toan */
INSERT INTO dbo.THANH_TOAN
(
    MaDat, SoTien, PhuongThuc, NhaCungCap, MaGiaoDich, TrangThai, ThoiGianTao, ThoiGianThanhCong
)
SELECT
    ld.MaDat,
    ld.TongTien,
    'VNPAY',
    'VNPAY',
    N'VNPAY_SEED_' + CAST(ld.MaDat AS NVARCHAR(20)),
    'DA_XAC_NHAN',
    ld.ThoiGianDat,
    ld.ThoiGianDat
FROM dbo.LICH_DAT AS ld
WHERE ld.TrangThai = 'DA_HOAN_THANH'
  AND ld.TrangThaiThanhToan = 'DA_THANH_TOAN'
  AND NOT EXISTS
  (
      SELECT 1 FROM dbo.THANH_TOAN AS tt WHERE tt.MaDat = ld.MaDat
  );

/* Tao danh gia tu cac booking mau co SoSao va NoiDung */
;WITH BookingSeed AS
(
    SELECT
        b.*,
        ROW_NUMBER() OVER
        (
            ORDER BY b.TenCoSo, b.NgayTruoc, b.SoThuTuSan, b.GioBatDau
        ) AS STT
    FROM @LichDatMau AS b
),
BookingsWithCustomer AS
(
    SELECT
        b.*,
        kh.MaTK
    FROM BookingSeed AS b
    INNER JOIN @TaiKhoanKhachHang AS kh
        ON kh.STT = ((b.STT - 1) % @SoTaiKhoanKhachHang) + 1
)
INSERT INTO dbo.DANH_GIA (MaDat, MaTK, SoSao, NoiDung, TrangThai)
SELECT
    ld.MaDat,
    b.MaTK,
    b.SoSao,
    b.NoiDung,
    'HIEN_THI'
FROM BookingsWithCustomer AS b
INNER JOIN dbo.CO_SO_SAN AS cs ON cs.TenCoSo = b.TenCoSo
INNER JOIN dbo.SAN AS s
    ON s.MaCoSo = cs.MaCoSo
   AND s.TenSan LIKE N'Sân ' + CAST(b.SoThuTuSan AS NVARCHAR(10)) + N' (%'
INNER JOIN dbo.LICH_DAT AS ld
    ON ld.MaSan = s.MaSan
   AND ld.MaTK = b.MaTK
   AND ld.NgaySuDung = DATEADD(DAY, -b.NgayTruoc, @NgayMocDuLieu)
   AND ld.GioBatDau = b.GioBatDau
   AND ld.GioKetThuc = b.GioKetThuc
WHERE b.SoSao IS NOT NULL
  AND b.NoiDung IS NOT NULL
  AND NOT EXISTS
  (
      SELECT 1 FROM dbo.DANH_GIA AS dg WHERE dg.MaDat = ld.MaDat
  );
GO

/* 7. KIEM TRA DU LIEU SAU KHI NAP */
SELECT
    (SELECT COUNT(*) FROM dbo.KHU_VUC WHERE TenKhuVuc IN
        (N'Phường Hải Châu', N'Phường Hòa Cường', N'Phường Thanh Khê',
         N'Phường An Khê', N'Phường An Hải', N'Phường Sơn Trà',
         N'Phường Ngũ Hành Sơn', N'Phường Hòa Khánh', N'Phường Liên Chiểu',
         N'Phường Hải Vân', N'Phường Cẩm Lệ', N'Phường Hòa Xuân',
         N'Xã Hòa Vang', N'Xã Hòa Tiến', N'Xã Bà Nà')) AS TongKhuVucMoi,
    (SELECT COUNT(*) FROM dbo.CO_SO_SAN WHERE TenCoSo IN
        (N'CLB Cầu Lông Chi Lăng',
         N'Sân Cầu Lông Quân Đội',
         N'Sân Cầu Lông Tuyên Sơn',
         N'Sân Cầu Lông Hòa Xuân',
         N'Sân Cầu Lông Kỳ Đồng',
         N'CLB Cầu Lông Điện Biên Phủ',
         N'CLB Cầu Lông Sông Hàn',
         N'Sân Cầu Lông Biển Mỹ Khê',
         N'Sân Cầu Lông Lâm Gia',
         N'Sân Cầu Lông Win Win Badminton',
         N'Sân Cầu Lông Arena.03',
         N'Sân Cầu Lông Aurora Sport',
         N'Sân Cầu Lông Trọng Nghĩa - Trong Nghia Badminton Court',
         N'ICON BADMINTON',
         N'BetaEra Badminton & Pickleball (275 NTP)',
         N'Trung tâm Thể thao Hải Châu',
         N'ACE BADMINTON',
         N'Sân Cầu Lông Số 4 Lê Duẩn',
         N'Sân Cầu Lông Hiếu Con',
         N'Sân Cầu Lông Phúc Đăng',
         N'Sân Cầu Lông KingSport',
         N'Sân Cầu Lông Dương Gia HX')) AS TongCoSoMau,
    (SELECT COUNT(*)
     FROM dbo.SAN AS s
     INNER JOIN dbo.CO_SO_SAN AS cs ON cs.MaCoSo = s.MaCoSo
     WHERE cs.TenCoSo IN
        (N'CLB Cầu Lông Chi Lăng',
         N'Sân Cầu Lông Quân Đội',
         N'Sân Cầu Lông Tuyên Sơn',
         N'Sân Cầu Lông Hòa Xuân',
         N'Sân Cầu Lông Kỳ Đồng',
         N'CLB Cầu Lông Điện Biên Phủ',
         N'CLB Cầu Lông Sông Hàn',
         N'Sân Cầu Lông Biển Mỹ Khê',
         N'Sân Cầu Lông Lâm Gia',
         N'Sân Cầu Lông Win Win Badminton',
         N'Sân Cầu Lông Arena.03',
         N'Sân Cầu Lông Aurora Sport',
         N'Sân Cầu Lông Trọng Nghĩa - Trong Nghia Badminton Court',
         N'ICON BADMINTON',
         N'BetaEra Badminton & Pickleball (275 NTP)',
         N'Trung tâm Thể thao Hải Châu',
         N'ACE BADMINTON',
         N'Sân Cầu Lông Số 4 Lê Duẩn',
         N'Sân Cầu Lông Hiếu Con',
         N'Sân Cầu Lông Phúc Đăng',
         N'Sân Cầu Lông KingSport',
         N'Sân Cầu Lông Dương Gia HX')) AS TongSanCon,
    (SELECT COUNT(*)
     FROM dbo.GIO_HOAT_DONG AS gh
     INNER JOIN dbo.CO_SO_SAN AS cs ON cs.MaCoSo = gh.MaCoSo
     WHERE cs.TenCoSo IN
        (N'CLB Cầu Lông Chi Lăng',
         N'Sân Cầu Lông Quân Đội',
         N'Sân Cầu Lông Tuyên Sơn',
         N'Sân Cầu Lông Hòa Xuân',
         N'Sân Cầu Lông Kỳ Đồng',
         N'CLB Cầu Lông Điện Biên Phủ',
         N'CLB Cầu Lông Sông Hàn',
         N'Sân Cầu Lông Biển Mỹ Khê',
         N'Sân Cầu Lông Lâm Gia',
         N'Sân Cầu Lông Win Win Badminton',
         N'Sân Cầu Lông Arena.03',
         N'Sân Cầu Lông Aurora Sport',
         N'Sân Cầu Lông Trọng Nghĩa - Trong Nghia Badminton Court',
         N'ICON BADMINTON',
         N'BetaEra Badminton & Pickleball (275 NTP)',
         N'Trung tâm Thể thao Hải Châu',
         N'ACE BADMINTON',
         N'Sân Cầu Lông Số 4 Lê Duẩn',
         N'Sân Cầu Lông Hiếu Con',
         N'Sân Cầu Lông Phúc Đăng',
         N'Sân Cầu Lông KingSport',
         N'Sân Cầu Lông Dương Gia HX')) AS TongDongGioHoatDong;
GO

-- Chi tiet gio hoat dong, so san va so san VIP cua tung co so de doi chieu.
SELECT
    cs.TenCoSo,
    kv.TenKhuVuc,
    MIN(gh.GioMo) AS GioMoSomNhat,
    MAX(gh.GioDong) AS GioDongMuonNhat,
    COUNT(DISTINCT s.MaSan) AS SoLuongSan,
    COUNT(DISTINCT CASE WHEN s.TenSan LIKE N'% (VIP)' THEN s.MaSan END) AS SoLuongSanVIP
FROM dbo.CO_SO_SAN AS cs
LEFT JOIN dbo.KHU_VUC AS kv ON kv.MaKhuVuc = cs.MaKhuVuc
LEFT JOIN dbo.GIO_HOAT_DONG AS gh ON gh.MaCoSo = cs.MaCoSo AND gh.DongCua = 0
LEFT JOIN dbo.SAN AS s ON s.MaCoSo = cs.MaCoSo
WHERE cs.TenCoSo IN
(
    N'CLB Cầu Lông Chi Lăng',
         N'Sân Cầu Lông Quân Đội',
         N'Sân Cầu Lông Tuyên Sơn',
         N'Sân Cầu Lông Hòa Xuân',
         N'Sân Cầu Lông Kỳ Đồng',
         N'CLB Cầu Lông Điện Biên Phủ',
         N'CLB Cầu Lông Sông Hàn',
         N'Sân Cầu Lông Biển Mỹ Khê',
         N'Sân Cầu Lông Lâm Gia',
         N'Sân Cầu Lông Win Win Badminton',
         N'Sân Cầu Lông Arena.03',
         N'Sân Cầu Lông Aurora Sport',
         N'Sân Cầu Lông Trọng Nghĩa - Trong Nghia Badminton Court',
         N'ICON BADMINTON',
         N'BetaEra Badminton & Pickleball (275 NTP)',
         N'Trung tâm Thể thao Hải Châu',
         N'ACE BADMINTON',
         N'Sân Cầu Lông Số 4 Lê Duẩn'
)
GROUP BY cs.TenCoSo, kv.TenKhuVuc
ORDER BY cs.TenCoSo;
GO

-- Bang gia tung san de kiem tra sau khi nap.
SELECT cs.TenCoSo, s.TenSan, s.GiaBanNgay, s.GiaBuoiToi
FROM dbo.SAN AS s
INNER JOIN dbo.CO_SO_SAN AS cs ON cs.MaCoSo = s.MaCoSo
WHERE cs.TenCoSo IN
(
    N'CLB Cầu Lông Chi Lăng',
         N'Sân Cầu Lông Quân Đội',
         N'Sân Cầu Lông Tuyên Sơn',
         N'Sân Cầu Lông Hòa Xuân',
         N'Sân Cầu Lông Kỳ Đồng',
         N'CLB Cầu Lông Điện Biên Phủ',
         N'CLB Cầu Lông Sông Hàn',
         N'Sân Cầu Lông Biển Mỹ Khê',
         N'Sân Cầu Lông Lâm Gia',
         N'Sân Cầu Lông Win Win Badminton',
         N'Sân Cầu Lông Arena.03',
         N'Sân Cầu Lông Aurora Sport',
         N'Sân Cầu Lông Trọng Nghĩa - Trong Nghia Badminton Court',
         N'ICON BADMINTON',
         N'BetaEra Badminton & Pickleball (275 NTP)',
         N'Trung tâm Thể thao Hải Châu',
         N'ACE BADMINTON',
         N'Sân Cầu Lông Số 4 Lê Duẩn'
)
ORDER BY cs.TenCoSo, s.TenSan;
GO

-- Tong so lich dat va danh gia mau phuc vu kiem tra nhanh.
SELECT
    COUNT(*) AS TongLichDatMau
FROM dbo.LICH_DAT AS ld
INNER JOIN dbo.SAN AS s ON s.MaSan = ld.MaSan
INNER JOIN dbo.CO_SO_SAN AS cs ON cs.MaCoSo = s.MaCoSo
WHERE cs.TenCoSo IN
(
    N'CLB Cầu Lông Chi Lăng', N'Sân Cầu Lông Quân Đội', N'Sân Cầu Lông Tuyên Sơn',
    N'Sân Cầu Lông Hòa Xuân', N'Sân Cầu Lông Kỳ Đồng', N'CLB Cầu Lông Điện Biên Phủ',
    N'CLB Cầu Lông Sông Hàn', N'Sân Cầu Lông Biển Mỹ Khê', N'Sân Cầu Lông Lâm Gia',
    N'Sân Cầu Lông Win Win Badminton', N'Sân Cầu Lông Arena.03', N'Sân Cầu Lông Aurora Sport',
    N'Sân Cầu Lông Trọng Nghĩa - Trong Nghia Badminton Court', N'ICON BADMINTON',
    N'BetaEra Badminton & Pickleball (275 NTP)', N'Trung tâm Thể thao Hải Châu',
    N'ACE BADMINTON', N'Sân Cầu Lông Số 4 Lê Duẩn', N'Sân Cầu Lông Hiếu Con',
    N'Sân Cầu Lông Phúc Đăng', N'Sân Cầu Lông KingSport', N'Sân Cầu Lông Dương Gia HX'
);

SELECT
    COUNT(*) AS TongDanhGiaMau
FROM dbo.DANH_GIA AS dg
INNER JOIN dbo.LICH_DAT AS ld ON ld.MaDat = dg.MaDat
INNER JOIN dbo.SAN AS s ON s.MaSan = ld.MaSan
INNER JOIN dbo.CO_SO_SAN AS cs ON cs.MaCoSo = s.MaCoSo
WHERE cs.TenCoSo IN
(
    N'CLB Cầu Lông Chi Lăng', N'Sân Cầu Lông Quân Đội', N'Sân Cầu Lông Tuyên Sơn',
    N'Sân Cầu Lông Hòa Xuân', N'Sân Cầu Lông Kỳ Đồng', N'CLB Cầu Lông Điện Biên Phủ',
    N'CLB Cầu Lông Sông Hàn', N'Sân Cầu Lông Biển Mỹ Khê', N'Sân Cầu Lông Lâm Gia',
    N'Sân Cầu Lông Win Win Badminton', N'Sân Cầu Lông Arena.03', N'Sân Cầu Lông Aurora Sport',
    N'Sân Cầu Lông Trọng Nghĩa - Trong Nghia Badminton Court', N'ICON BADMINTON',
    N'BetaEra Badminton & Pickleball (275 NTP)', N'Trung tâm Thể thao Hải Châu',
    N'ACE BADMINTON', N'Sân Cầu Lông Số 4 Lê Duẩn', N'Sân Cầu Lông Hiếu Con',
    N'Sân Cầu Lông Phúc Đăng', N'Sân Cầu Lông KingSport', N'Sân Cầu Lông Dương Gia HX'
);
GO

/* Tai lieu phap ly mau cho co so cho duyet */
IF NOT EXISTS (SELECT 1 FROM dbo.HO_SO_CO_SO)
BEGIN
    DECLARE @MaCoSoPending INT = (SELECT TOP 1 MaCoSo FROM dbo.CO_SO_SAN WHERE TrangThaiDuyet = 'CHO_DUYET');
    DECLARE @AdminId INT = (SELECT TOP 1 MaTK FROM dbo.TAI_KHOAN WHERE VaiTro = 'ADMIN' ORDER BY MaTK);
    IF @MaCoSoPending IS NOT NULL
    BEGIN
        INSERT INTO dbo.HO_SO_CO_SO (MaCoSo, LoaiTaiLieu, DuongDanTep, TrangThai, MaAdminXuLy, LyDoTuChoi, NgayTaiLen, NgayXuLy)
        VALUES 
        (@MaCoSoPending, 'GIAY_PHEP_KINH_DOANH', 'a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4.pdf', 'CHO_DUYET', NULL, NULL, DATEADD(hour, -2, GETDATE()), NULL),
        (@MaCoSoPending, 'GIAY_TO_DINH_DANH', 'b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5.pdf', 'DA_CHAP_NHAN', @AdminId, NULL, DATEADD(day, -1, GETDATE()), DATEADD(hour, -5, GETDATE())),
        (@MaCoSoPending, 'HOP_DONG_THUE', 'c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6.pdf', 'CHO_DUYET', NULL, NULL, DATEADD(hour, -1, GETDATE()), NULL);
    END
END
GO

/* ============================================================
   PHẦN BỔ SUNG: DỮ LIỆU SEED GHÉP SÂN (MATCHMAKING)
   ============================================================ */

USE BadmiBook;
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
SET NOCOUNT ON;
SET XACT_ABORT ON;
GO

/* =====================================================================
   SEED MATCHMAKING FLOW — BADMIBOOK
   File này chỉ bổ sung trạng thái và dữ liệu minh họa cho chức năng ghép sân.
   Không tạo lại / cập nhật KHU_VUC, CO_SO_SAN, GIO_HOAT_DONG, SAN.
   Các bảng và tài khoản cơ bản được tạo bởi 01_schema_master.sql và 02_seed_master.sql.
   ===================================================================== */

/* DỮ LIỆU MẪU RIÊNG CHO CHỨC NĂNG GHÉP SÂN.
      Các cơ sở, sân và giờ hoạt động được lấy từ phần trên của 02_seed_master.sql, không tạo lại. */
BEGIN TRY
    BEGIN TRANSACTION;

    DECLARE @RoleKhachHangId INT;
    SELECT @RoleKhachHangId = Id
    FROM dbo.AspNetRoles
    WHERE NormalizedName = 'KHACH_HANG';

    IF @RoleKhachHangId IS NULL
        THROW 51100, N'Không tìm thấy role KHACH_HANG. Hãy chạy 01_schema_master.sql trước.', 1;

    DECLARE @DemoUsers TABLE
    (
        Email NVARCHAR(254) PRIMARY KEY,
        HoTen NVARCHAR(120) NOT NULL,
        SoDienThoai VARCHAR(20) NOT NULL
    );

    INSERT INTO @DemoUsers (Email, HoTen, SoDienThoai)
    VALUES
        (N'duc.ghep.san@badmibooking.com', N'Trần Minh Đức', '0905999888'),
        (N'long.ghep.san@badmibooking.com', N'Lê Hoàng Long', '0914112233'),
        (N'ha.ghep.san@badmibooking.com', N'Nguyễn Thu Hà', '0935123456'),
        (N'cuong.ghep.san@badmibooking.com', N'Phạm Quốc Cường', '0908776655'),
        (N'phuong.ghep.san@badmibooking.com', N'Võ Thị Mai Phương', '0977223344'),
        (N'tai.ghep.san@badmibooking.com', N'Đặng Hữu Tài', '0935778899');

    IF EXISTS (
        SELECT 1
        FROM @DemoUsers d
        INNER JOIN dbo.TAI_KHOAN tk ON tk.Email = d.Email
        WHERE tk.VaiTro <> 'KHACH_HANG' OR tk.TrangThai <> 'HOAT_DONG'
    )
        THROW 51101, N'Một tài khoản email mẫu đã tồn tại nhưng không phải khách hàng đang hoạt động. Hãy kiểm tra tài khoản đó.', 1;

    INSERT INTO dbo.TAI_KHOAN
    (
        HoTen, Email, MatKhau, SoDienThoai, VaiTro, TrangThai,
        UserName, NormalizedUserName, NormalizedEmail, EmailConfirmed, SecurityStamp, ConcurrencyStamp
    )
    SELECT
        d.HoTen, d.Email, NULL, d.SoDienThoai, 'KHACH_HANG', 'HOAT_DONG',
        d.Email, UPPER(d.Email), UPPER(d.Email),
        1, CONVERT(NVARCHAR(36), NEWID()), CONVERT(NVARCHAR(36), NEWID())
    FROM @DemoUsers d
    WHERE NOT EXISTS (SELECT 1 FROM dbo.TAI_KHOAN tk WHERE tk.Email = d.Email);

    INSERT INTO dbo.AspNetUserRoles (UserId, RoleId)
    SELECT tk.MaTK, @RoleKhachHangId
    FROM @DemoUsers d
    INNER JOIN dbo.TAI_KHOAN tk ON tk.Email = d.Email
    WHERE NOT EXISTS
    (
        SELECT 1 FROM dbo.AspNetUserRoles ur
        WHERE ur.UserId = tk.MaTK AND ur.RoleId = @RoleKhachHangId
    );

    CREATE TABLE #SessionSeed
    (
        MaPhienMau INT PRIMARY KEY,
        EmailNguoiTao NVARCHAR(254) NOT NULL,
        TenCoSo NVARCHAR(180) NOT NULL,
        TenSan NVARCHAR(100) NOT NULL,
        SoNgaySau INT NOT NULL,
        NgaySuDung DATE NULL,
        GioBatDau TIME(0) NOT NULL,
        GioKetThuc TIME(0) NOT NULL,
        TongTien DECIMAL(12,2) NOT NULL,
        SoNguoiCan TINYINT NOT NULL,
        TrinhDo NVARCHAR(50) NULL,
        MoTa NVARCHAR(500) NULL,
        MaTK INT NULL,
        MaSan INT NULL,
        MaDat BIGINT NULL,
        MaPhien BIGINT NULL
    );

    INSERT INTO #SessionSeed
    (
        MaPhienMau, EmailNguoiTao, TenCoSo, TenSan, SoNgaySau,
        GioBatDau, GioKetThuc, TongTien, SoNguoiCan, TrinhDo, MoTa
    )
    VALUES
        (20, N'duc.ghep.san@badmibooking.com', N'CLB Cầu Lông Chi Lăng', N'Sân 2 (VIP)', 1,
         '18:00', '20:00', 90000, 4, N'Trung bình', N'Giao lưu cầu lông vui vẻ, chia đều tiền sân và cầu. Có chuẩn bị sẵn nước uống và cầu Yonex.'),
        (21, N'long.ghep.san@badmibooking.com', N'Sân Cầu Lông Quân Đội', N'Sân 1 (VIP)', 1,
         '19:00', '21:00', 100000, 4, N'Khá - Nâng cao', N'Tuyển thêm người đánh đôi nam, thi đấu tính điểm và cọ xát.'),
        (22, N'ha.ghep.san@badmibooking.com', N'Sân Cầu Lông Kỳ Đồng', N'Sân 2 (VIP)', 2,
         '17:30', '19:30', 80000, 4, N'Trung bình', N'Giao lưu đôi nam nữ, nhóm hòa đồng vui vẻ, không áp lực điểm số.'),
        (23, N'cuong.ghep.san@badmibooking.com', N'CLB Cầu Lông Điện Biên Phủ', N'Sân 1 (VIP)', 2,
         '20:00', '22:00', 80000, 4, N'Mọi trình độ', N'Giao lưu sau giờ làm việc, cùng đánh vài set để rèn luyện sức khỏe.'),
        (24, N'tai.ghep.san@badmibooking.com', N'CLB Cầu Lông Sông Hàn', N'Sân 3 (Tiêu chuẩn)', 3,
         '06:00', '08:00', 70000, 4, N'Mới chơi', N'Đánh cầu buổi sáng bên sông Hàn. Ưu tiên các bạn mới tập đánh.');

    UPDATE ss
    SET
        ss.MaTK = tk.MaTK,
        ss.NgaySuDung = DATEADD(DAY, ss.SoNgaySau, CONVERT(DATE, GETDATE()))
    FROM #SessionSeed ss
    INNER JOIN dbo.TAI_KHOAN tk ON tk.Email = ss.EmailNguoiTao;

    UPDATE ss
    SET ss.MaSan = s.MaSan
    FROM #SessionSeed ss
    INNER JOIN dbo.CO_SO_SAN cs ON cs.TenCoSo = ss.TenCoSo
    INNER JOIN dbo.SAN s ON s.MaCoSo = cs.MaCoSo AND s.TenSan = ss.TenSan
    WHERE s.TrangThai = 'HOAT_DONG';

    IF EXISTS (SELECT 1 FROM #SessionSeed WHERE MaTK IS NULL OR MaSan IS NULL)
    BEGIN
        -- Hiển thị chính xác mẫu nào thiếu tài khoản, cơ sở hoặc sân trước khi rollback.
        SELECT
            ss.MaPhienMau,
            ss.EmailNguoiTao,
            CASE WHEN ss.MaTK IS NULL THEN N'Không tìm thấy tài khoản mẫu' END AS LoiTaiKhoan,
            ss.TenCoSo,
            CASE WHEN NOT EXISTS (
                SELECT 1 FROM dbo.CO_SO_SAN cs WHERE cs.TenCoSo = ss.TenCoSo
            ) THEN N'Không tìm thấy cơ sở' END AS LoiCoSo,
            ss.TenSan,
            CASE WHEN ss.MaSan IS NULL AND EXISTS (
                SELECT 1 FROM dbo.CO_SO_SAN cs
                WHERE cs.TenCoSo = ss.TenCoSo
            ) THEN N'Không tìm thấy sân hoặc tên sân không khớp 02_seed_master.sql' END AS LoiSan
        FROM #SessionSeed ss
        WHERE ss.MaTK IS NULL OR ss.MaSan IS NULL;

        THROW 51102, N'Thiếu tài khoản/cơ sở/sân mẫu trong database BadmiBook. Kiểm tra bảng CO_SO_SAN, SAN và email tài khoản mẫu trước khi chạy lại.', 1;
    END;

    IF EXISTS
    (
        SELECT 1
        FROM #SessionSeed ss
        LEFT JOIN dbo.GIO_HOAT_DONG gh
          ON gh.MaCoSo = (SELECT MaCoSo FROM dbo.SAN WHERE MaSan = ss.MaSan)
         AND gh.Thu = ((DATEPART(WEEKDAY, ss.NgaySuDung) + @@DATEFIRST - 2) % 7) + 1
        WHERE gh.MaGioHoatDong IS NULL
           OR gh.DongCua = 1
           OR ss.GioBatDau < gh.GioMo
           OR ss.GioKetThuc > gh.GioDong
    )
        THROW 51103, N'Giờ của một phiên mẫu nằm ngoài giờ hoạt động của cơ sở.', 1;

    INSERT INTO dbo.LICH_DAT
    (
        MaSan, MaTK, NgaySuDung, GioBatDau, GioKetThuc, TongTien,
        LoaiDat, TrangThai, TrangThaiThanhToan, ThoiGianDat, MaNguoiTao
    )
    SELECT
        ss.MaSan, ss.MaTK, ss.NgaySuDung, ss.GioBatDau, ss.GioKetThuc, ss.TongTien,
        'ONLINE', 'DA_XAC_NHAN', 'DA_THANH_TOAN', SYSDATETIME(), ss.MaTK
    FROM #SessionSeed ss
    WHERE NOT EXISTS
    (
        SELECT 1
        FROM dbo.LICH_DAT ld
        WHERE ld.MaSan = ss.MaSan
          AND ld.MaTK = ss.MaTK
          AND ld.NgaySuDung = ss.NgaySuDung
          AND ld.GioBatDau = ss.GioBatDau
          AND ld.GioKetThuc = ss.GioKetThuc
    );

    UPDATE ss
    SET ss.MaDat = ld.MaDat
    FROM #SessionSeed ss
    INNER JOIN dbo.LICH_DAT ld
      ON ld.MaSan = ss.MaSan
     AND ld.MaTK = ss.MaTK
     AND ld.NgaySuDung = ss.NgaySuDung
     AND ld.GioBatDau = ss.GioBatDau
     AND ld.GioKetThuc = ss.GioKetThuc;

    INSERT INTO dbo.THANH_TOAN
    (
        MaDat, SoTien, PhuongThuc, NhaCungCap, MaGiaoDich, TrangThai, ThoiGianTao, ThoiGianThanhCong
    )
    SELECT
        ss.MaDat,
        ss.TongTien,
        'VNPAY',
        'VNPAY',
        N'VNPAY_MATCH_' + CAST(ss.MaDat AS NVARCHAR(20)),
        'DA_XAC_NHAN',
        SYSDATETIME(),
        SYSDATETIME()
    FROM #SessionSeed ss
    WHERE NOT EXISTS
    (
        SELECT 1 FROM dbo.THANH_TOAN tt WHERE tt.MaDat = ss.MaDat
    );

    IF EXISTS
    (
        SELECT 1 FROM #SessionSeed ss
        INNER JOIN dbo.LICH_DAT ld ON ld.MaDat = ss.MaDat
        WHERE ld.TrangThai <> 'DA_XAC_NHAN'
           OR ld.TrangThaiThanhToan <> 'DA_THANH_TOAN'
    )
        THROW 51104, N'Lịch đặt mẫu phải được xác nhận và thanh toán trước khi tạo phiên ghép.', 1;

    INSERT INTO dbo.PHIEN_GHEP_SAN
    (
        MaDat, MaTKNguoiTao, SoNguoiCan, TrinhDo, MoTa, TrangThai
    )
    SELECT
        ss.MaDat, ss.MaTK, ss.SoNguoiCan, ss.TrinhDo, ss.MoTa, 'MO'
    FROM #SessionSeed ss
    WHERE NOT EXISTS
    (
        SELECT 1 FROM dbo.PHIEN_GHEP_SAN p WHERE p.MaDat = ss.MaDat
    );

    UPDATE ss
    SET ss.MaPhien = p.MaPhien
    FROM #SessionSeed ss
    INNER JOIN dbo.PHIEN_GHEP_SAN p ON p.MaDat = ss.MaDat;

    CREATE TABLE #ParticipationSeed
    (
        MaPhienMau INT NOT NULL,
        EmailNguoiThamGia NVARCHAR(254) NOT NULL,
        TrangThai VARCHAR(20) NOT NULL
    );

    INSERT INTO #ParticipationSeed (MaPhienMau, EmailNguoiThamGia, TrangThai)
    VALUES
        (20, N'phuong.ghep.san@badmibooking.com', 'DANG_THAM_GIA'),
        (20, N'long.ghep.san@badmibooking.com', 'CHO_DUYET'),
        (20, N'tai.ghep.san@badmibooking.com', 'CHO_DUYET'),
        (21, N'cuong.ghep.san@badmibooking.com', 'DANG_THAM_GIA'),
        (21, N'tai.ghep.san@badmibooking.com', 'DANG_THAM_GIA'),
        (21, N'duc.ghep.san@badmibooking.com', 'CHO_DUYET'),
        (22, N'duc.ghep.san@badmibooking.com', 'DANG_THAM_GIA'),
        (22, N'long.ghep.san@badmibooking.com', 'DANG_THAM_GIA'),
        (22, N'phuong.ghep.san@badmibooking.com', 'DANG_THAM_GIA'),
        (23, N'duc.ghep.san@badmibooking.com', 'DANG_THAM_GIA'),
        (23, N'tai.ghep.san@badmibooking.com', 'CHO_DUYET'),
        (24, N'long.ghep.san@badmibooking.com', 'CHO_DUYET');

    

    INSERT INTO dbo.THAM_GIA_GHEP_SAN (MaPhien, MaTK, VaiTro, TrangThai, LoiNhan, ThoiGianThamGia)
    SELECT ss.MaPhien, tk.MaTK, 'THANH_VIEN',
           CASE WHEN ps.TrangThai = 'DANG_THAM_GIA' THEN 'DA_DUYET' ELSE 'CHO_DUYET' END,
           N'Xin tham gia giao lưu', SYSDATETIME()
    FROM #ParticipationSeed ps
    INNER JOIN #SessionSeed ss ON ss.MaPhienMau = ps.MaPhienMau
    INNER JOIN dbo.TAI_KHOAN tk ON tk.Email = ps.EmailNguoiThamGia
    WHERE NOT EXISTS
    (
        SELECT 1
        FROM dbo.THAM_GIA_GHEP_SAN old
        WHERE old.MaPhien = ss.MaPhien AND old.MaTK = tk.MaTK
    );

    UPDATE p
    SET TrangThai = 'DU_NGUOI'
    FROM dbo.PHIEN_GHEP_SAN p
    INNER JOIN #SessionSeed ss ON ss.MaPhien = p.MaPhien
    WHERE 1 +
    (
        SELECT COUNT(*)
        FROM dbo.THAM_GIA_GHEP_SAN t
        WHERE t.MaPhien = p.MaPhien AND t.TrangThai = 'DA_DUYET'
    ) >= p.SoNguoiCan;

    COMMIT TRANSACTION;
    PRINT N'Đã tạo dữ liệu minh họa luồng ghép sân trong BadmiBook.';

    SELECT
        ss.MaPhienMau,
        ss.MaPhien,
        ss.MaDat,
        ss.TenCoSo,
        ss.TenSan,
        ss.NgaySuDung,
        ss.GioBatDau,
        ss.GioKetThuc,
        ss.SoNguoiCan,
        1 +
        (
            SELECT COUNT(*)
            FROM dbo.THAM_GIA_GHEP_SAN t
            WHERE t.MaPhien = ss.MaPhien AND t.TrangThai = 'DA_DUYET'
        ) AS SoNguoiDaDuocDuyet,
        (
            SELECT COUNT(*)
            FROM dbo.THAM_GIA_GHEP_SAN y WHERE y.MaPhien = ss.MaPhien AND y.TrangThai = 'CHO_DUYET'
        ) AS SoYeuCauChoDuyet,
        p.TrangThai AS TrangThaiPhien
    FROM #SessionSeed ss
    INNER JOIN dbo.PHIEN_GHEP_SAN p ON p.MaPhien = ss.MaPhien
    ORDER BY ss.MaPhienMau;

    DROP TABLE #ParticipationSeed;
    DROP TABLE #SessionSeed;
END TRY
BEGIN CATCH
    IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;
GO

