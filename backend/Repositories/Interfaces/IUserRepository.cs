using BadmiBooking.Api.Infrastructure;
using BadmiBooking.Api.Domain.Entities;

namespace BadmiBooking.Api.Repositories.Interfaces;

public sealed record UserSessionValidationResult(string FullName, string Email, IReadOnlyList<string> Roles);

public interface IUserRepository
{
    Task<bool> RoleExistsAsync(string role, CancellationToken ct);
    Task<int> CreateUserWithRoleAndSessionAsync(UserAccount user, string role, IssuedAuthToken token, CancellationToken ct, BadmiBooking.Api.Dtos.OwnerVenueRegistration? venue = null);
    Task<UserAccount?> FindByNormalizedEmailAsync(string normalizedEmail, CancellationToken ct);
    Task<UserAccount?> FindByPhoneNumberAsync(string phoneNumber, CancellationToken ct);
    Task<UserAccount?> FindByIdAsync(int userId, CancellationToken ct);
    Task ResetExpiredLockoutAsync(int userId, CancellationToken ct);
    Task RecordFailedLoginAsync(int userId, bool lockoutEnabled, int maxAttempts, int lockoutMinutes, CancellationToken ct);
    Task UpdateSuccessfulLoginAsync(int userId, string? rehashedPassword, string securityStamp, IssuedAuthToken token, CancellationToken ct);
    Task DeleteSessionAsync(int userId, string sessionId, CancellationToken ct);
    Task<int> CountAdminUsersAsync(CancellationToken ct);
    Task<int> CreateAdminUserWithRoleAsync(UserAccount user, CancellationToken ct);
    Task<UserSessionValidationResult?> ValidateUserSessionAsync(int userId, string sessionId, string securityStamp, CancellationToken ct);
    Task UpdatePasswordAsync(int userId, string passwordHash, CancellationToken ct);
    Task UpdatePasswordAndSessionAsync(int userId, string passwordHash, string securityStamp, IssuedAuthToken token, CancellationToken ct);
    Task SetPasswordResetTokenAsync(string email, string token, DateTimeOffset expiresAt, CancellationToken ct);
    Task<bool> TryResetPasswordAsync(string email, string token, string passwordHash, CancellationToken ct);
    Task<bool> IsGoogleLinkedAsync(int userId, CancellationToken ct);
    Task LinkGoogleAccountAsync(int userId, string googleId, CancellationToken ct);
    Task UpdatePasswordOnlyAsync(int userId, string passwordHash, CancellationToken ct);
}
