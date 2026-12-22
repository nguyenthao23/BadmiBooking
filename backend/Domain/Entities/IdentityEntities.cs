using BadmiBooking.Api.Domain.Common;

namespace BadmiBooking.Api.Domain.Entities;

public sealed class UserRole : Entity
{
    public string? Name { get; set; }
    public string? NormalizedName { get; set; }
    public string? ConcurrencyStamp { get; set; }

    public ICollection<UserRoleMapping> UserMappings { get; set; } = new List<UserRoleMapping>();
}

public sealed class UserRoleMapping
{
    public int UserId { get; set; }
    public int RoleId { get; set; }

    public UserAccount? User { get; set; }
    public UserRole? Role { get; set; }
}

public sealed class UserToken
{
    public int UserId { get; set; }
    public string LoginProvider { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string? Value { get; set; }

    public UserAccount? User { get; set; }
}
