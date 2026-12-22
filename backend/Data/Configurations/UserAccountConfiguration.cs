using BadmiBooking.Api.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace BadmiBooking.Api.Data.Configurations;

internal sealed class UserAccountConfiguration : IEntityTypeConfiguration<UserAccount>
{
    public void Configure(EntityTypeBuilder<UserAccount> b)
    {
        b.ToTable("TAI_KHOAN", "dbo");
        b.HasKey(x => x.Id);

        b.Property(x => x.Id).HasColumnName("MaTK");
        b.Property(x => x.FullName).HasColumnName("HoTen").HasMaxLength(120).IsRequired();
        b.Property(x => x.Email).HasColumnName("Email").HasMaxLength(254).IsRequired();
        b.Property(x => x.PasswordHash).HasColumnName("MatKhau").HasMaxLength(500);
        b.Property(x => x.PhoneNumber).HasColumnName("SoDienThoai").HasMaxLength(20);
        b.Property(x => x.AvatarUrl).HasColumnName("AvatarUrl").HasMaxLength(1000);
        b.Property(x => x.Role).HasColumnName("VaiTro").HasMaxLength(20).IsRequired().HasDefaultValue("KHACH_HANG");
        b.Property(x => x.Status).HasColumnName("TrangThai").HasMaxLength(20).IsRequired().HasDefaultValue("HOAT_DONG");
        b.Property(x => x.CreatedAt).HasColumnName("NgayTao").HasColumnType("datetime2(0)");

        b.Property(x => x.UserName).HasColumnName("UserName").HasMaxLength(256);
        b.Property(x => x.NormalizedUserName).HasColumnName("NormalizedUserName").HasMaxLength(256);
        b.Property(x => x.NormalizedEmail).HasColumnName("NormalizedEmail").HasMaxLength(256);
        b.Property(x => x.EmailConfirmed).HasColumnName("EmailConfirmed");
        b.Property(x => x.SecurityStamp).HasColumnName("SecurityStamp").HasMaxLength(256);
        b.Property(x => x.ConcurrencyStamp).HasColumnName("ConcurrencyStamp").HasMaxLength(256);
        b.Property(x => x.PhoneNumberConfirmed).HasColumnName("PhoneNumberConfirmed");
        b.Property(x => x.TwoFactorEnabled).HasColumnName("TwoFactorEnabled");
        b.Property(x => x.LockoutEnd).HasColumnName("LockoutEnd").HasColumnType("datetimeoffset");
        b.Property(x => x.LockoutEnabled).HasColumnName("LockoutEnabled").HasDefaultValue(true);
        b.Property(x => x.AccessFailedCount).HasColumnName("AccessFailedCount").HasDefaultValue(0);

        b.HasIndex(x => x.Email).IsUnique();
        b.HasIndex(x => x.NormalizedEmail);
        b.HasIndex(x => x.PhoneNumber).IsUnique().HasFilter("[SoDienThoai] IS NOT NULL");
    }
}
