using BadmiBooking.Api.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace BadmiBooking.Api.Data.Configurations;

internal sealed class BookingConfiguration : IEntityTypeConfiguration<Booking>
{
    public void Configure(EntityTypeBuilder<Booking> b)
    {
        b.ToTable("LICH_DAT", "dbo", table => table.UseSqlOutputClause(false));
        b.HasKey(x => x.Id);

        b.Property(x => x.Id).HasColumnName("MaDat").HasConversion<long>().HasColumnType("bigint");
        b.Property(x => x.Code).HasColumnName("MaDatCode").HasMaxLength(30).ValueGeneratedOnAddOrUpdate();
        b.Property(x => x.CourtId).HasColumnName("MaSan").IsRequired();
        b.Property(x => x.UserId).HasColumnName("MaTK");
        b.Property(x => x.UseDate).HasColumnName("NgaySuDung").HasColumnType("date").IsRequired();
        b.Property(x => x.StartTime).HasColumnName("GioBatDau").HasColumnType("time(0)").IsRequired();
        b.Property(x => x.EndTime).HasColumnName("GioKetThuc").HasColumnType("time(0)").IsRequired();
        b.Property(x => x.TotalAmount).HasColumnName("TongTien").HasPrecision(12, 2).IsRequired();
        b.Property(x => x.PriceBreakdownJson).HasColumnName("ChiTietGiaJSON").HasColumnType("nvarchar(max)");
        b.Property(x => x.BookingType).HasColumnName("LoaiDat").HasMaxLength(10).IsRequired().HasDefaultValue("ONLINE");
        b.Property(x => x.OfflineCustomerName).HasColumnName("TenKhachOffline").HasMaxLength(120);
        b.Property(x => x.OfflineCustomerPhone).HasColumnName("SDTKhachOffline").HasMaxLength(20);
        b.Property(x => x.Note).HasColumnName("GhiChu").HasMaxLength(500);
        b.Property(x => x.Status).HasColumnName("TrangThai").HasMaxLength(25).IsRequired().HasDefaultValue("CHO_XAC_NHAN");
        b.Property(x => x.PaymentStatus).HasColumnName("TrangThaiThanhToan").HasMaxLength(25).IsRequired().HasDefaultValue("CHUA_THANH_TOAN");
        b.Property(x => x.BookingTime).HasColumnName("ThoiGianDat").HasColumnType("datetime2(0)");
        b.Property(x => x.CreatedBy).HasColumnName("MaNguoiTao").IsRequired();
        b.Property(x => x.CheckInBy).HasColumnName("MaNguoiCheckIn");
        b.Property(x => x.CheckInAt).HasColumnName("ThoiGianCheckIn").HasColumnType("datetime2(0)");
        b.Property(x => x.HoldExpiresAt).HasColumnName("HetHanGiuCho").HasColumnType("datetime2(0)");
        b.Property(x => x.OwnerConfirmationExpiresAt).HasColumnName("HetHanXacNhanChuSan").HasColumnType("datetime2(0)");
        b.Property(x => x.IdempotencyKey).HasColumnName("IdempotencyKey").HasMaxLength(100);
        b.Property(x => x.CancellationReason).HasColumnName("LyDoHuy").HasMaxLength(500);

        b.HasOne(x => x.Court)
            .WithMany(c => c.Bookings)
            .HasForeignKey(x => x.CourtId)
            .OnDelete(DeleteBehavior.Restrict);

        b.HasOne(x => x.User)
            .WithMany(u => u.Bookings)
            .HasForeignKey(x => x.UserId)
            .OnDelete(DeleteBehavior.Restrict);

        b.HasOne(x => x.Review)
            .WithOne(r => r.Booking)
            .HasForeignKey<Review>(r => r.BookingId)
            .OnDelete(DeleteBehavior.Cascade);

        b.HasOne(x => x.MatchSession)
            .WithOne(m => m.Booking)
            .HasForeignKey<MatchSession>(m => m.BookingId)
            .OnDelete(DeleteBehavior.Restrict);

        b.HasIndex(x => x.IdempotencyKey).IsUnique().HasFilter("[IdempotencyKey] IS NOT NULL");
        b.HasIndex(x => x.Code).IsUnique().HasFilter("[MaDatCode] IS NOT NULL");
    }
}
