USE BadmiBook;
GO
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
GO

BEGIN TRANSACTION;

-- RoleId ADMIN trong dbo.AspNetRoles
DECLARE @RoleIdAdmin INT = (SELECT TOP 1 Id FROM dbo.AspNetRoles WHERE NormalizedName = 'ADMIN');
IF @RoleIdAdmin IS NULL
BEGIN
    INSERT INTO dbo.AspNetRoles (Name, NormalizedName, ConcurrencyStamp)
    VALUES ('ADMIN', 'ADMIN', NEWID());
    SET @RoleIdAdmin = SCOPE_IDENTITY();
END;

-- Tao hoac cap nhat tai khoan admin@gmail.com (Mat khau: 12345678)
IF NOT EXISTS (SELECT 1 FROM dbo.TAI_KHOAN WHERE Email = 'admin@gmail.com')
BEGIN
    INSERT INTO dbo.TAI_KHOAN
    (
        HoTen, Email, MatKhau, SoDienThoai, VaiTro, TrangThai,
        NgayTao, UserName, NormalizedUserName, NormalizedEmail,
        EmailConfirmed, PhoneNumberConfirmed, TwoFactorEnabled,
        LockoutEnabled, AccessFailedCount, SecurityStamp, ConcurrencyStamp
    )
    VALUES
    (
        N'Quản Trị Viên Hệ Thống', 'admin@gmail.com',
        'AQAAAAIAAYagAAAAELtEDyt7vVilkcbMR/tDgbLUC4qAX10fE85kUTZWzWQwdOi/glVErSHwzeQFu+KFZg==', -- hash cua '12345678'
        '0905000002', 'ADMIN', 'HOAT_DONG',
        SYSUTCDATETIME(), 'admin@gmail.com', 'ADMIN@GMAIL.COM', 'ADMIN@GMAIL.COM',
        1, 1, 0,
        1, 0, CONVERT(nvarchar(36), NEWID()), CONVERT(nvarchar(36), NEWID())
    );

    DECLARE @NewAdminId INT = SCOPE_IDENTITY();
    INSERT INTO dbo.AspNetUserRoles (UserId, RoleId)
    VALUES (@NewAdminId, @RoleIdAdmin);
END
ELSE
BEGIN
    UPDATE dbo.TAI_KHOAN
    SET HoTen = N'Quản Trị Viên Hệ Thống',
        MatKhau = 'AQAAAAIAAYagAAAAELtEDyt7vVilkcbMR/tDgbLUC4qAX10fE85kUTZWzWQwdOi/glVErSHwzeQFu+KFZg==',
        SoDienThoai = '0905000002',
        UserName = 'admin@gmail.com',
        NormalizedUserName = 'ADMIN@GMAIL.COM',
        NormalizedEmail = 'ADMIN@GMAIL.COM',
        SecurityStamp = CONVERT(nvarchar(36), NEWID()),
        ConcurrencyStamp = CONVERT(nvarchar(36), NEWID()),
        EmailConfirmed = 1,
        LockoutEnabled = 1,
        LockoutEnd = NULL,
        AccessFailedCount = 0,
        TrangThai = 'HOAT_DONG',
        VaiTro = 'ADMIN'
    WHERE Email = 'admin@gmail.com';

    DECLARE @ExistingAdminId INT = (SELECT MaTK FROM dbo.TAI_KHOAN WHERE Email = 'admin@gmail.com');
    DELETE FROM dbo.AspNetUserRoles
    WHERE UserId = @ExistingAdminId AND RoleId <> @RoleIdAdmin;

    IF NOT EXISTS (SELECT 1 FROM dbo.AspNetUserRoles WHERE UserId = @ExistingAdminId AND RoleId = @RoleIdAdmin)
    BEGIN
        INSERT INTO dbo.AspNetUserRoles (UserId, RoleId)
        VALUES (@ExistingAdminId, @RoleIdAdmin);
    END;
END;

COMMIT TRANSACTION;
GO
