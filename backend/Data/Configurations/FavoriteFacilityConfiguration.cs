using BadmiBooking.Api.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace BadmiBooking.Api.Data.Configurations;

internal sealed class FavoriteFacilityConfiguration : IEntityTypeConfiguration<FavoriteFacility>
{
    public void Configure(EntityTypeBuilder<FavoriteFacility> b)
    {
        b.ToTable("YEU_THICH_CO_SO", "dbo");
        b.HasKey(x => new { x.UserId, x.FacilityId });

        b.Property(x => x.UserId).HasColumnName("MaTK");
        b.Property(x => x.FacilityId).HasColumnName("MaCoSo");
        b.Property(x => x.SavedAt).HasColumnName("ThoiGian").HasColumnType("datetime2(0)");

        b.HasOne(x => x.User)
            .WithMany(u => u.FavoriteFacilities)
            .HasForeignKey(x => x.UserId)
            .OnDelete(DeleteBehavior.Cascade);

        b.HasOne(x => x.Facility)
            .WithMany(f => f.FavoritedByUsers)
            .HasForeignKey(x => x.FacilityId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}
