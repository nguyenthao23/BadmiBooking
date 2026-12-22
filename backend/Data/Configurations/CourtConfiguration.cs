using BadmiBooking.Api.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace BadmiBooking.Api.Data.Configurations;

internal sealed class CourtConfiguration : IEntityTypeConfiguration<Court>
{
    public void Configure(EntityTypeBuilder<Court> b)
    {
        b.ToTable("SAN", "dbo");
        b.HasKey(x => x.Id);

        b.Property(x => x.Id).HasColumnName("MaSan");
        b.Property(x => x.FacilityId).HasColumnName("MaCoSo").IsRequired();
        b.Property(x => x.Name).HasColumnName("TenSan").HasMaxLength(80).IsRequired();
        b.Property(x => x.CourtType).HasColumnName("LoaiSan").HasColumnType("nvarchar(50)").HasMaxLength(50).IsRequired().HasDefaultValue("TIEU_CHUAN");
        b.Property(x => x.DayPrice).HasColumnName("GiaBanNgay").HasPrecision(12, 2).IsRequired().HasDefaultValue(0);
        b.Property(x => x.NightPrice).HasColumnName("GiaBuoiToi").HasPrecision(12, 2).IsRequired().HasDefaultValue(0);
        b.Property(x => x.Status).HasColumnName("TrangThai").HasMaxLength(20).IsRequired().HasDefaultValue("HOAT_DONG");
        b.Property(x => x.DisplayOrder).HasColumnName("ThuTu").HasDefaultValue(1);
        b.Property(x => x.Note).HasColumnName("GhiChu").HasMaxLength(500);

        b.HasOne(x => x.Facility)
            .WithMany(f => f.Courts)
            .HasForeignKey(x => x.FacilityId)
            .OnDelete(DeleteBehavior.Restrict);

        b.HasIndex(x => new { x.FacilityId, x.Name }).IsUnique();
    }
}
