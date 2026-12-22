namespace BadmiBooking.Api.Infrastructure;

public sealed record IssuedAuthToken(string Token, DateTime ExpiresAtUtc, string SessionId);

public interface IJwtTokenService
{
    IssuedAuthToken Create(int userId, string fullName, string email, string role, string securityStamp, bool rememberMe = true, IssuedAuthToken? existingSession = null);
}
