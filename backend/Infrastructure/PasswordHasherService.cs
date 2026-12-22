using Microsoft.AspNetCore.Identity;

namespace BadmiBooking.Api.Infrastructure;

public sealed class PasswordHasherService : IPasswordHasherService
{
    private readonly PasswordHasher<string> _hasher = new();

    public string HashPassword(string email, string password)
        => _hasher.HashPassword(email, password);

    public PasswordVerificationResult VerifyHashedPassword(string email, string hashedPassword, string providedPassword)
        => _hasher.VerifyHashedPassword(email, hashedPassword, providedPassword);
}
