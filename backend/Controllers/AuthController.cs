using BadmiBooking.Api.Dtos;
using BadmiBooking.Api.Options;
using BadmiBooking.Api.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.Extensions.Options;

namespace BadmiBooking.Api.Controllers;

[ApiController, Route("api/auth")]
public sealed class AuthController(
    IAuthService authService,
    IOptions<GoogleAuthOptions> googleOptions) : ControllerBase
{
    public const string AccessTokenCookieName = "badmi_access_token";

    private void SetAuthCookie(string token, DateTime expiresAtUtc)
    {
        var isHttps = Request.IsHttps;
        Response.Cookies.Append(AccessTokenCookieName, token, new CookieOptions
        {
            HttpOnly = true,
            Secure = isHttps,
            // Dùng Lax cho HTTP local để trình duyệt không chặn cookie; nếu HTTPS có thể dùng Lax/None
            SameSite = SameSiteMode.Lax,
            Expires = new DateTimeOffset(DateTime.SpecifyKind(expiresAtUtc, DateTimeKind.Utc)),
            Path = "/",
            IsEssential = true
        });
    }

    private void ClearAuthCookie()
    {
        Response.Cookies.Delete(AccessTokenCookieName, new CookieOptions
        {
            HttpOnly = true,
            Secure = Request.IsHttps,
            SameSite = SameSiteMode.Lax,
            Path = "/"
        });
    }

    [AllowAnonymous, HttpGet("google-config")]
    public IActionResult GoogleConfig()
    {
        return Ok(new
        {
            success = true,
            clientId = googleOptions.Value.ClientId ?? string.Empty
        });
    }

    [AllowAnonymous, HttpPost("google")]
    public async Task<IActionResult> LoginWithGoogle([FromBody] GoogleLoginRequest? request, CancellationToken ct)
    {
        var result = await authService.LoginWithGoogleAsync(request, ct);
        SetAuthCookie(result.AccessToken, result.ExpiresAtUtc);
        return Ok(result);
    }

    [AllowAnonymous, HttpPost("register")]
    public async Task<IActionResult> Register([FromBody] RegisterRequest? request, CancellationToken ct)
    {
        var result = await authService.RegisterAsync(request, ct);
        if (!string.IsNullOrWhiteSpace(result.AccessToken))
        {
            SetAuthCookie(result.AccessToken, result.ExpiresAtUtc);
        }
        return Ok(result);
    }

    [AllowAnonymous, HttpPost("register/verify-otp")]
    public async Task<IActionResult> VerifyRegistrationOtp([FromBody] VerifyRegistrationOtpRequest? request, CancellationToken ct)
    {
        var result = await authService.VerifyRegistrationOtpAsync(request, ct);
        if (!string.IsNullOrWhiteSpace(result.AccessToken))
        {
            SetAuthCookie(result.AccessToken, result.ExpiresAtUtc);
        }
        return Ok(result);
    }

    [AllowAnonymous, HttpPost("register/resend-otp")]
    public async Task<IActionResult> ResendRegistrationOtp([FromBody] ResendRegistrationOtpRequest? request, CancellationToken ct)
    {
        var result = await authService.ResendRegistrationOtpAsync(request, ct);
        return Ok(result);
    }

    [AllowAnonymous, HttpPost("login")]
    public async Task<IActionResult> Login([FromBody] LoginRequest? request, CancellationToken ct)
    {
        var result = await authService.LoginAsync(request, ct);
        SetAuthCookie(result.AccessToken, result.ExpiresAtUtc);
        return Ok(result);
    }

    [Authorize, HttpGet("me")]
    public async Task<IActionResult> Me(CancellationToken ct)
    {
        var user = await authService.GetCurrentUserAsync(ct);
        return Ok(new
        {
            success = true,
            userId = user.UserId,
            fullName = user.FullName,
            email = user.Email,
            role = user.Role,
            roles = user.Roles,
            hasPassword = user.HasPassword,
            isGoogleLinked = user.IsGoogleLinked,
            data = new
            {
                id = user.UserId,
                userId = user.UserId,
                fullName = user.FullName,
                email = user.Email,
                role = user.Role,
                roles = user.Roles,
                phoneNumber = user.PhoneNumber,
                avatarUrl = user.AvatarUrl,
                hasPassword = user.HasPassword,
                isGoogleLinked = user.IsGoogleLinked,
                level = "Mới chơi"
            }
        });
    }

    [Authorize, HttpPost("logout")]
    public async Task<IActionResult> Logout(CancellationToken ct)
    {
        await authService.LogoutAsync(ct);
        ClearAuthCookie();
        return Ok(new { success = true, message = "Đăng xuất thành công." });
    }

    [Authorize, HttpPost("change-password")]
    public async Task<IActionResult> ChangePassword([FromBody] ChangePasswordRequest? request, CancellationToken ct)
    {
        var result = await authService.ChangePasswordAsync(request, ct);
        if (!string.IsNullOrWhiteSpace(result.AccessToken) && result.ExpiresAtUtc.HasValue)
        {
            SetAuthCookie(result.AccessToken, result.ExpiresAtUtc.Value);
        }
        return Ok(result);
    }

    [AllowAnonymous, HttpPost("forgot-password")]
    [EnableRateLimiting("PasswordRecovery")]
    public async Task<IActionResult> ForgotPassword([FromBody] ForgotPasswordRequest? request, CancellationToken ct)
    {
        var result = await authService.ForgotPasswordAsync(request, ct);
        return Ok(result);
    }

    [AllowAnonymous, HttpPost("reset-password")]
    [EnableRateLimiting("PasswordRecovery")]
    public async Task<IActionResult> ResetPassword([FromBody] ResetPasswordRequest? request, CancellationToken ct)
    {
        await authService.ResetPasswordAsync(request, ct);
        return Ok(new { success = true, message = "Đặt lại mật khẩu thành công! Vui lòng đăng nhập lại." });
    }

    [AllowAnonymous, HttpPost("bootstrap-admin")]
    public async Task<IActionResult> BootstrapAdmin([FromBody] BootstrapAdminRequest? request, CancellationToken ct)
    {
        var result = await authService.BootstrapAdminAsync(request, ct);
        if (result is AuthResponse authResult)
        {
            SetAuthCookie(authResult.AccessToken, authResult.ExpiresAtUtc);
        }
        return Created("/api/auth/login", result);
    }
    
}
