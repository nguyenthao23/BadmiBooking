using BadmiBooking.Api.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace BadmiBooking.Api.Data.Configurations;

internal sealed class ReviewConfiguration : IEntityTypeConfiguration<Review>
{
    public void Configure(EntityTypeBuilder<Review> b)
    {
        b.ToTable("DANH_GIA", "dbo", table => table.UseSqlOutputClause(false));
        b.HasKey(x => x.Id);

        b.Property(x => x.Id).HasColumnName("MaDanhGia").HasConversion<long>().HasColumnType("bigint");
        b.Property(x => x.BookingId).HasColumnName("MaDat").HasConversion<long>().HasColumnType("bigint").IsRequired();
        b.Property(x => x.UserId).HasColumnName("MaTK").IsRequired();
        b.Property(x => x.Rating).HasColumnName("SoSao").IsRequired();
        b.Property(x => x.Comment).HasColumnName("NoiDung").HasMaxLength(1500);
        b.Ignore(x => x.IsVisible);
        b.Property(x => x.Status).HasColumnName("TrangThai").HasMaxLength(20).IsRequired().HasDefaultValue("HIEN_THI");
        b.Property(x => x.CreatedAt).HasColumnName("ThoiGian").HasColumnType("datetime2(0)");

        b.HasOne(x => x.Booking)
            .WithOne(b => b.Review)
            .HasForeignKey<Review>(x => x.BookingId)
            .OnDelete(DeleteBehavior.Cascade);

        b.HasOne(x => x.User)
            .WithMany(u => u.Reviews)
            .HasForeignKey(x => x.UserId)
            .OnDelete(DeleteBehavior.Restrict);

        b.HasIndex(x => x.BookingId).IsUnique();
    }
}
