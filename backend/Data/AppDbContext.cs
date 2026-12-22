using BadmiBooking.Api.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace BadmiBooking.Api.Data;

public sealed class AppDbContext(DbContextOptions<AppDbContext> options) : DbContext(options), IUnitOfWork
{
    public DbSet<UserRole> UserRoles => Set<UserRole>();
    public DbSet<UserAccount> UserAccounts => Set<UserAccount>();
    public DbSet<UserRoleMapping> UserRoleMappings => Set<UserRoleMapping>();
    public DbSet<UserToken> UserTokens => Set<UserToken>();
    public DbSet<Area> Areas => Set<Area>();
    public DbSet<Facility> Facilities => Set<Facility>();
    public DbSet<OperatingHour> OperatingHours => Set<OperatingHour>();
    public DbSet<Court> Courts => Set<Court>();
    public DbSet<LockedSlot> LockedSlots => Set<LockedSlot>();
    public DbSet<Booking> Bookings => Set<Booking>();
    public DbSet<BookingStatusHistory> BookingStatusHistories => Set<BookingStatusHistory>();
    public DbSet<Payment> Payments => Set<Payment>();
    public DbSet<MatchSession> MatchSessions => Set<MatchSession>();
    public DbSet<MatchParticipant> MatchParticipants => Set<MatchParticipant>();
    public DbSet<MatchPaymentAllocation> MatchPaymentAllocations => Set<MatchPaymentAllocation>();
    public DbSet<Review> Reviews => Set<Review>();
    public DbSet<FavoriteFacility> FavoriteFacilities => Set<FavoriteFacility>();
    public DbSet<Notification> Notifications => Set<Notification>();
    public DbSet<AdminAuditLog> AdminAuditLogs => Set<AdminAuditLog>();
    public DbSet<VenueDocument> VenueDocuments => Set<VenueDocument>();
    public DbSet<VenueApprovalHistory> VenueApprovalHistories => Set<VenueApprovalHistory>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);
        modelBuilder.ApplyConfigurationsFromAssembly(typeof(AppDbContext).Assembly);
        modelBuilder.Seed();
    }
}
