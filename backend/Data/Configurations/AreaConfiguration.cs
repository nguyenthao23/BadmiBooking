using BadmiBooking.Api.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace BadmiBooking.Api.Data.Configurations;

internal sealed class AreaConfiguration : IEntityTypeConfiguration<Area>
{
    public void Configure(EntityTypeBuilder<Area> b)
    {
        b.ToTable("KHU_VUC", "dbo");
        b.HasKey(x => x.Id);

        b.Property(x => x.Id).HasColumnName("MaKhuVuc");
        b.Property(x => x.Name).HasColumnName("TenKhuVuc").HasMaxLength(100).IsRequired();
        // The SQL schema stores only MaKhuVuc, TenKhuVuc and TrangThai.
        b.Ignore(x => x.DisplayOrder);
        b.Property(x => x.Status).HasColumnName("TrangThai").IsRequired().HasDefaultValue(true);

        b.HasIndex(x => x.Name).IsUnique();
    }
}
