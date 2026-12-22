using BadmiBooking.Api.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace BadmiBooking.Api.Data.Configurations;

internal sealed class MatchParticipantConfiguration : IEntityTypeConfiguration<MatchParticipant>
{
    public void Configure(EntityTypeBuilder<MatchParticipant> b)
    {
        b.ToTable("THAM_GIA_GHEP_SAN", "dbo", table => table.UseSqlOutputClause(false));
        b.HasKey(x => new { x.MatchSessionId, x.UserId });

        b.Property(x => x.MatchSessionId).HasColumnName("MaPhien").HasConversion<long>().HasColumnType("bigint");
        b.Property(x => x.UserId).HasColumnName("MaTK");
        b.Property(x => x.Role).HasColumnName("VaiTro").HasMaxLength(20).IsRequired().HasDefaultValue("THANH_VIEN");
        b.Property(x => x.Status).HasColumnName("TrangThai").HasMaxLength(25).IsRequired().HasDefaultValue("CHO_DUYET");
        b.Property(x => x.Message).HasColumnName("LoiNhan").HasMaxLength(500);
        b.Property(x => x.JoinedAt).HasColumnName("ThoiGianThamGia").HasColumnType("datetime2(0)");
        b.Property(x => x.ApprovedAt).HasColumnName("ThoiGianDuyet").HasColumnType("datetime2(0)");

        b.HasOne(x => x.MatchSession)
            .WithMany(m => m.Participants)
            .HasForeignKey(x => x.MatchSessionId)
            .OnDelete(DeleteBehavior.Cascade);

        b.HasOne(x => x.User)
            .WithMany(u => u.MatchParticipations)
            .HasForeignKey(x => x.UserId)
            .OnDelete(DeleteBehavior.Restrict);
    }
}
