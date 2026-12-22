using Microsoft.AspNetCore.Identity;

namespace BadmiBooking.Api.Infrastructure;

public interface IPasswordHasherService
{
    string HashPassword(string email, string password);
    PasswordVerificationResult VerifyHashedPassword(string email, string hashedPassword, string providedPassword);
}
