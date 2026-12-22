using BadmiBooking.Api.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace BadmiBooking.Api.Data.Configurations;

internal sealed class BookingStatusHistoryConfiguration : IEntityTypeConfiguration<BookingStatusHistory>
{
    public void Configure(EntityTypeBuilder<BookingStatusHistory> b)
    {
        b.ToTable("LICH_SU_TRANG_THAI_DAT", "dbo");
        b.HasKey(x => x.Id);

        b.Property(x => x.Id).HasColumnName("MaLichSu").HasConversion<long>().HasColumnType("bigint");
        b.Property(x => x.BookingId).HasColumnName("MaDat").HasConversion<long>().HasColumnType("bigint").IsRequired();
        b.Property(x => x.PreviousStatus).HasColumnName("TrangThaiCu").HasMaxLength(24);
        b.Property(x => x.NewStatus).HasColumnName("TrangThaiMoi").HasMaxLength(24).IsRequired();
        b.Property(x => x.ChangedBy).HasColumnName("MaNguoiThucHien");
        b.Property(x => x.Reason).HasColumnName("LyDo").HasMaxLength(500);
        b.Property(x => x.ChangedAt).HasColumnName("ThoiGian").HasColumnType("datetime2(0)");

        b.HasOne(x => x.Booking)
            .WithMany(b => b.StatusHistories)
            .HasForeignKey(x => x.BookingId)
            .OnDelete(DeleteBehavior.Cascade);

        b.HasOne(x => x.ChangedByUser)
            .WithMany()
            .HasForeignKey(x => x.ChangedBy)
            .OnDelete(DeleteBehavior.Restrict);
    }
}
