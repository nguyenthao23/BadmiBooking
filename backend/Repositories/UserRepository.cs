using System.Globalization;
using BadmiBooking.Api.Infrastructure;
using BadmiBooking.Api.Data;
using BadmiBooking.Api.Domain.Entities;
using BadmiBooking.Api.Domain.Enums;
using BadmiBooking.Api.Exceptions;
using BadmiBooking.Api.Repositories.Interfaces;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace BadmiBooking.Api.Repositories;

public sealed class UserRepository(AppDbContext context) : IUserRepository
{
    private const string SessionProvider = "BadmiBooking";

    public async Task<bool> RoleExistsAsync(string role, CancellationToken ct)
    {
        return await context.UserRoles
            .AsNoTracking()
            .AnyAsync(r => r.NormalizedName == role, ct);
    }

    public async Task<int> CreateUserWithRoleAndSessionAsync(UserAccount user, string role, IssuedAuthToken token, CancellationToken ct, BadmiBooking.Api.Dtos.OwnerVenueRegistration? venue = null)
    {
        var roleEntity = await context.UserRoles
            .FirstOrDefaultAsync(r => r.NormalizedName == role, ct)
            ?? throw new InvalidOperationException($"Thiếu role {role} trong dbo.AspNetRoles.");

        await using var transaction = await context.Database.BeginTransactionAsync(ct);

        try
        {
            if (role == UserRoleType.Owner && (venue is null || !await context.Areas.AnyAsync(a => a.Id == venue.AreaId && a.Status, ct)))
                throw new ValidationException("Khu vực không tồn tại hoặc không hoạt động.");
            context.UserAccounts.Add(user);
            await context.SaveChangesAsync(ct);

            if (role == UserRoleType.Owner)
                context.Facilities.Add(new Facility { OwnerId = user.Id, Name = venue!.Name.Trim(),
                    Address = string.IsNullOrWhiteSpace(venue!.Address) ? "Chưa cập nhật địa chỉ" : venue.Address.Trim(),
                    AreaId = venue!.AreaId, PhoneNumber = (venue!.PhoneNumber ?? user.PhoneNumber)?.Trim(), Description = venue!.Description?.Trim(),
                    ApprovalStatus = "CHO_DUYET", OperatingStatus = "AN", CreatedAt = DateTime.Now });

            var existingRoles = await context.UserRoleMappings
                .Where(m => m.UserId == user.Id)
                .ToListAsync(ct);
            if (existingRoles.Count > 0)
                context.UserRoleMappings.RemoveRange(existingRoles);

            context.UserRoleMappings.Add(new UserRoleMapping
            {
                UserId = user.Id,
                RoleId = roleEntity.Id
            });

            // Clean up any stale sessions
            var nowOffset = DateTimeOffset.UtcNow;
            var staleTokens = await context.UserTokens
                .Where(t => t.UserId == user.Id && t.LoginProvider == SessionProvider)
                .ToListAsync(ct);

            var expired = staleTokens
                .Where(t => string.IsNullOrWhiteSpace(t.Value) ||
                            !DateTimeOffset.TryParse(t.Value, CultureInfo.InvariantCulture, DateTimeStyles.RoundtripKind, out var exp) ||
                            exp <= nowOffset)
                .ToList();

            if (expired.Count > 0)
            {
                context.UserTokens.RemoveRange(expired);
            }

            context.UserTokens.Add(new UserToken
            {
                UserId = user.Id,
                LoginProvider = SessionProvider,
                Name = token.SessionId,
                Value = token.ExpiresAtUtc.ToString("O", CultureInfo.InvariantCulture)
            });

            await context.SaveChangesAsync(ct);
            await transaction.CommitAsync(ct);

            return user.Id;
        }
        catch (DbUpdateException ex) when (ex.InnerException is SqlException sqlEx && sqlEx.Number is 2601 or 2627)
        {
            try { await transaction.RollbackAsync(CancellationToken.None); } catch { }
            throw new ConflictException("Email hoặc số điện thoại đã được đăng ký.");
        }
        catch
        {
            try { await transaction.RollbackAsync(CancellationToken.None); } catch { }
            throw;
        }
    }

    public async Task<UserAccount?> FindByNormalizedEmailAsync(string normalizedEmail, CancellationToken ct)
    {
        var users = await context.UserAccounts
            .Include(u => u.RoleMappings)
                .ThenInclude(m => m.Role)
            .Where(u => u.NormalizedEmail == normalizedEmail)
            .ToListAsync(ct);

        if (users.Count == 0) return null;

        var user = users.First();

        var roles = user.RoleMappings
            .Select(m => m.Role?.NormalizedName?.Trim())
            .Where(r => !string.IsNullOrWhiteSpace(r))
            .Select(r => r!)
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .OrderBy(r => UserRoleType.GetPriority(r))
            .ToList();

        if (roles.Count > 0)
        {
            user.Role = roles[0];
        }

        return user;
    }

    public async Task<UserAccount?> FindByPhoneNumberAsync(string phoneNumber, CancellationToken ct)
    {
        var users = await context.UserAccounts
            .Include(u => u.RoleMappings)
                .ThenInclude(m => m.Role)
            .Where(u => u.PhoneNumber == phoneNumber)
            .ToListAsync(ct);

        if (users.Count == 0) return null;

        var user = users.First();

        var roles = user.RoleMappings
            .Select(m => m.Role?.NormalizedName?.Trim())
            .Where(r => !string.IsNullOrWhiteSpace(r))
            .Select(r => r!)
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .OrderBy(r => UserRoleType.GetPriority(r))
            .ToList();

        if (roles.Count > 0)
        {
            user.Role = roles[0];
        }

        return user;
    }

    public async Task ResetExpiredLockoutAsync(int userId, CancellationToken ct)
    {
        var now = DateTimeOffset.UtcNow;
        await context.UserAccounts
            .Where(u => u.Id == userId && u.LockoutEnd != null && u.LockoutEnd <= now)
            .ExecuteUpdateAsync(s => s
                .SetProperty(u => u.AccessFailedCount, 0)
                .SetProperty(u => u.LockoutEnd, (DateTimeOffset?)null), ct);
    }

    public async Task RecordFailedLoginAsync(int userId, bool lockoutEnabled, int maxAttempts, int lockoutMinutes, CancellationToken ct)
    {
        if (!lockoutEnabled) return;

        var user = await context.UserAccounts.FindAsync([userId], ct);
        if (user is null || !user.LockoutEnabled) return;

        if (user.AccessFailedCount < int.MaxValue)
            user.AccessFailedCount++;

        if (user.AccessFailedCount >= maxAttempts)
        {
            user.LockoutEnd = DateTimeOffset.UtcNow.AddMinutes(lockoutMinutes);
        }

        await context.SaveChangesAsync(ct);
    }

    public async Task UpdateSuccessfulLoginAsync(int userId, string? rehashedPassword, string securityStamp, IssuedAuthToken token, CancellationToken ct)
    {
        var user = await context.UserAccounts.FindAsync([userId], ct);
        if (user is not null)
        {
            user.AccessFailedCount = 0;
            user.LockoutEnd = null;
            if (!string.IsNullOrWhiteSpace(rehashedPassword))
                user.PasswordHash = rehashedPassword;
            if (string.IsNullOrWhiteSpace(user.SecurityStamp))
                user.SecurityStamp = securityStamp;
        }

        var nowOffset = DateTimeOffset.UtcNow;
        var staleTokens = await context.UserTokens
            .Where(t => t.UserId == userId && t.LoginProvider == SessionProvider)
            .ToListAsync(ct);

        var expired = staleTokens
            .Where(t => string.IsNullOrWhiteSpace(t.Value) ||
                        !DateTimeOffset.TryParse(t.Value, CultureInfo.InvariantCulture, DateTimeStyles.RoundtripKind, out var exp) ||
                        exp <= nowOffset)
            .ToList();

        if (expired.Count > 0)
        {
            context.UserTokens.RemoveRange(expired);
        }

        context.UserTokens.Add(new UserToken
        {
            UserId = userId,
            LoginProvider = SessionProvider,
            Name = token.SessionId,
            Value = token.ExpiresAtUtc.ToString("O", CultureInfo.InvariantCulture)
        });

        await context.SaveChangesAsync(ct);
    }

    public async Task DeleteSessionAsync(int userId, string sessionId, CancellationToken ct)
    {
        if (context.Database.ProviderName?.EndsWith("InMemory", StringComparison.OrdinalIgnoreCase) == true)
        {
            var tokens = await context.UserTokens
                .Where(t => t.UserId == userId && t.LoginProvider == SessionProvider && t.Name == sessionId)
                .ToListAsync(ct);
            if (tokens.Count > 0)
            {
                context.UserTokens.RemoveRange(tokens);
                await context.SaveChangesAsync(ct);
            }
            return;
        }

        await context.UserTokens
            .Where(t => t.UserId == userId && t.LoginProvider == SessionProvider && t.Name == sessionId)
            .ExecuteDeleteAsync(ct);
    }

    public async Task<int> CountAdminUsersAsync(CancellationToken ct)
    {
        return await context.UserRoleMappings
            .AsNoTracking()
            .CountAsync(m => m.Role != null && m.Role.NormalizedName == UserRoleType.Admin, ct);
    }

    public async Task<int> CreateAdminUserWithRoleAsync(UserAccount user, CancellationToken ct)
    {
        await using var transaction = await context.Database.BeginTransactionAsync(ct);

        try
        {
            var existingAdmin = await context.UserRoleMappings
                .AnyAsync(m => m.Role != null && m.Role.NormalizedName == UserRoleType.Admin, ct);

            if (existingAdmin)
            {
                await transaction.RollbackAsync(ct);
                throw new ConflictException("Đã tồn tại tài khoản ADMIN. Hãy tắt BootstrapAdmin:Enabled.");
            }

            var adminRole = await context.UserRoles
                .FirstOrDefaultAsync(r => r.NormalizedName == UserRoleType.Admin, ct)
                ?? throw new InvalidOperationException("Thiếu role ADMIN trong dbo.AspNetRoles.");

            context.UserAccounts.Add(user);
            await context.SaveChangesAsync(ct);

            context.UserRoleMappings.Add(new UserRoleMapping
            {
                UserId = user.Id,
                RoleId = adminRole.Id
            });

            await context.SaveChangesAsync(ct);
            await transaction.CommitAsync(ct);

            return user.Id;
        }
        catch (DbUpdateException ex) when (ex.InnerException is SqlException sqlEx && sqlEx.Number is 2601 or 2627)
        {
            try { await transaction.RollbackAsync(CancellationToken.None); } catch { }
            throw new ConflictException("Email admin đã tồn tại.");
        }
        catch
        {
            try { await transaction.RollbackAsync(CancellationToken.None); } catch { }
            throw;
        }
    }

    public async Task<UserSessionValidationResult?> ValidateUserSessionAsync(int userId, string sessionId, string securityStamp, CancellationToken ct)
    {
        var user = await context.UserAccounts
            .AsNoTracking()
            .Include(u => u.RoleMappings)
                .ThenInclude(m => m.Role)
            .Include(u => u.Tokens)
            .FirstOrDefaultAsync(u => u.Id == userId && u.Status == "HOAT_DONG" && u.SecurityStamp == securityStamp, ct);

        if (user is null) return null;

        var now = DateTimeOffset.UtcNow;
        var validToken = user.Tokens.Any(t =>
            t.LoginProvider == SessionProvider &&
            t.Name == sessionId &&
            DateTimeOffset.TryParse(t.Value, CultureInfo.InvariantCulture, DateTimeStyles.RoundtripKind, out var exp) &&
            exp > now);

        if (!validToken) return null;

        var roles = user.RoleMappings
            .Select(m => m.Role?.NormalizedName?.Trim())
            .Where(r => !string.IsNullOrWhiteSpace(r))
            .Select(r => r!)
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .OrderBy(UserRoleType.GetPriority)
            .ToList();

        if (roles.Count == 0 && !string.IsNullOrWhiteSpace(user.Role))
        {
            roles.Add(user.Role.Trim().ToUpperInvariant());
        }

        if (roles.Count == 0) return null;

        return new UserSessionValidationResult(user.FullName, user.Email, roles);
    }

    public async Task<UserAccount?> FindByIdAsync(int userId, CancellationToken ct)
    {
        var user = await context.UserAccounts
            .Include(u => u.RoleMappings)
                .ThenInclude(m => m.Role)
            .FirstOrDefaultAsync(u => u.Id == userId, ct);

        if (user != null)
        {
            var primaryRole = user.RoleMappings
                .Select(m => m.Role?.NormalizedName?.Trim())
                .Where(r => !string.IsNullOrWhiteSpace(r))
                .Select(r => r!)
                .Distinct(StringComparer.OrdinalIgnoreCase)
                .OrderBy(UserRoleType.GetPriority)
                .FirstOrDefault();

            if (!string.IsNullOrWhiteSpace(primaryRole))
            {
                user.Role = primaryRole;
            }
        }

        return user;
    }

    public async Task UpdatePasswordAsync(int userId, string passwordHash, CancellationToken ct)
    {
        var newSecurityStamp = Guid.NewGuid().ToString("D");
        await context.UserAccounts
            .Where(u => u.Id == userId)
            .ExecuteUpdateAsync(s => s
                .SetProperty(u => u.PasswordHash, passwordHash)
                .SetProperty(u => u.SecurityStamp, newSecurityStamp)
                .SetProperty(u => u.AccessFailedCount, 0)
                .SetProperty(u => u.LockoutEnd, (DateTimeOffset?)null), ct);
    }

    public async Task UpdatePasswordAndSessionAsync(int userId, string passwordHash, string securityStamp, IssuedAuthToken token, CancellationToken ct)
    {
        var user = await context.UserAccounts.FindAsync([userId], ct);
        if (user is not null)
        {
            user.PasswordHash = passwordHash;
            user.SecurityStamp = securityStamp;
            user.AccessFailedCount = 0;
            user.LockoutEnd = null;
        }

        var nowOffset = DateTimeOffset.UtcNow;
        var staleTokens = await context.UserTokens
            .Where(t => t.UserId == userId && t.LoginProvider == SessionProvider)
            .ToListAsync(ct);

        var expired = staleTokens
            .Where(t => string.IsNullOrWhiteSpace(t.Value) ||
                        !DateTimeOffset.TryParse(t.Value, CultureInfo.InvariantCulture, DateTimeStyles.RoundtripKind, out var exp) ||
                        exp <= nowOffset)
            .ToList();

        if (expired.Count > 0)
        {
            context.UserTokens.RemoveRange(expired);
        }

        context.UserTokens.Add(new UserToken
        {
            UserId = userId,
            LoginProvider = SessionProvider,
            Name = token.SessionId,
            Value = token.ExpiresAtUtc.ToString("O", CultureInfo.InvariantCulture)
        });

        await context.SaveChangesAsync(ct);
    }

    private sealed record ResetState(string Hash, DateTimeOffset ExpiresAt, int Attempts = 0, bool Consumed = false);
    private static string HashResetCode(string code) => Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(System.Text.Encoding.UTF8.GetBytes(code)));

    public async Task SetPasswordResetTokenAsync(string email, string token, DateTimeOffset expiresAt, CancellationToken ct)
    {
        await using var tx = await context.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, ct);
        var user = await context.UserAccounts.FirstOrDefaultAsync(u => u.NormalizedEmail == email.ToUpperInvariant() && u.Status == "HOAT_DONG", ct);
        if (user is null) return;
        var stored = await context.UserTokens.FirstOrDefaultAsync(t => t.UserId == user.Id && t.LoginProvider == "PasswordResetV2" && t.Name == "active", ct);
        if (stored is null)
        {
            stored = new UserToken { UserId = user.Id, LoginProvider = "PasswordResetV2", Name = "active" };
            context.UserTokens.Add(stored);
        }
        stored.Value = System.Text.Json.JsonSerializer.Serialize(new ResetState(HashResetCode(token), expiresAt));
        await context.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
    }

    public async Task<bool> TryResetPasswordAsync(string email, string token, string passwordHash, CancellationToken ct)
    {
        await using var tx = await context.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, ct);
        var user = await context.UserAccounts.FirstOrDefaultAsync(u => u.NormalizedEmail == email.ToUpperInvariant() && u.Status == "HOAT_DONG", ct);
        if (user is null) return false;
        var stored = await context.UserTokens.FirstOrDefaultAsync(t => t.UserId == user.Id && t.LoginProvider == "PasswordResetV2" && t.Name == "active", ct);
        if (string.IsNullOrWhiteSpace(stored?.Value)) return false;
        ResetState? state;
        try { state = System.Text.Json.JsonSerializer.Deserialize<ResetState>(stored.Value); }
        catch (System.Text.Json.JsonException) { return false; }
        if (state is null || state.Consumed || state.Attempts >= 5 || state.ExpiresAt <= DateTimeOffset.UtcNow) return false;
        var matches = System.Security.Cryptography.CryptographicOperations.FixedTimeEquals(
            System.Text.Encoding.ASCII.GetBytes(state.Hash), System.Text.Encoding.ASCII.GetBytes(HashResetCode(token)));
        stored.Value = System.Text.Json.JsonSerializer.Serialize(state with { Attempts = state.Attempts + 1, Consumed = matches });
        if (matches)
        {
            user.PasswordHash = passwordHash;
            user.SecurityStamp = Guid.NewGuid().ToString("D");
            user.AccessFailedCount = 0;
            user.LockoutEnd = null;
            // Revoke sessions without deleting the stored rows.
            foreach (var session in await context.UserTokens.Where(t => t.UserId == user.Id && t.LoginProvider == SessionProvider).ToListAsync(ct))
                session.Value = null;
        }
        await context.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return matches;
    }

    public async Task<bool> IsGoogleLinkedAsync(int userId, CancellationToken ct)
    {
        return await context.UserTokens
            .AnyAsync(t => t.UserId == userId && t.LoginProvider == "Google" && t.Name == "GoogleId", ct);
    }

    public async Task LinkGoogleAccountAsync(int userId, string googleId, CancellationToken ct)
    {
        var existing = await context.UserTokens
            .FirstOrDefaultAsync(t => t.UserId == userId && t.LoginProvider == "Google" && t.Name == "GoogleId", ct);
        if (existing is null)
        {
            context.UserTokens.Add(new UserToken
            {
                UserId = userId,
                LoginProvider = "Google",
                Name = "GoogleId",
                Value = googleId
            });
        }
        else
        {
            existing.Value = googleId;
        }
        await context.SaveChangesAsync(ct);
    }

    public async Task UpdatePasswordOnlyAsync(int userId, string passwordHash, CancellationToken ct)
    {
        var user = await context.UserAccounts.FirstOrDefaultAsync(u => u.Id == userId, ct);
        if (user is not null)
        {
            user.PasswordHash = passwordHash;
            user.SecurityStamp = Guid.NewGuid().ToString("D");
            user.EmailConfirmed = true;
            await context.SaveChangesAsync(ct);
        }
    }
}
