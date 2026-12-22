using BadmiBooking.Api.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace BadmiBooking.Api.Data;

public static class ModelBuilderExtensions
{
    // PBKDF2 hash for password "Password123@"
    private const string SamplePasswordHash = "AQAAAAIAAYagAAAAEKLzVblZfRxv5B447aUgolnqXrAs1vV75/fv2lGh6wfxxYQeq8DWNZPVZiLZ7VhKeg==";
    private static readonly DateTime SeedCreatedAt = new(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc);

    public static void Seed(this ModelBuilder modelBuilder)
    {
        // 1. Roles
        modelBuilder.Entity<UserRole>().HasData(
            new UserRole { Id = 1, Name = "KHACH_HANG", NormalizedName = "KHACH_HANG", ConcurrencyStamp = "f2a3c4d5-1111-2222-3333-444455556661" },
            new UserRole { Id = 2, Name = "CHU_SAN", NormalizedName = "CHU_SAN", ConcurrencyStamp = "f2a3c4d5-1111-2222-3333-444455556662" },
            new UserRole { Id = 3, Name = "ADMIN", NormalizedName = "ADMIN", ConcurrencyStamp = "f2a3c4d5-1111-2222-3333-444455556663" }
        );

        // 2. Users
        modelBuilder.Entity<UserAccount>().HasData(
            new UserAccount
            {
                Id = 1,
                FullName = "Quản Trị Viên Hệ Thống",
                Email = "admin@badmi.vn",
                NormalizedEmail = "ADMIN@BADMI.VN",
                UserName = "admin@badmi.vn",
                NormalizedUserName = "ADMIN@BADMI.VN",
                PasswordHash = SamplePasswordHash,
                PhoneNumber = "0905000001",
                Role = "ADMIN",
                Status = "HOAT_DONG",
                SecurityStamp = "d4e5f6a1-b2c3-4444-5555-666677778881",
                ConcurrencyStamp = "d4e5f6a1-b2c3-4444-5555-666677778881",
                CreatedAt = SeedCreatedAt
            },
            new UserAccount
            {
                Id = 2,
                FullName = "Nguyễn Hưng (Chủ Sân)",
                Email = "tuyenson@badmi.vn",
                NormalizedEmail = "TUYENSON@BADMI.VN",
                UserName = "tuyenson@badmi.vn",
                NormalizedUserName = "TUYENSON@BADMI.VN",
                PasswordHash = SamplePasswordHash,
                PhoneNumber = "0905123888",
                Role = "CHU_SAN",
                Status = "HOAT_DONG",
                SecurityStamp = "d4e5f6a1-b2c3-4444-5555-666677778882",
                ConcurrencyStamp = "d4e5f6a1-b2c3-4444-5555-666677778882",
                CreatedAt = SeedCreatedAt
            },
            new UserAccount
            {
                Id = 3,
                FullName = "Trần Minh Đức (Khách)",
                Email = "khachhang@badmi.vn",
                NormalizedEmail = "KHACHHANG@BADMI.VN",
                UserName = "khachhang@badmi.vn",
                NormalizedUserName = "KHACHHANG@BADMI.VN",
                PasswordHash = SamplePasswordHash,
                PhoneNumber = "0905987654",
                Role = "KHACH_HANG",
                Status = "HOAT_DONG",
                SecurityStamp = "d4e5f6a1-b2c3-4444-5555-666677778883",
                ConcurrencyStamp = "d4e5f6a1-b2c3-4444-5555-666677778883",
                CreatedAt = SeedCreatedAt
            }
        );

        // 3. User Role Mappings
        modelBuilder.Entity<UserRoleMapping>().HasData(
            new UserRoleMapping { UserId = 1, RoleId = 3 },
            new UserRoleMapping { UserId = 2, RoleId = 2 },
            new UserRoleMapping { UserId = 3, RoleId = 1 }
        );

        // 4. Areas
        modelBuilder.Entity<Area>().HasData(
            new Area { Id = 1, Name = "Hải Châu", Status = true },
            new Area { Id = 2, Name = "Thanh Khê", Status = true },
            new Area { Id = 3, Name = "Cẩm Lệ", Status = true },
            new Area { Id = 4, Name = "Sơn Trà", Status = true },
            new Area { Id = 5, Name = "Ngũ Hành Sơn", Status = true },
            new Area { Id = 6, Name = "Liên Chiểu", Status = true }
        );

        // 5. Facilities
        modelBuilder.Entity<Facility>().HasData(
            new Facility
            {
                Id = 1,
                Name = "CLB Cầu Lông Tuyên Sơn",
                Address = "Đường 2/9, Phường Hòa Cường Bắc",
                AreaId = 3,
                OwnerId = 2,
                PhoneNumber = "0905123888",
                Description = "Cụm sân tiêu chuẩn 12 thảm BWF chất lượng cao, đèn chống lóa.",
                ImageUrl = "/uploads/venues/venue_card_1.jpg",
                ApprovalStatus = "DA_DUYET",
                OperatingStatus = "HOAT_DONG",
                CreatedAt = SeedCreatedAt
            },
            new Facility
            {
                Id = 2,
                Name = "CLB Cầu Lông Chi Lăng",
                Address = "38 Ngô Gia Tự, Phường Hải Châu 1",
                AreaId = 1,
                OwnerId = 2,
                PhoneNumber = "0905222333",
                Description = "Vị trí trung tâm thành phố, khán đài rộng rãi.",
                ImageUrl = "/uploads/venues/venue_card_2.jpg",
                ApprovalStatus = "DA_DUYET",
                OperatingStatus = "HOAT_DONG",
                CreatedAt = SeedCreatedAt
            },
            new Facility
            {
                Id = 3,
                Name = "Sân Cầu Lông Kỳ Đồng",
                Address = "Kỳ Đồng, Quận Thanh Khê",
                AreaId = 2,
                OwnerId = 2,
                PhoneNumber = "0905333444",
                Description = "Sân thảm êm ái, bãi xe ô tô thuận tiện.",
                ImageUrl = "/uploads/venues/venue_card_3.jpg",
                ApprovalStatus = "DA_DUYET",
                OperatingStatus = "HOAT_DONG",
                CreatedAt = SeedCreatedAt
            }
        );

        // 6. Courts (12 sân cho CLB Tuyên Sơn)
        modelBuilder.Entity<Court>().HasData(
            new Court { Id = 1, FacilityId = 1, Name = "Sân 1 (VIP)", DayPrice = 90000, NightPrice = 140000, Status = "HOAT_DONG" },
            new Court { Id = 2, FacilityId = 1, Name = "Sân 2", DayPrice = 80000, NightPrice = 120000, Status = "HOAT_DONG" },
            new Court { Id = 3, FacilityId = 1, Name = "Sân 3", DayPrice = 80000, NightPrice = 120000, Status = "HOAT_DONG" },
            new Court { Id = 4, FacilityId = 1, Name = "Sân 4", DayPrice = 80000, NightPrice = 120000, Status = "HOAT_DONG" },
            new Court { Id = 5, FacilityId = 1, Name = "Sân 5", DayPrice = 80000, NightPrice = 120000, Status = "HOAT_DONG" },
            new Court { Id = 6, FacilityId = 1, Name = "Sân 6", DayPrice = 80000, NightPrice = 120000, Status = "HOAT_DONG" },
            new Court { Id = 7, FacilityId = 1, Name = "Sân 7", DayPrice = 80000, NightPrice = 120000, Status = "HOAT_DONG" },
            new Court { Id = 8, FacilityId = 1, Name = "Sân 8", DayPrice = 80000, NightPrice = 120000, Status = "HOAT_DONG" },
            new Court { Id = 9, FacilityId = 1, Name = "Sân 9", DayPrice = 80000, NightPrice = 120000, Status = "HOAT_DONG" },
            new Court { Id = 10, FacilityId = 1, Name = "Sân 10", DayPrice = 80000, NightPrice = 120000, Status = "HOAT_DONG" },
            new Court { Id = 11, FacilityId = 1, Name = "Sân 11", DayPrice = 80000, NightPrice = 120000, Status = "HOAT_DONG" },
            new Court { Id = 12, FacilityId = 1, Name = "Sân 12", DayPrice = 80000, NightPrice = 120000, Status = "HOAT_DONG" }
        );

        // 10. Operating Hours (CLB Tuyên Sơn mở cả tuần từ 05:00 đến 22:00)
        modelBuilder.Entity<OperatingHour>().HasData(
            new OperatingHour { Id = 1, FacilityId = 1, DayOfWeek = 1, OpenTime = new TimeSpan(5, 0, 0), CloseTime = new TimeSpan(22, 0, 0), IsClosed = false },
            new OperatingHour { Id = 2, FacilityId = 1, DayOfWeek = 2, OpenTime = new TimeSpan(5, 0, 0), CloseTime = new TimeSpan(22, 0, 0), IsClosed = false },
            new OperatingHour { Id = 3, FacilityId = 1, DayOfWeek = 3, OpenTime = new TimeSpan(5, 0, 0), CloseTime = new TimeSpan(22, 0, 0), IsClosed = false },
            new OperatingHour { Id = 4, FacilityId = 1, DayOfWeek = 4, OpenTime = new TimeSpan(5, 0, 0), CloseTime = new TimeSpan(22, 0, 0), IsClosed = false },
            new OperatingHour { Id = 5, FacilityId = 1, DayOfWeek = 5, OpenTime = new TimeSpan(5, 0, 0), CloseTime = new TimeSpan(22, 0, 0), IsClosed = false },
            new OperatingHour { Id = 6, FacilityId = 1, DayOfWeek = 6, OpenTime = new TimeSpan(5, 0, 0), CloseTime = new TimeSpan(22, 0, 0), IsClosed = false },
            new OperatingHour { Id = 7, FacilityId = 1, DayOfWeek = 7, OpenTime = new TimeSpan(5, 0, 0), CloseTime = new TimeSpan(22, 0, 0), IsClosed = false }
        );
    }
}
