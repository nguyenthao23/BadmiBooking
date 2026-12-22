using BadmiBooking.Api.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace BadmiBooking.Api.Data.Configurations;

internal sealed class OperatingHourConfiguration : IEntityTypeConfiguration<OperatingHour>
{
    public void Configure(EntityTypeBuilder<OperatingHour> b)
    {
        b.ToTable("GIO_HOAT_DONG", "dbo");
        b.HasKey(x => x.Id);

        b.Property(x => x.Id).HasColumnName("MaGioHoatDong");
        b.Property(x => x.FacilityId).HasColumnName("MaCoSo").IsRequired();
        b.Property(x => x.DayOfWeek).HasColumnName("Thu").IsRequired();
        b.Property(x => x.OpenTime).HasColumnName("GioMo").HasColumnType("time(0)").IsRequired();
        b.Property(x => x.CloseTime).HasColumnName("GioDong").HasColumnType("time(0)").IsRequired();
        b.Property(x => x.IsClosed).HasColumnName("DongCua").HasDefaultValue(false);

        b.HasOne(x => x.Facility)
            .WithMany(f => f.OperatingHours)
            .HasForeignKey(x => x.FacilityId)
            .OnDelete(DeleteBehavior.Cascade);

        b.HasIndex(x => new { x.FacilityId, x.DayOfWeek }).IsUnique();
    }
}
