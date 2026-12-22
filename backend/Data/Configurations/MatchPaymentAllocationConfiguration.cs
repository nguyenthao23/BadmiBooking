using BadmiBooking.Api.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace BadmiBooking.Api.Data.Configurations;

internal sealed class MatchPaymentAllocationConfiguration : IEntityTypeConfiguration<MatchPaymentAllocation>
{
    public void Configure(EntityTypeBuilder<MatchPaymentAllocation> b)
    {
        b.ToTable("PHAN_BO_THANH_TOAN_GHEP_SAN", "dbo");
        b.HasKey(x => x.Id);
        b.Property(x => x.Id).HasColumnName("MaPhanBo");
        b.Property(x => x.MatchSessionId).HasColumnName("MaPhien").HasConversion<long>().HasColumnType("bigint");
        b.Property(x => x.BookingId).HasColumnName("MaDat").HasConversion<long>().HasColumnType("bigint");
        b.Property(x => x.UserId).HasColumnName("MaTK");
        b.Property(x => x.Amount).HasColumnName("SoTienPhaiTra").HasPrecision(12, 2);
        b.Property(x => x.Status).HasColumnName("TrangThai").HasMaxLength(24).IsRequired();
        b.Property(x => x.PaymentDeadline).HasColumnName("HanThanhToan").HasColumnType("datetime2(0)");
        b.Property(x => x.CreatedAt).HasColumnName("ThoiGianTao").HasColumnType("datetime2(0)");
        b.Property(x => x.PaidAt).HasColumnName("ThoiGianThanhToan").HasColumnType("datetime2(0)");
        b.HasOne(x => x.MatchSession).WithMany().HasForeignKey(x => x.MatchSessionId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne(x => x.Booking).WithMany().HasForeignKey(x => x.BookingId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne(x => x.User).WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Restrict);
        b.HasIndex(x => new { x.MatchSessionId, x.UserId }).IsUnique();
        b.HasIndex(x => new { x.Status, x.PaymentDeadline });
    }
}
