using BadmiBooking.Api.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace BadmiBooking.Api.Data.Configurations;

internal sealed class LockedSlotConfiguration : IEntityTypeConfiguration<LockedSlot>
{
    public void Configure(EntityTypeBuilder<LockedSlot> b)
    {
        b.ToTable("KHUNG_GIO_KHOA", "dbo");
        b.HasKey(x => x.Id);

        b.Property(x => x.Id).HasColumnName("MaKhoa");
        b.Property(x => x.CourtId).HasColumnName("MaSan").IsRequired();
        b.Property(x => x.Date).HasColumnName("Ngay").HasColumnType("date").IsRequired();
        b.Property(x => x.StartTime).HasColumnName("GioBatDau").HasColumnType("time(0)").IsRequired();
        b.Property(x => x.EndTime).HasColumnName("GioKetThuc").HasColumnType("time(0)").IsRequired();
        b.Property(x => x.Reason).HasColumnName("LyDo").HasMaxLength(300);
        b.Property(x => x.CreatedBy).HasColumnName("MaNguoiTao").IsRequired();
        b.Property(x => x.CreatedAt).HasColumnName("NgayTao").HasColumnType("datetime2(0)");

        b.HasOne(x => x.Court)
            .WithMany(c => c.LockedSlots)
            .HasForeignKey(x => x.CourtId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}
