using BadmiBooking.Api.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace BadmiBooking.Api.Data.Configurations;

internal sealed class MatchSessionConfiguration : IEntityTypeConfiguration<MatchSession>
{
    public void Configure(EntityTypeBuilder<MatchSession> b)
    {
        b.ToTable("PHIEN_GHEP_SAN", "dbo", table => table.UseSqlOutputClause(false));
        b.HasKey(x => x.Id);

        b.Property(x => x.Id).HasColumnName("MaPhien").HasConversion<long>().HasColumnType("bigint");
        b.Property(x => x.BookingId).HasColumnName("MaDat").HasConversion<long>().HasColumnType("bigint").IsRequired();
        b.Property(x => x.HostUserId).HasColumnName("MaTKNguoiTao").IsRequired();
        b.Property(x => x.TotalSlots).HasColumnName("SoNguoiCan").IsRequired();
        b.Property(x => x.MinimumSlots).HasColumnName("SoNguoiToiThieu").IsRequired().HasDefaultValue((byte)2);
        b.Ignore(x => x.CurrentSlots);
        b.Property(x => x.RequiredSkill).HasColumnName("TrinhDo").HasMaxLength(50);
        b.Property(x => x.EstimatedFeePerPerson).HasColumnName("ChiPhiUocTinhMoiNguoi").HasPrecision(12, 2);
        b.Property(x => x.Description).HasColumnName("MoTa").HasMaxLength(500);
        b.Property(x => x.Status).HasColumnName("TrangThai").HasMaxLength(20).IsRequired().HasDefaultValue("MO");
        b.Property(x => x.CreatedAt).HasColumnName("ThoiGianTao").HasColumnType("datetime2(0)");

        b.HasOne(x => x.Booking)
            .WithOne(b => b.MatchSession)
            .HasForeignKey<MatchSession>(x => x.BookingId)
            .OnDelete(DeleteBehavior.Restrict);

        b.HasOne(x => x.HostUser)
            .WithMany(u => u.HostedMatchSessions)
            .HasForeignKey(x => x.HostUserId)
            .OnDelete(DeleteBehavior.Restrict);

        b.HasIndex(x => x.BookingId).IsUnique();
    }
}
