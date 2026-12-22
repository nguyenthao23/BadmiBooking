using System.Net.Http;
using System.Net.Mail;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using BadmiBooking.Api.Infrastructure;
using BadmiBooking.Api.Domain.Entities;
using BadmiBooking.Api.Domain.Enums;
using BadmiBooking.Api.Dtos;
using BadmiBooking.Api.Exceptions;
using BadmiBooking.Api.Options;
using BadmiBooking.Api.Repositories.Interfaces;
using BadmiBooking.Api.Services.Interfaces;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Options;

namespace BadmiBooking.Api.Services;

public sealed record PendingRegistration(
    string Otp,
    string FullName,
    string Email,
    string PasswordHash,
    string Role,
    string? PhoneNumber,
    OwnerVenueRegistration? Venue,
    string Type,
    int? ExistingUserId,
    DateTimeOffset ExpiresAtUtc,
    int Attempts = 0);

public sealed partial class AuthService(
    IUserRepository userRepository,
    IJwtTokenService jwtTokenService,
    IPasswordHasherService passwordHasher,
    ICurrentUser currentUser,
    IClock clock,
    IOptions<BootstrapAdminOptions> bootstrapOptions,
    IPasswordResetDelivery? resetDelivery = null,
    IOptions<GoogleAuthOptions>? googleOptions = null,
    IHttpClientFactory? httpClientFactory = null,
    ILogger<AuthService>? logger = null,
    IMemoryCache? memoryCache = null) : IAuthService
{
    private readonly IMemoryCache cache = memoryCache ?? new MemoryCache(new MemoryCacheOptions());
    private const int MaxFailedAccessAttempts = 5;
    private const int LockoutMinutes = 15;

    public async Task<AuthResponse> RegisterAsync(RegisterRequest? request, CancellationToken ct)
    {
        if (request is null)
            throw new ValidationException("Dữ liệu đăng ký không hợp lệ.");

        ValidateRegistration(request, out var fullName, out var email, out var password,
            out var role, out var phone);

        if (role == UserRoleType.Owner)
        {
            if (request.Venue is not { } venue || string.IsNullOrWhiteSpace(venue.Name) || venue.Name.Trim().Length is < 2 or > 180 ||
                HasControlChars(venue.Name) ||
                venue.AreaId <= 0 ||
                (!string.IsNullOrWhiteSpace(venue.Address) && (venue.Address.Trim().Length > 300 || HasControlChars(venue.Address))) ||
                (!string.IsNullOrWhiteSpace(venue.Description) && (venue.Description.Trim().Length > 2000 || HasControlChars(venue.Description, allowNewlines: true))) ||
                string.IsNullOrWhiteSpace(venue.PhoneNumber ?? phone))
                throw new ValidationException("Đăng ký chủ sân cần tên cơ sở, khu vực hợp lệ và số điện thoại liên hệ. Địa chỉ sẽ được bổ sung trong hồ sơ cơ sở.");
        }

        // ── Luồng Đăng ký bằng Gmail (Có xác thực OTP & Gộp tài khoản) ──
        var normalizedEmail = email.ToUpperInvariant();
        var existingUser = await userRepository.FindByNormalizedEmailAsync(normalizedEmail, ct);

        // Kiểm tra email đã tồn tại trong hệ thống
        if (existingUser is not null)
        {
            if (string.IsNullOrWhiteSpace(existingUser.PasswordHash))
            {
                throw new ConflictException("Email này đã được sử dụng để đăng nhập bằng Google. Vui lòng chuyển sang tab Đăng nhập để đăng nhập nhanh với Google.", 51002);
            }

            throw new ConflictException("Email này đã được đăng ký tài khoản. Vui lòng chuyển sang tab Đăng nhập.", 51001);
        }

        // Fallback cho môi trường test nếu không tiêm email delivery service
        if (resetDelivery is null)
        {
            var passwordHash = passwordHasher.HashPassword(email, password);
            var user = UserAccount.Create(fullName, email, passwordHash, role, phone);
            user.PasswordHash = passwordHash;
            user.EmailConfirmed = true;

            var issuedToken = jwtTokenService.Create(user.Id, fullName, email, role, user.SecurityStamp, request.RememberMe ?? true);
            var userId = await userRepository.CreateUserWithRoleAndSessionAsync(user, role, issuedToken, ct, request.Venue);
            issuedToken = jwtTokenService.Create(userId, fullName, email, role, user.SecurityStamp, request.RememberMe ?? true, issuedToken);

            return new AuthResponse(
                userId,
                fullName,
                email,
                role,
                issuedToken.Token,
                issuedToken.ExpiresAtUtc,
                true,
                "Đăng ký tài khoản thành công!",
                new
                {
                    user = new { id = userId, fullName, email, role, phoneNumber = phone },
                    accessToken = issuedToken.Token,
                    expiresAt = issuedToken.ExpiresAtUtc.ToString("O")
                });
        }

        var regOtp = RandomNumberGenerator.GetInt32(100000, 1000000).ToString("D6");
        var regHash = passwordHasher.HashPassword(email, password);

        if (resetDelivery.IsConfigured != true)
            throw new ServiceUnavailableException("Hệ thống gửi email xác thực chưa được cấu hình. Vui lòng liên hệ quản trị viên.", "SMTP_NOT_CONFIGURED");

        // Email chưa từng tồn tại — Tiến hành gửi mã OTP xác thực
        {
            var cacheKey = $"reg_otp_{normalizedEmail}";
            var pending = new PendingRegistration(
                regOtp,
                fullName,
                email,
                regHash,
                role,
                phone,
                request.Venue,
                "NEW_ACCOUNT",
                null,
                clock.OffsetUtcNow.AddMinutes(15));

            cache.Set(cacheKey, pending, TimeSpan.FromMinutes(15));

            try
            {
                await resetDelivery.SendRegistrationOtpAsync(email, regOtp, "NEW_ACCOUNT", ct);
            }
            catch (OperationCanceledException)
            {
                cache.Remove(cacheKey);
                throw;
            }
            catch (Exception ex)
            {
                cache.Remove(cacheKey);
                logger?.LogError(ex, "Lỗi gửi email OTP đăng ký tới {Email}", email);
                throw new ServiceUnavailableException("Không thể gửi mã OTP tới Gmail của bạn. Vui lòng thử lại sau.", "SMTP_DELIVERY_FAILED");
            }

            return new AuthResponse(
                0,
                fullName,
                email,
                role,
                string.Empty,
                DateTime.MinValue,
                true,
                "Mã OTP đã được gửi về Gmail của bạn. Vui lòng nhập mã để hoàn tất đăng ký.",
                new
                {
                    requiresOtp = true,
                    type = "NEW_ACCOUNT",
                    email
                },
                RequiresOtp: true,
                RegistrationType: "NEW_ACCOUNT");
        }
    }

    public async Task<AuthResponse> VerifyRegistrationOtpAsync(VerifyRegistrationOtpRequest? request, CancellationToken ct)
    {
        if (request is null || string.IsNullOrWhiteSpace(request.Email) || string.IsNullOrWhiteSpace(request.Otp))
            throw new ValidationException("Email và mã OTP là bắt buộc.");

        var email = request.Email.Trim();
        var otp = request.Otp.Trim();

        if (otp.Length != 6 || !otp.All(char.IsAsciiDigit))
            throw new ValidationException("Mã OTP phải gồm đúng 6 chữ số.");

        var normalizedEmail = email.ToUpperInvariant();
        if (!cache.TryGetValue($"reg_otp_{normalizedEmail}", out PendingRegistration? pending) || pending is null)
            throw new ValidationException("Mã xác thực đã hết hạn hoặc không tồn tại. Vui lòng yêu cầu gửi lại mã mới.");

        if (pending.Attempts >= 5)
        {
            cache.Remove($"reg_otp_{normalizedEmail}");
            throw new ValidationException("Bạn đã nhập sai mã xác thực quá 5 lần. Vui lòng yêu cầu gửi lại mã mới.");
        }

        var matches = CryptographicOperations.FixedTimeEquals(
            Encoding.UTF8.GetBytes(pending.Otp),
            Encoding.UTF8.GetBytes(otp));

        if (!matches)
        {
            cache.Set($"reg_otp_{normalizedEmail}", pending with { Attempts = pending.Attempts + 1 }, TimeSpan.FromMinutes(15));
            throw new ValidationException("Mã xác thực không chính xác. Vui lòng kiểm tra lại.");
        }

        // Only consume OTP after DB persistence succeeds so transient mid-flow interruptions can safely retry.
        if (pending.Type == "LINK_GOOGLE_ACCOUNT")
        {
            var user = await userRepository.FindByIdAsync(pending.ExistingUserId!.Value, ct)
                ?? throw new NotFoundException("Tài khoản không tồn tại.");

            user.PasswordHash = pending.PasswordHash;
            user.EmailConfirmed = true;
            user.SecurityStamp = Guid.NewGuid().ToString("D");

            var issuedToken = jwtTokenService.Create(user.Id, user.FullName, user.Email, user.Role, user.SecurityStamp, request.RememberMe ?? true);
            await userRepository.UpdatePasswordAndSessionAsync(user.Id, user.PasswordHash, user.SecurityStamp, issuedToken, ct);
            cache.Remove($"reg_otp_{normalizedEmail}");

            return new AuthResponse(
                user.Id,
                user.FullName,
                user.Email,
                user.Role,
                issuedToken.Token,
                issuedToken.ExpiresAtUtc,
                true,
                "Xác thực và gộp mật khẩu vào tài khoản Google thành công!",
                new
                {
                    user = new
                    {
                        id = user.Id,
                        fullName = user.FullName,
                        email = user.Email,
                        role = user.Role,
                        phoneNumber = user.PhoneNumber,
                        avatarUrl = user.AvatarUrl
                    },
                    accessToken = issuedToken.Token,
                    expiresAt = issuedToken.ExpiresAtUtc.ToString("O")
                });
        }
        else
        {
            var newUser = new UserAccount
            {
                FullName = pending.FullName,
                Email = pending.Email,
                UserName = pending.Email,
                NormalizedEmail = normalizedEmail,
                NormalizedUserName = normalizedEmail,
                PasswordHash = pending.PasswordHash,
                Role = pending.Role,
                PhoneNumber = pending.PhoneNumber,
                EmailConfirmed = true,
                Status = "HOAT_DONG",
                SecurityStamp = Guid.NewGuid().ToString("D"),
                ConcurrencyStamp = Guid.NewGuid().ToString("D")
            };

            var issuedToken = jwtTokenService.Create(0, newUser.FullName, newUser.Email, newUser.Role, newUser.SecurityStamp, request.RememberMe ?? true);
            int userId;
            try
            {
                userId = await userRepository.CreateUserWithRoleAndSessionAsync(newUser, newUser.Role, issuedToken, ct, pending.Venue);
            }
            catch (ConflictException)
            {
                cache.Remove($"reg_otp_{normalizedEmail}");
                throw;
            }
            cache.Remove($"reg_otp_{normalizedEmail}");

            issuedToken = jwtTokenService.Create(userId, newUser.FullName, newUser.Email, newUser.Role, newUser.SecurityStamp, request.RememberMe ?? true, issuedToken);

            return new AuthResponse(
                userId,
                newUser.FullName,
                newUser.Email,
                newUser.Role,
                issuedToken.Token,
                issuedToken.ExpiresAtUtc,
                true,
                "Đăng ký tài khoản thành công!",
                new
                {
                    user = new
                    {
                        id = userId,
                        fullName = newUser.FullName,
                        email = newUser.Email,
                        role = newUser.Role,
                        phoneNumber = newUser.PhoneNumber,
                        avatarUrl = newUser.AvatarUrl
                    },
                    accessToken = issuedToken.Token,
                    expiresAt = issuedToken.ExpiresAtUtc.ToString("O")
                });
        }
    }

    public async Task<ForgotPasswordResponse> ResendRegistrationOtpAsync(ResendRegistrationOtpRequest? request, CancellationToken ct)
    {
        if (request is null || string.IsNullOrWhiteSpace(request.Email))
            throw new ValidationException("Email là bắt buộc.");

        var email = request.Email.Trim();
        var normalizedEmail = email.ToUpperInvariant();

        if (!cache.TryGetValue($"reg_otp_{normalizedEmail}", out PendingRegistration? pending) || pending is null)
            throw new ValidationException("Yêu cầu đăng ký đã hết hạn hoặc không tồn tại. Vui lòng đăng ký lại.");

        if (resetDelivery?.IsConfigured != true)
            throw new ServiceUnavailableException("Hệ thống gửi email chưa được cấu hình.", "SMTP_NOT_CONFIGURED");

        var newOtp = RandomNumberGenerator.GetInt32(100000, 1000000).ToString("D6");
        var updatedPending = pending with { Otp = newOtp, Attempts = 0, ExpiresAtUtc = clock.OffsetUtcNow.AddMinutes(15) };
        cache.Set($"reg_otp_{normalizedEmail}", updatedPending, TimeSpan.FromMinutes(15));

        try
        {
            await resetDelivery.SendRegistrationOtpAsync(email, newOtp, updatedPending.Type, ct);
        }
        catch (Exception ex)
        {
            logger?.LogError(ex, "Lỗi gửi lại mã OTP tới {Email}", email);
            throw new ServiceUnavailableException("Không thể gửi lại mã OTP. Vui lòng thử lại sau.", "SMTP_DELIVERY_FAILED");
        }

        return new ForgotPasswordResponse(true, "Mã xác thực OTP mới đã được gửi về Gmail của bạn.");
    }

    public async Task<AuthResponse> LoginAsync(LoginRequest? request, CancellationToken ct)
    {
        if (request is null)
            throw new ValidationException("Dữ liệu đăng nhập không hợp lệ.");

        var email = (request.Email ?? string.Empty).Trim();
        var password = request.Password ?? string.Empty;

        if (email.Length == 0 || password.Length == 0)
            throw new ValidationException("Email và mật khẩu là bắt buộc.");

        var requestedRole = string.IsNullOrWhiteSpace(request.Role) ? null : request.Role.Trim().ToUpperInvariant();
        if (requestedRole is not null && !UserRoleType.IsValidLoginRole(requestedRole))
            throw new ValidationException("Vai trò đăng nhập không hợp lệ.");

        if (email.Length > 254 || !IsValidEmail(email))
            throw new ValidationException("Email không hợp lệ.");

        var user = await userRepository.FindByNormalizedEmailAsync(email.ToUpperInvariant(), ct);

        if (user is null)
            throw new UnauthorizedException("Email hoặc mật khẩu không đúng.");

        var now = clock.OffsetUtcNow;

        if (string.IsNullOrWhiteSpace(user.SecurityStamp))
            user.SecurityStamp = Guid.NewGuid().ToString("D");

        if (!user.IsActive)
            throw new UnauthorizedException("Tài khoản đã bị khóa hoặc ngừng hoạt động.");

        if (user.IsLockedOut(now))
            throw new AccountLockedException();

        if (user.HasExpiredLockout(now))
            await userRepository.ResetExpiredLockoutAsync(user.Id, ct);

        if (string.IsNullOrWhiteSpace(user.PasswordHash))
        {
            throw new ValidationException(
                "Tài khoản này được đăng ký qua Google và chưa thiết lập mật khẩu nội bộ. Vui lòng bấm 'Đăng nhập nhanh với Google' hoặc sử dụng tính năng 'Quên mật khẩu' để tạo mật khẩu.",
                "GOOGLE_ACCOUNT_NO_PASSWORD");
        }

        var verification = passwordHasher.VerifyHashedPassword(user.Email, user.PasswordHash, password);
        if (verification == PasswordVerificationResult.Failed)
        {
            await userRepository.RecordFailedLoginAsync(user.Id, user.LockoutEnabled, MaxFailedAccessAttempts, LockoutMinutes, ct);
            throw new UnauthorizedException("Email hoặc mật khẩu không đúng.");
        }

        if (requestedRole is not null && !user.MatchesRole(requestedRole))
            throw new ForbiddenException("Tài khoản không thuộc vai trò đăng nhập đã chọn.");

        var rehashedPassword = verification == PasswordVerificationResult.SuccessRehashNeeded
            ? passwordHasher.HashPassword(user.Email, password)
            : null;

        var issuedToken = jwtTokenService.Create(user.Id, user.FullName, user.Email, user.Role, user.SecurityStamp, request.RememberMe ?? true);
        await userRepository.UpdateSuccessfulLoginAsync(user.Id, rehashedPassword, user.SecurityStamp, issuedToken, ct);

        return new AuthResponse(
            user.Id,
            user.FullName,
            user.Email,
            user.Role,
            issuedToken.Token,
            issuedToken.ExpiresAtUtc,
            true,
            "Đăng nhập thành công!",
            new
            {
                user = new
                {
                    id = user.Id,
                    fullName = user.FullName,
                    email = user.Email,
                    role = user.Role,
                    phoneNumber = user.PhoneNumber
                },
                accessToken = issuedToken.Token,
                expiresAt = issuedToken.ExpiresAtUtc.ToString("O")
            });
    }

    public async Task<AuthResponse> LoginWithGoogleAsync(GoogleLoginRequest? request, CancellationToken ct)
    {
        if (request is null)
            throw new ValidationException("Dữ liệu đăng nhập Google không hợp lệ.");

        string? email = null;
        string? fullName = null;
        string? avatarUrl = null;
        string? googleId = null;

        var token = request.Credential ?? request.IdToken;
        var accessToken = request.AccessToken;

        if (!string.IsNullOrWhiteSpace(token))
        {
            token = token.Trim();
            var client = httpClientFactory?.CreateClient() ?? new HttpClient();
            client.DefaultRequestHeaders.UserAgent.Clear();
            client.DefaultRequestHeaders.UserAgent.ParseAdd("BadmiBooking/1.0");

            HttpResponseMessage resp;
            try
            {
                resp = await client.GetAsync($"https://oauth2.googleapis.com/tokeninfo?id_token={Uri.EscapeDataString(token)}", ct);
            }
            catch (Exception ex)
            {
                logger?.LogError(ex, "Lỗi kết nối tới máy chủ xác thực Google.");
                throw new ServiceUnavailableException("Không thể kết nối đến máy chủ xác thực Google. Vui lòng thử lại sau.", "GOOGLE_AUTH_UNAVAILABLE");
            }

            if (!resp.IsSuccessStatusCode)
            {
                var errBody = await resp.Content.ReadAsStringAsync(ct);
                logger?.LogWarning("Xác thực mã Google id_token thất bại: HTTP {StatusCode} {Error}", resp.StatusCode, errBody);
                throw new UnauthorizedException("Mã xác thực Google không hợp lệ hoặc đã hết hạn.");
            }

            using var doc = await JsonDocument.ParseAsync(await resp.Content.ReadAsStreamAsync(ct), cancellationToken: ct);
            var root = doc.RootElement;

            if (root.TryGetProperty("sub", out var subProp))
                googleId = subProp.GetString();

            if (root.TryGetProperty("email", out var emailProp))
                email = emailProp.GetString();

            if (root.TryGetProperty("name", out var nameProp))
                fullName = nameProp.GetString();

            if (root.TryGetProperty("picture", out var picProp))
                avatarUrl = picProp.GetString();

            var configuredClientId = googleOptions?.Value?.ClientId?.Trim();
            if (!string.IsNullOrWhiteSpace(configuredClientId))
            {
                var aud = root.TryGetProperty("aud", out var audProp) ? audProp.GetString() : null;
                if (!string.Equals(aud, configuredClientId, StringComparison.Ordinal))
                {
                    logger?.LogWarning("Google token aud '{Aud}' không khớp cấu hình '{ClientId}'.", aud, configuredClientId);
                    throw new UnauthorizedException("Google Client ID không khớp với ứng dụng.");
                }
            }

            var isVerified = false;
            if (root.TryGetProperty("email_verified", out var evProp))
            {
                if (evProp.ValueKind == JsonValueKind.True) isVerified = true;
                else if (evProp.ValueKind == JsonValueKind.String && bool.TryParse(evProp.GetString(), out var b)) isVerified = b;
            }

            if (!isVerified)
            {
                throw new UnauthorizedException("Địa chỉ Gmail này chưa được xác thực bởi Google.");
            }
        }
        else if (!string.IsNullOrWhiteSpace(accessToken))
        {
            accessToken = accessToken.Trim();
            if (accessToken.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase))
            {
                accessToken = accessToken[7..].Trim();
            }

            var client = httpClientFactory?.CreateClient() ?? new HttpClient();
            client.DefaultRequestHeaders.UserAgent.Clear();
            client.DefaultRequestHeaders.UserAgent.ParseAdd("BadmiBooking/1.0");

            var tokenVerified = false;
            var configuredClientId = googleOptions?.Value?.ClientId?.Trim();

            // 1. Thử xác thực access_token qua Google TokenInfo API (chuẩn Google OAuth2)
            try
            {
                var tokenInfoResp = await client.GetAsync($"https://oauth2.googleapis.com/tokeninfo?access_token={Uri.EscapeDataString(accessToken)}", ct);
                if (tokenInfoResp.IsSuccessStatusCode)
                {
                    using var doc = await JsonDocument.ParseAsync(await tokenInfoResp.Content.ReadAsStreamAsync(ct), cancellationToken: ct);
                    var root = doc.RootElement;

                    if (root.TryGetProperty("sub", out var subProp))
                        googleId = subProp.GetString();

                    if (root.TryGetProperty("email", out var emailProp))
                        email = emailProp.GetString();

                    if (!string.IsNullOrWhiteSpace(configuredClientId))
                    {
                        var aud = root.TryGetProperty("aud", out var audProp) ? audProp.GetString() : null;
                        var azp = root.TryGetProperty("azp", out var azpProp) ? azpProp.GetString() : null;
                        if (!string.Equals(aud, configuredClientId, StringComparison.Ordinal) &&
                            !string.Equals(azp, configuredClientId, StringComparison.Ordinal))
                        {
                            logger?.LogWarning("Google access_token aud '{Aud}'/azp '{Azp}' không khớp cấu hình '{ClientId}'.", aud, azp, configuredClientId);
                            throw new UnauthorizedException("Google Client ID không khớp với ứng dụng.");
                        }
                    }

                    if (root.TryGetProperty("email_verified", out var evProp))
                    {
                        if (evProp.ValueKind == JsonValueKind.False ||
                            (evProp.ValueKind == JsonValueKind.String && bool.TryParse(evProp.GetString(), out var b) && !b))
                        {
                            throw new UnauthorizedException("Địa chỉ Gmail này chưa được xác thực bởi Google.");
                        }
                    }

                    tokenVerified = true;
                }
                else
                {
                    var errBody = await tokenInfoResp.Content.ReadAsStringAsync(ct);
                    logger?.LogWarning("Google tokeninfo trả về HTTP {StatusCode}: {Body}", tokenInfoResp.StatusCode, errBody);
                }
            }
            catch (UnauthorizedException)
            {
                throw;
            }
            catch (Exception ex)
            {
                logger?.LogWarning(ex, "Không thể xác thực access_token qua tokeninfo endpoint.");
            }

            // 2. Thử lấy thông tin người dùng qua userinfo API (v3 hoặc OpenID Connect)
            try
            {
                using var msg = new HttpRequestMessage(HttpMethod.Get, "https://www.googleapis.com/oauth2/v3/userinfo");
                msg.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", accessToken);

                var userInfoResp = await client.SendAsync(msg, ct);
                if (userInfoResp.IsSuccessStatusCode)
                {
                    using var doc = await JsonDocument.ParseAsync(await userInfoResp.Content.ReadAsStreamAsync(ct), cancellationToken: ct);
                    var root = doc.RootElement;

                    if (string.IsNullOrWhiteSpace(googleId))
                    {
                        if (root.TryGetProperty("sub", out var sProp)) googleId = sProp.GetString();
                        else if (root.TryGetProperty("id", out var iProp)) googleId = iProp.GetString();
                    }

                    if (string.IsNullOrWhiteSpace(email) && root.TryGetProperty("email", out var emailProp))
                        email = emailProp.GetString();

                    if (root.TryGetProperty("name", out var nameProp))
                        fullName = nameProp.GetString();

                    if (root.TryGetProperty("picture", out var picProp))
                        avatarUrl = picProp.GetString();

                    tokenVerified = true;
                }
                else
                {
                    var errBody = await userInfoResp.Content.ReadAsStringAsync(ct);
                    logger?.LogWarning("Google oauth2/v3/userinfo trả về HTTP {StatusCode}: {Body}", userInfoResp.StatusCode, errBody);

                    // Dự phòng qua openidconnect userinfo
                    try
                    {
                        using var oidcMsg = new HttpRequestMessage(HttpMethod.Get, "https://openidconnect.googleapis.com/v1/userinfo");
                        oidcMsg.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", accessToken);
                        var oidcResp = await client.SendAsync(oidcMsg, ct);
                        if (oidcResp.IsSuccessStatusCode)
                        {
                            using var doc = await JsonDocument.ParseAsync(await oidcResp.Content.ReadAsStreamAsync(ct), cancellationToken: ct);
                            var root = doc.RootElement;

                            if (string.IsNullOrWhiteSpace(googleId))
                            {
                                if (root.TryGetProperty("sub", out var sProp)) googleId = sProp.GetString();
                                else if (root.TryGetProperty("id", out var iProp)) googleId = iProp.GetString();
                            }

                            if (string.IsNullOrWhiteSpace(email) && root.TryGetProperty("email", out var oidcEmail))
                                email = oidcEmail.GetString();

                            if (root.TryGetProperty("name", out var oidcName))
                                fullName = oidcName.GetString();

                            if (root.TryGetProperty("picture", out var oidcPic))
                                avatarUrl = oidcPic.GetString();

                            tokenVerified = true;
                        }
                    }
                    catch (Exception oidcEx)
                    {
                        logger?.LogWarning(oidcEx, "Lỗi kết nối tới openidconnect userinfo endpoint.");
                    }
                }
            }
            catch (Exception ex)
            {
                logger?.LogError(ex, "Lỗi kết nối tới máy chủ userinfo của Google.");
                if (!tokenVerified)
                {
                    throw new ServiceUnavailableException("Không thể kết nối đến máy chủ xác thực Google. Vui lòng thử lại sau.", "GOOGLE_AUTH_UNAVAILABLE");
                }
            }

            if (!tokenVerified || string.IsNullOrWhiteSpace(email))
            {
                throw new UnauthorizedException("Mã truy cập Google không hợp lệ hoặc đã hết hạn.");
            }
        }
        else
        {
            throw new ValidationException("Thiếu mã xác thực từ tài khoản Google.");
        }

        if (string.IsNullOrWhiteSpace(email) || !IsValidEmail(email))
            throw new UnauthorizedException("Không tìm thấy địa chỉ email hợp lệ từ tài khoản Google.");

        email = email.Trim();
        fullName = string.IsNullOrWhiteSpace(fullName) ? email.Split('@')[0] : fullName.Trim();
        if (fullName.Length > 120) fullName = fullName[..120];
        if (avatarUrl?.Length > 1000) avatarUrl = avatarUrl[..1000];

        var normalizedEmail = email.ToUpperInvariant();
        var user = await userRepository.FindByNormalizedEmailAsync(normalizedEmail, ct);
        var now = clock.OffsetUtcNow;

        if (user is not null)
        {
            // ── Luồng 3: Đăng nhập Google chỉ dành cho tài khoản Khách hàng ──
            if (user.Role == UserRoleType.Owner || user.Role == UserRoleType.Admin)
            {
                var roleName = user.Role == UserRoleType.Owner ? "Chủ sân" : "Quản trị viên";
                throw new ForbiddenException($"Đăng nhập nhanh Google chỉ áp dụng cho tài khoản Khách hàng. Tài khoản của bạn có vai trò {roleName}, vui lòng đăng nhập bằng Email và Mật khẩu.");
            }

            if (string.IsNullOrWhiteSpace(user.SecurityStamp))
                user.SecurityStamp = Guid.NewGuid().ToString("D");

            if (!user.IsActive)
                throw new UnauthorizedException("Tài khoản đã bị khóa hoặc ngừng hoạt động.");

            if (user.IsLockedOut(now))
                throw new AccountLockedException();

            if (user.HasExpiredLockout(now))
                await userRepository.ResetExpiredLockoutAsync(user.Id, ct);

            if (string.IsNullOrWhiteSpace(user.AvatarUrl) && !string.IsNullOrWhiteSpace(avatarUrl))
            {
                user.AvatarUrl = avatarUrl;
            }

            // Gắn thêm liên kết Google ID vào tài khoản hiện có
            if (!string.IsNullOrWhiteSpace(googleId))
            {
                await userRepository.LinkGoogleAccountAsync(user.Id, googleId, ct);
            }

            var issuedToken = jwtTokenService.Create(user.Id, user.FullName, user.Email, user.Role, user.SecurityStamp, request.RememberMe ?? true);
            await userRepository.UpdateSuccessfulLoginAsync(user.Id, null, user.SecurityStamp, issuedToken, ct);

            return new AuthResponse(
                user.Id,
                user.FullName,
                user.Email,
                user.Role,
                issuedToken.Token,
                issuedToken.ExpiresAtUtc,
                true,
                "Đăng nhập bằng Google thành công!",
                new
                {
                    user = new
                    {
                        id = user.Id,
                        fullName = user.FullName,
                        email = user.Email,
                        role = user.Role,
                        phoneNumber = user.PhoneNumber,
                        avatarUrl = user.AvatarUrl
                    },
                    accessToken = issuedToken.Token,
                    expiresAt = issuedToken.ExpiresAtUtc.ToString("O")
                });
        }
        else
        {
            // ── Luồng 3: Email chưa tồn tại -> tạo mới (chưa có mật khẩu nội bộ, role KHACH_HANG) ──
            var requestedRole = UserRoleType.Customer;

            var newUser = new UserAccount
            {
                FullName = fullName,
                Email = email,
                UserName = email,
                NormalizedEmail = normalizedEmail,
                NormalizedUserName = normalizedEmail,
                PasswordHash = null, // Chưa có mật khẩu nội bộ
                EmailConfirmed = true,
                Role = requestedRole,
                AvatarUrl = avatarUrl,
                Status = "HOAT_DONG",
                SecurityStamp = Guid.NewGuid().ToString("D"),
                ConcurrencyStamp = Guid.NewGuid().ToString("D")
            };

            var issuedToken = jwtTokenService.Create(0, fullName, email, requestedRole, newUser.SecurityStamp, request.RememberMe ?? true);
            var userId = await userRepository.CreateUserWithRoleAndSessionAsync(newUser, requestedRole, issuedToken, ct, null);

            if (!string.IsNullOrWhiteSpace(googleId))
            {
                await userRepository.LinkGoogleAccountAsync(userId, googleId, ct);
            }

            issuedToken = jwtTokenService.Create(userId, fullName, email, requestedRole, newUser.SecurityStamp, request.RememberMe ?? true, issuedToken);

            return new AuthResponse(
                userId,
                fullName,
                email,
                requestedRole,
                issuedToken.Token,
                issuedToken.ExpiresAtUtc,
                true,
                "Đăng nhập bằng Google thành công!",
                new
                {
                    user = new
                    {
                        id = userId,
                        fullName = newUser.FullName,
                        email = newUser.Email,
                        role = newUser.Role,
                        phoneNumber = newUser.PhoneNumber,
                        avatarUrl = newUser.AvatarUrl
                    },
                    accessToken = issuedToken.Token,
                    expiresAt = issuedToken.ExpiresAtUtc.ToString("O")
                });
        }
    }

    public CurrentUserResponse GetCurrentUser()
    {
        return new CurrentUserResponse(
            currentUser.UserId ?? 0,
            currentUser.FullName ?? string.Empty,
            currentUser.Email ?? string.Empty,
            currentUser.PrimaryRole,
            currentUser.Roles);
    }

    public async Task<CurrentUserResponse> GetCurrentUserAsync(CancellationToken ct)
    {
        if (currentUser.UserId is not { } userId)
            return GetCurrentUser();

        var user = await userRepository.FindByIdAsync(userId, ct);
        var isGoogle = await userRepository.IsGoogleLinkedAsync(userId, ct);
        var hasPassword = !string.IsNullOrWhiteSpace(user?.PasswordHash);

        return new CurrentUserResponse(
            currentUser.UserId ?? 0,
            user?.FullName ?? currentUser.FullName ?? string.Empty,
            user?.Email ?? currentUser.Email ?? string.Empty,
            currentUser.PrimaryRole ?? user?.Role,
            currentUser.Roles,
            user?.PhoneNumber,
            user?.AvatarUrl,
            null,
            HasPassword: hasPassword,
            IsGoogleLinked: isGoogle);
    }

    public async Task LogoutAsync(CancellationToken ct)
    {
        if (currentUser.UserId is not { } userId || string.IsNullOrWhiteSpace(currentUser.SessionId))
            throw new UnauthorizedException();

        await userRepository.DeleteSessionAsync(userId, currentUser.SessionId, ct);
    }

    public async Task<ChangePasswordResponse> ChangePasswordAsync(ChangePasswordRequest? request, CancellationToken ct)
    {
        if (request is null)
            throw new ValidationException("Dữ liệu đổi mật khẩu không hợp lệ.");

        var oldPassword = request.OldPassword ?? string.Empty;
        var newPassword = request.NewPassword ?? string.Empty;
        var confirmPassword = request.ConfirmPassword ?? string.Empty;

        if (currentUser.UserId is not { } userId)
            throw new UnauthorizedException("Chưa đăng nhập.");

        var user = await userRepository.FindByIdAsync(userId, ct);
        if (user is null)
            throw new UnauthorizedException("Tài khoản không tồn tại hoặc phiên làm việc đã hết hạn.");

        var isInitialSetup = string.IsNullOrWhiteSpace(user.PasswordHash);

        // ── Luồng 4: Phân luồng Chưa có mật khẩu (tạo từ Google) vs Đã có mật khẩu ──
        if (isInitialSetup)
        {
            // Thiết lập mật khẩu lần đầu: bỏ qua bước xác minh mật khẩu cũ
            if (string.IsNullOrWhiteSpace(newPassword))
                throw new ValidationException("Mật khẩu mới là bắt buộc.");

            if (newPassword.Length is < 8 or > 128)
                throw new ValidationException("Mật khẩu mới phải từ 8 đến 128 ký tự.");

            if (!IsValidPassword(newPassword, out var passwordError))
                throw new ValidationException(passwordError);

            if (newPassword != confirmPassword)
                throw new ValidationException("Mật khẩu xác nhận không khớp.");

            var newHash = passwordHasher.HashPassword(user.Email, newPassword);
            var newSecurityStamp = Guid.NewGuid().ToString("D");
            var issuedToken = jwtTokenService.Create(user.Id, user.FullName, user.Email, user.Role, newSecurityStamp, true);

            await userRepository.UpdatePasswordAndSessionAsync(user.Id, newHash, newSecurityStamp, issuedToken, ct);

            return new ChangePasswordResponse(
                true,
                "Thiết lập mật khẩu lần đầu thành công! Giờ đây bạn có thể đăng nhập bằng cả Google lẫn Email/Mật khẩu.",
                issuedToken.Token,
                issuedToken.ExpiresAtUtc);
        }
        else
        {
            // Đã có mật khẩu: Bắt buộc xác minh mật khẩu hiện tại
            if (string.IsNullOrWhiteSpace(oldPassword) || string.IsNullOrWhiteSpace(newPassword))
                throw new ValidationException("Mật khẩu cũ và mật khẩu mới là bắt buộc.");

            if (newPassword.Length is < 8 or > 128)
                throw new ValidationException("Mật khẩu mới phải từ 8 đến 128 ký tự.");

            if (!IsValidPassword(newPassword, out var passwordError))
                throw new ValidationException(passwordError);

            if (newPassword != confirmPassword)
                throw new ValidationException("Mật khẩu xác nhận không khớp.");

            if (oldPassword == newPassword)
                throw new ValidationException("Mật khẩu mới không được trùng mật khẩu cũ.");

            var verification = passwordHasher.VerifyHashedPassword(user.Email, user.PasswordHash!, oldPassword);
            if (verification == PasswordVerificationResult.Failed)
                throw new ValidationException("Mật khẩu hiện tại không chính xác.");

            var newHash = passwordHasher.HashPassword(user.Email, newPassword);
            var newSecurityStamp = Guid.NewGuid().ToString("D");
            var issuedToken = jwtTokenService.Create(user.Id, user.FullName, user.Email, user.Role, newSecurityStamp, true);

            await userRepository.UpdatePasswordAndSessionAsync(user.Id, newHash, newSecurityStamp, issuedToken, ct);

            return new ChangePasswordResponse(
                true,
                "Đổi mật khẩu thành công!",
                issuedToken.Token,
                issuedToken.ExpiresAtUtc);
        }
    }

    public async Task<ForgotPasswordResponse> ForgotPasswordAsync(ForgotPasswordRequest? request, CancellationToken ct)
    {
        if (request is null || string.IsNullOrWhiteSpace(request.Email))
            throw new ValidationException("Email là bắt buộc.");

        var email = request.Email.Trim();
        if (!IsValidEmail(email)) throw new ValidationException("Email không hợp lệ.");
        if (resetDelivery?.IsConfigured != true)
            throw new ServiceUnavailableException("Khôi phục qua email chưa được cấu hình. Vui lòng liên hệ quản trị viên.", "SMTP_NOT_CONFIGURED");
        var user = await userRepository.FindByNormalizedEmailAsync(email.ToUpperInvariant(), ct);
        if (user is not null && user.IsActive)
        {
            var otp = RandomNumberGenerator.GetInt32(100000, 1000000).ToString();
            await userRepository.SetPasswordResetTokenAsync(email, otp, clock.OffsetUtcNow.AddMinutes(15), ct);
            try { await resetDelivery.SendAsync(user.Email, otp, ct); }
            catch (Exception ex)
            {
                logger?.LogError(ex, "Failed to send password reset email to {Email}", user.Email);
                throw new ServiceUnavailableException("Không gửi được email khôi phục. Vui lòng kiểm tra lại cấu hình SMTP hoặc thử lại sau.", "SMTP_DELIVERY_FAILED");
            }
        }
        // Never return OTP, reveal account existence, or claim delivery when SMTP is disabled.
        return new ForgotPasswordResponse(true, "Mã khôi phục đã được gửi đến email của bạn.");
    }

    public async Task ResetPasswordAsync(ResetPasswordRequest? request, CancellationToken ct)
    {
        if (request is null)
            throw new ValidationException("Dữ liệu đặt lại mật khẩu không hợp lệ.");

        var email = (request.Email ?? string.Empty).Trim();
        var otp = (request.Otp ?? string.Empty).Trim();
        var newPassword = request.NewPassword ?? string.Empty;
        var confirmPassword = request.ConfirmPassword ?? string.Empty;

        if (string.IsNullOrWhiteSpace(email) || string.IsNullOrWhiteSpace(otp))
            throw new ValidationException("Email và mã OTP là bắt buộc.");

        if (newPassword.Length is < 8 or > 128)
            throw new ValidationException("Mật khẩu mới phải từ 8 đến 128 ký tự.");

        if (newPassword != confirmPassword)
            throw new ValidationException("Mật khẩu xác nhận không khớp.");

        if (!IsValidEmail(email) || otp.Length != 6 || !otp.All(char.IsAsciiDigit))
            throw new ValidationException("Email hoặc mã OTP không hợp lệ.");
        var newHash = passwordHasher.HashPassword(email, newPassword);
        if (!await userRepository.TryResetPasswordAsync(email, otp, newHash, ct))
            throw new ValidationException("Mã OTP không hợp lệ, đã dùng, quá số lần thử hoặc đã hết hạn.");
    }

    public async Task<object> BootstrapAdminAsync(BootstrapAdminRequest? request, CancellationToken ct)
    {
        var options = bootstrapOptions.Value;
        if (!options.Enabled)
            throw new NotFoundException();

        if (request is null)
            throw new ValidationException("Dữ liệu khởi tạo admin không hợp lệ.");

        var expectedKey = options.SetupKey ?? string.Empty;
        var suppliedKey = request.SetupKey ?? string.Empty;

        if (expectedKey.Length < 32 || suppliedKey.Length != expectedKey.Length ||
            !CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(expectedKey), Encoding.UTF8.GetBytes(suppliedKey)))
        {
            throw new UnauthorizedException("Khóa khởi tạo admin không hợp lệ.");
        }

        var name = (request.FullName ?? string.Empty).Trim();
        var email = (request.Email ?? string.Empty).Trim();
        var password = request.Password ?? string.Empty;

        if (name.Length is < 2 or > 120)
            throw new ValidationException("Họ tên phải từ 2 đến 120 ký tự.");

        if (!IsValidEmail(email))
            throw new ValidationException("Email không hợp lệ.");

        if (!IsValidPassword(password, out var passwordError))
            throw new ValidationException(passwordError);

        var existingAdminCount = await userRepository.CountAdminUsersAsync(ct);
        if (existingAdminCount > 0)
            throw new ConflictException("Đã tồn tại tài khoản ADMIN. Hãy tắt BootstrapAdmin:Enabled.");

        var passwordHash = passwordHasher.HashPassword(email, password);
        var adminUser = UserAccount.Create(name, email, passwordHash, UserRoleType.Admin, null);

        var userId = await userRepository.CreateAdminUserWithRoleAsync(adminUser, ct);

        return new
        {
            userId,
            email,
            role = UserRoleType.Admin,
            message = "Đã khởi tạo admin. Hãy tắt BootstrapAdmin:Enabled rồi đăng nhập bình thường."
        };
    }

    private static void ValidateRegistration(
        RegisterRequest request,
        out string fullName,
        out string email,
        out string password,
        out string role,
        out string? phone)
    {
        fullName = (request.FullName ?? string.Empty).Trim();
        email = (request.Email ?? string.Empty).Trim();
        password = request.Password ?? string.Empty;
        role = (request.Role ?? UserRoleType.Customer).Trim().ToUpperInvariant();
        var rawPhone = string.IsNullOrWhiteSpace(request.PhoneNumber) ? null : request.PhoneNumber.Trim();
        phone = NormalizePhone(rawPhone);

        if (fullName.Length is < 2 or > 120)
            throw new ValidationException("Họ tên phải từ 2 đến 120 ký tự.");

        if (fullName.Contains('<') || fullName.Contains('>') || HasControlChars(fullName))
            throw new ValidationException("Họ tên không được chứa ký tự không hợp lệ.");

        if (string.IsNullOrWhiteSpace(email))
            throw new ValidationException("Vui lòng cung cấp địa chỉ Gmail để đăng ký tài khoản.");

        if (!IsValidEmail(email) || !IsValidGmail(email))
            throw new ValidationException("Email không hợp lệ. Hệ thống bắt buộc sử dụng tài khoản Gmail có đuôi @gmail.com.");

        if (rawPhone is not null && phone is null)
            throw new ValidationException("Số điện thoại không hợp lệ. Bắt buộc gồm đúng 10 chữ số thuộc các đầu số di động Việt Nam (03, 05, 07, 08, 09).");

        if (!IsValidPassword(password, out var passwordError))
            throw new ValidationException(passwordError);

        if (!UserRoleType.IsValidRegistrationRole(role))
            throw new ValidationException("Chỉ cho phép đăng ký KHACH_HANG hoặc CHU_SAN.");
    }

    private static bool IsValidEmail(string email)
    {
        if (email.Length is < 5 or > 254) return false;
        try
        {
            var parsed = new MailAddress(email);
            return string.Equals(parsed.Address, email, StringComparison.OrdinalIgnoreCase) && email.Contains('@');
        }
        catch (FormatException)
        {
            return false;
        }
    }

    private static bool IsValidGmail(string email)
    {
        return GmailRegex().IsMatch(email);
    }

    [GeneratedRegex(@"^[a-zA-Z0-9._%+-]+@gmail\.com$", RegexOptions.IgnoreCase)]
    private static partial Regex GmailRegex();

    private static bool IsValidPassword(string password, out string error)
    {
        if (string.IsNullOrWhiteSpace(password))
        {
            error = "Mật khẩu không được để trống hoặc chỉ chứa khoảng trắng.";
            return false;
        }
        if (password.Length < 8)
        {
            error = "Mật khẩu phải có ít nhất 8 ký tự.";
            return false;
        }
        if (password.Length > 128)
        {
            error = "Mật khẩu không được vượt quá 128 ký tự.";
            return false;
        }
        error = string.Empty;
        return true;
    }

    private static string? NormalizePhone(string? phone)
    {
        if (string.IsNullOrWhiteSpace(phone)) return null;
        var normalized = Regex.Replace(phone, @"[\s().-]", string.Empty);
        if (normalized.StartsWith("+84"))
        {
            normalized = "0" + normalized[3..];
        }
        else if (normalized.StartsWith("84") && normalized.Length == 11)
        {
            normalized = "0" + normalized[2..];
        }
        if (!PhoneRegex().IsMatch(normalized)) return null;
        return normalized;
    }

    [GeneratedRegex(@"^0(3|5|7|8|9)[0-9]{8}$")]
    private static partial Regex PhoneRegex();

    private static bool HasControlChars(string value, bool allowNewlines = false)
    {
        foreach (var ch in value)
        {
            if (allowNewlines && ch is '\r' or '\n' or '\t') continue;
            if (char.IsControl(ch)) return true;
        }
        return false;
    }
}
