using BadmiBooking.Api.Domain.Common;
using BadmiBooking.Api.Domain.Enums;

namespace BadmiBooking.Api.Domain.Entities;

public sealed class UserAccount : AuditableEntity
{
    public string FullName { get; set; } = string.Empty;
    public string Email { get; set; } = string.Empty;
    public string? PasswordHash { get; set; }
    public string? PhoneNumber { get; set; }
    public string? AvatarUrl { get; set; }
    public string Role { get; set; } = UserRoleType.Customer;
    public string Status { get; set; } = "HOAT_DONG";

    public string? UserName { get; set; }
    public string? NormalizedUserName { get; set; }
    public string? NormalizedEmail { get; set; }
    public bool EmailConfirmed { get; set; }
    public string SecurityStamp { get; set; } = string.Empty;
    public string ConcurrencyStamp { get; set; } = string.Empty;
    public bool PhoneNumberConfirmed { get; set; }
    public bool TwoFactorEnabled { get; set; }
    public DateTimeOffset? LockoutEnd { get; set; }
    public bool LockoutEnabled { get; set; } = true;
    public int AccessFailedCount { get; set; }

    public ICollection<UserRoleMapping> RoleMappings { get; set; } = new List<UserRoleMapping>();
    public ICollection<UserToken> Tokens { get; set; } = new List<UserToken>();
    public ICollection<Booking> Bookings { get; set; } = new List<Booking>();
    public ICollection<Facility> OwnedFacilities { get; set; } = new List<Facility>();
    public ICollection<FavoriteFacility> FavoriteFacilities { get; set; } = new List<FavoriteFacility>();
    public ICollection<Notification> Notifications { get; set; } = new List<Notification>();
    public ICollection<MatchSession> HostedMatchSessions { get; set; } = new List<MatchSession>();
    public ICollection<MatchParticipant> MatchParticipations { get; set; } = new List<MatchParticipant>();
    public ICollection<Review> Reviews { get; set; } = new List<Review>();

    public bool IsActive => string.Equals(Status, "HOAT_DONG", StringComparison.OrdinalIgnoreCase);

    public bool IsLockedOut(DateTimeOffset now)
        => LockoutEnabled && LockoutEnd.HasValue && LockoutEnd.Value > now;

    public bool HasExpiredLockout(DateTimeOffset now)
        => LockoutEnabled && LockoutEnd.HasValue && LockoutEnd.Value <= now;

    public bool MatchesRole(string? requestedRole)
        => requestedRole is null || string.Equals(Role, requestedRole, StringComparison.OrdinalIgnoreCase);

    public static UserAccount Create(
        string fullName,
        string email,
        string passwordHash,
        string role,
        string? phone)
    {
        return new UserAccount
        {
            FullName = fullName,
            Email = email,
            UserName = email,
            NormalizedEmail = email.ToUpperInvariant(),
            NormalizedUserName = email.ToUpperInvariant(),
            PasswordHash = passwordHash,
            Role = role,
            PhoneNumber = phone,
            SecurityStamp = Guid.NewGuid().ToString("D"),
            ConcurrencyStamp = Guid.NewGuid().ToString("D")
        };
    }
}
