using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using BadmiBooking.Api.Options;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Tokens;

namespace BadmiBooking.Api.Infrastructure;

public sealed class JwtTokenService(IOptions<JwtOptions> options, IClock clock) : IJwtTokenService
{
    private readonly JwtOptions _jwt = options.Value;

    public IssuedAuthToken Create(int userId, string fullName, string email, string role, string securityStamp, bool rememberMe = true, IssuedAuthToken? existingSession = null)
    {
        var secret = _jwt.SecretKey;
        if (string.IsNullOrWhiteSpace(secret))
            throw new InvalidOperationException("Thiếu Jwt:SecretKey.");

        var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(secret));
        var expiryMinutes = rememberMe
            ? Math.Clamp(_jwt.RememberedExpiryDays, 1, 30) * 24 * 60
            : Math.Clamp(_jwt.ExpiryMinutes, 10, 1440);

        var now = clock.UtcNow;
        var expires = existingSession?.ExpiresAtUtc ?? now.AddMinutes(expiryMinutes);
        var sessionId = existingSession?.SessionId ?? Guid.NewGuid().ToString("N");

        var claims = new[]
        {
            new Claim(ClaimTypes.NameIdentifier, userId.ToString()),
            new Claim(ClaimTypes.Name, fullName),
            new Claim(ClaimTypes.Email, email),
            new Claim(ClaimTypes.Role, role),
            new Claim("role", role),
            new Claim(JwtRegisteredClaimNames.Jti, sessionId),
            new Claim("security_stamp", securityStamp)
        };

        var jwt = new JwtSecurityToken(
            issuer: _jwt.Issuer,
            audience: _jwt.Audience,
            claims: claims,
            notBefore: now,
            expires: expires,
            signingCredentials: new SigningCredentials(key, SecurityAlgorithms.HmacSha256));

        return new IssuedAuthToken(new JwtSecurityTokenHandler().WriteToken(jwt), expires, sessionId);
    }
}
