using BadmiBooking.Api.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace BadmiBooking.Api.Data.Configurations;

internal sealed class AdminAuditLogConfiguration : IEntityTypeConfiguration<AdminAuditLog>
{
    public void Configure(EntityTypeBuilder<AdminAuditLog> b)
    {
        b.ToTable("NHAT_KY_QUAN_TRI", "dbo");
        b.HasKey(x => x.Id);

        b.Property(x => x.Id).HasColumnName("MaNhatKy").HasConversion<long>().HasColumnType("bigint");
        b.Property(x => x.AdminId).HasColumnName("MaAdminXuLy");
        b.Property(x => x.Action).HasColumnName("HanhDong").HasMaxLength(60).IsRequired();
        b.Property(x => x.TargetTable).HasColumnName("DoiTuong").HasMaxLength(60);
        b.Property(x => x.TargetId).HasColumnName("MaDoiTuong").HasConversion<string>().HasMaxLength(100);
        b.Property(x => x.PreviousValue).HasColumnName("ChiTietJSON");
        b.Ignore(x => x.NewValue);
        b.Property(x => x.Timestamp).HasColumnName("ThoiGian").HasColumnType("datetime2(0)");

        b.HasOne(x => x.Admin)
            .WithMany()
            .HasForeignKey(x => x.AdminId)
            .OnDelete(DeleteBehavior.Restrict);
    }
}
