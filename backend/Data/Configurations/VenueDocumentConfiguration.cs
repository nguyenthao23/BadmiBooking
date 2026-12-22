using BadmiBooking.Api.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace BadmiBooking.Api.Data.Configurations;

internal sealed class VenueDocumentConfiguration : IEntityTypeConfiguration<VenueDocument>
{
    public void Configure(EntityTypeBuilder<VenueDocument> b)
    {
        b.ToTable("HO_SO_CO_SO", "dbo");
        b.HasKey(x => x.Id);
        b.Property(x => x.Id).HasColumnName("MaHoSo").HasConversion<long>().HasColumnType("bigint");
        b.Property(x => x.FacilityId).HasColumnName("MaCoSo");
        b.Property(x => x.DocumentType).HasColumnName("LoaiTaiLieu").HasMaxLength(40).IsUnicode(false);
        b.Property(x => x.StoragePath).HasColumnName("DuongDanTep").HasMaxLength(1000);
        b.Property(x => x.Status).HasColumnName("TrangThai").HasMaxLength(20).IsUnicode(false);
        b.Property(x => x.ReviewedBy).HasColumnName("MaAdminXuLy");
        b.Property(x => x.RejectionReason).HasColumnName("LyDoTuChoi").HasMaxLength(500);
        b.Property(x => x.UploadedAt).HasColumnName("NgayTaiLen").HasColumnType("datetime2(0)");
        b.Property(x => x.ReviewedAt).HasColumnName("NgayXuLy").HasColumnType("datetime2(0)");
        b.HasOne<Facility>().WithMany().HasForeignKey(x => x.FacilityId).OnDelete(DeleteBehavior.Restrict);
    }
}

internal sealed class VenueApprovalHistoryConfiguration : IEntityTypeConfiguration<VenueApprovalHistory>
{
    public void Configure(EntityTypeBuilder<VenueApprovalHistory> b)
    {
        b.ToTable("LICH_SU_DUYET_CO_SO", "dbo");
        b.HasKey(x => x.Id);
        b.Property(x => x.Id).HasColumnName("MaLichSu").HasConversion<long>().HasColumnType("bigint");
        b.Property(x => x.FacilityId).HasColumnName("MaCoSo");
        b.Property(x => x.PreviousStatus).HasColumnName("TrangThaiCu").HasMaxLength(20).IsUnicode(false);
        b.Property(x => x.NewStatus).HasColumnName("TrangThaiMoi").HasMaxLength(20).IsUnicode(false);
        b.Property(x => x.AdminId).HasColumnName("MaAdminXuLy");
        b.Property(x => x.Reason).HasColumnName("LyDo").HasMaxLength(500);
        b.Property(x => x.ChangedAt).HasColumnName("ThoiGian").HasColumnType("datetime2(0)");
        b.HasOne<Facility>().WithMany().HasForeignKey(x => x.FacilityId).OnDelete(DeleteBehavior.Restrict);
    }
}
