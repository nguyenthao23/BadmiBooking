namespace BadmiBooking.Api.Infrastructure;

public interface ICurrentUser
{
    int? UserId { get; }
    string? FullName { get; }
    string? Email { get; }
    string? PrimaryRole { get; }
    IReadOnlyList<string> Roles { get; }
    string? SessionId { get; }
    bool IsAuthenticated { get; }
}
