using BadmiBooking.Api.Dtos;

namespace BadmiBooking.Api.Services.Interfaces;

public interface IAuthService
{
    Task<AuthResponse> RegisterAsync(RegisterRequest? request, CancellationToken ct);
    Task<AuthResponse> VerifyRegistrationOtpAsync(VerifyRegistrationOtpRequest? request, CancellationToken ct);
    Task<ForgotPasswordResponse> ResendRegistrationOtpAsync(ResendRegistrationOtpRequest? request, CancellationToken ct);
    Task<AuthResponse> LoginAsync(LoginRequest? request, CancellationToken ct);
    Task<AuthResponse> LoginWithGoogleAsync(GoogleLoginRequest? request, CancellationToken ct);
    CurrentUserResponse GetCurrentUser();
    Task<CurrentUserResponse> GetCurrentUserAsync(CancellationToken ct);
    Task LogoutAsync(CancellationToken ct);
    Task<object> BootstrapAdminAsync(BootstrapAdminRequest? request, CancellationToken ct);
    Task<ChangePasswordResponse> ChangePasswordAsync(ChangePasswordRequest? request, CancellationToken ct);
    Task<ForgotPasswordResponse> ForgotPasswordAsync(ForgotPasswordRequest? request, CancellationToken ct);
    Task ResetPasswordAsync(ResetPasswordRequest? request, CancellationToken ct);
}
