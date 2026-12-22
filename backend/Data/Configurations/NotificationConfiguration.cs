using BadmiBooking.Api.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace BadmiBooking.Api.Data.Configurations;

internal sealed class NotificationConfiguration : IEntityTypeConfiguration<Notification>
{
    public void Configure(EntityTypeBuilder<Notification> b)
    {
        b.ToTable("THONG_BAO", "dbo");
        b.HasKey(x => x.Id);

        b.Property(x => x.Id).HasColumnName("MaThongBao").HasConversion<long>().HasColumnType("bigint");
        b.Property(x => x.UserId).HasColumnName("MaTK").IsRequired();
        b.Property(x => x.Title).HasColumnName("TieuDe").HasMaxLength(200).IsRequired();
        b.Property(x => x.Content).HasColumnName("NoiDung").HasMaxLength(1000).IsRequired();
        b.Property(x => x.Type).HasColumnName("LoaiThongBao").HasMaxLength(40).IsRequired();
        b.Property(x => x.ActionUrl).HasColumnName("DuongDan").HasMaxLength(500);
        b.Property(x => x.IsRead).HasColumnName("DaDoc").HasDefaultValue(false);
        b.Property(x => x.CreatedAt).HasColumnName("ThoiGianTao").HasColumnType("datetime2(0)");

        b.HasOne(x => x.User)
            .WithMany(u => u.Notifications)
            .HasForeignKey(x => x.UserId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}
