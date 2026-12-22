using BadmiBooking.Api.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace BadmiBooking.Api.Data.Configurations;

internal sealed class FacilityConfiguration : IEntityTypeConfiguration<Facility>
{
    public void Configure(EntityTypeBuilder<Facility> b)
    {
        b.ToTable("CO_SO_SAN", "dbo", t => t.UseSqlOutputClause(false));
        b.HasKey(x => x.Id);

        b.Property(x => x.Id).HasColumnName("MaCoSo");
        b.Property(x => x.Name).HasColumnName("TenCoSo").HasMaxLength(180).IsRequired();
        b.Property(x => x.Address).HasColumnName("DiaChiChiTiet").HasMaxLength(300).IsRequired();
        b.Property(x => x.PhoneNumber).HasColumnName("SoDienThoai").HasMaxLength(20);
        b.Property(x => x.Description).HasColumnName("MoTa");
        b.Property(x => x.ImageUrl).HasColumnName("HinhAnh").HasMaxLength(1000);
        b.Property(x => x.PriceCutoffTime).HasColumnName("GioDoiGia").HasColumnType("time(0)").HasDefaultValue(new TimeSpan(17, 0, 0));
        b.Property(x => x.BankName).HasColumnName("TenNganHang").HasMaxLength(100);
        b.Property(x => x.BankAccountNumber).HasColumnName("SoTaiKhoanNH").HasMaxLength(50);
        b.Property(x => x.BankAccountHolder).HasColumnName("ChuTaiKhoanNH").HasMaxLength(120);
        b.Property(x => x.AreaId).HasColumnName("MaKhuVuc").IsRequired();
        b.Property(x => x.OwnerId).HasColumnName("MaChuSan").IsRequired();
        b.Property(x => x.ApprovalStatus).HasColumnName("TrangThaiDuyet").HasMaxLength(20).IsRequired().HasDefaultValue("CHO_DUYET");
        b.Property(x => x.OperatingStatus).HasColumnName("TrangThaiHoatDong").HasMaxLength(20).IsRequired().HasDefaultValue("HOAT_DONG");
        b.Property(x => x.CreatedAt).HasColumnName("NgayTao").HasColumnType("datetime2(0)");

        b.HasOne(x => x.Area)
            .WithMany(a => a.Facilities)
            .HasForeignKey(x => x.AreaId)
            .OnDelete(DeleteBehavior.Restrict);

        b.HasOne(x => x.Owner)
            .WithMany(u => u.OwnedFacilities)
            .HasForeignKey(x => x.OwnerId)
            .OnDelete(DeleteBehavior.Restrict);
    }
}
