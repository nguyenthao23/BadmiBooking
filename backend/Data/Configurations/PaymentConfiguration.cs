using BadmiBooking.Api.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace BadmiBooking.Api.Data.Configurations;

internal sealed class PaymentConfiguration : IEntityTypeConfiguration<Payment>
{
    public void Configure(EntityTypeBuilder<Payment> b)
    {
        b.ToTable("THANH_TOAN", "dbo", table => table.UseSqlOutputClause(false));
        b.HasKey(x => x.Id);

        b.Property(x => x.Id).HasColumnName("MaThanhToan").HasConversion<long>().HasColumnType("bigint");
        b.Property(x => x.BookingId).HasColumnName("MaDat").HasConversion<long>().HasColumnType("bigint").IsRequired();
        b.Property(x => x.Amount).HasColumnName("SoTien").HasPrecision(12, 2).IsRequired();
        b.Property(x => x.Method).HasColumnName("PhuongThuc").HasMaxLength(30).IsRequired().HasDefaultValue("CHUYEN_KHOAN");
        b.Property(x => x.ExternalTransactionId).HasColumnName("MaGiaoDich").HasMaxLength(120);
        b.Property(x => x.Note).HasColumnName("GhiChu").HasMaxLength(500);
        b.Property(x => x.Status).HasColumnName("TrangThai").HasMaxLength(25).IsRequired().HasDefaultValue("CHO_XAC_NHAN");
        b.Property(x => x.Provider).HasColumnName("NhaCungCap").HasMaxLength(20).IsRequired().HasDefaultValue("MANUAL");
        b.Property(x => x.MerchantReference).HasColumnName("MerchantReference").HasMaxLength(100);
        b.Property(x => x.ProviderTransactionId).HasColumnName("MaGiaoDichNhaCungCap").HasMaxLength(100);
        b.Property(x => x.BankCode).HasColumnName("MaNganHang").HasMaxLength(30);
        b.Property(x => x.ProviderResponseCode).HasColumnName("MaPhanHoiNhaCungCap").HasMaxLength(20);
        b.Property(x => x.ProviderTransactionStatus).HasColumnName("TrangThaiGiaoDichNhaCungCap").HasMaxLength(20);
        b.Property(x => x.ExpiresAt).HasColumnName("HetHanThanhToan").HasColumnType("datetime2(0)");
        b.Property(x => x.IdempotencyKey).HasColumnName("IdempotencyKey").HasMaxLength(100);
        b.Property(x => x.CreatedBy).HasColumnName("MaNguoiTao");
        b.Property(x => x.MatchPaymentAllocationId).HasColumnName("MaPhanBoGhepSan");
        b.Property(x => x.UpdatedAt).HasColumnName("ThoiGianCapNhat").HasColumnType("datetime2(0)");
        b.Property(x => x.CreatedAt).HasColumnName("ThoiGianTao").HasColumnType("datetime2(0)");
        b.Property(x => x.PaidAt).HasColumnName("ThoiGianThanhCong").HasColumnType("datetime2(0)");

        b.HasIndex(x => x.MatchPaymentAllocationId).HasFilter("[MaPhanBoGhepSan] IS NOT NULL");
        b.HasIndex(x => x.MerchantReference).IsUnique().HasFilter("[MerchantReference] IS NOT NULL");
        b.HasIndex(x => x.IdempotencyKey).IsUnique().HasFilter("[IdempotencyKey] IS NOT NULL");
        b.HasIndex(x => new { x.Provider, x.ProviderTransactionId }).IsUnique()
            .HasFilter("[MaGiaoDichNhaCungCap] IS NOT NULL AND [NhaCungCap] = 'VNPAY'");

        b.HasOne(x => x.Booking)
            .WithMany(b => b.Payments)
            .HasForeignKey(x => x.BookingId)
            .OnDelete(DeleteBehavior.Restrict);

        b.HasOne(x => x.MatchPaymentAllocation)
            .WithMany()
            .HasForeignKey(x => x.MatchPaymentAllocationId)
            .OnDelete(DeleteBehavior.Restrict);
    }
}
