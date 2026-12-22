namespace BadmiBooking.Api.Dtos;

public sealed record RegisterRequest(
    string? FullName,
    string? Email,
    string? Password,
    string? Role = "KHACH_HANG",
    string? PhoneNumber = null,
    bool? RememberMe = null,
    OwnerVenueRegistration? Venue = null);

public sealed record LoginRequest(
    string? Email,
    string? Password,
    string? Role = null,
    bool? RememberMe = null);

public sealed record BootstrapAdminRequest(
    string? SetupKey,
    string? FullName,
    string? Email,
    string? Password);

public sealed record ChangePasswordRequest(
    string? OldPassword,
    string? NewPassword,
    string? ConfirmPassword);

public sealed record ForgotPasswordRequest(
    string? Email);

public sealed record ResetPasswordRequest(
    string? Email,
    string? Otp,
    string? NewPassword,
    string? ConfirmPassword);

public sealed record GoogleLoginRequest(
    string? Credential = null,
    string? IdToken = null,
    string? AccessToken = null,
    string? Role = null,
    bool? RememberMe = null,
    OwnerVenueRegistration? Venue = null);

public sealed record VerifyRegistrationOtpRequest(
    string? Email,
    string? Otp,
    bool? RememberMe = null);

public sealed record ResendRegistrationOtpRequest(
    string? Email);

public sealed record OwnerVenueRegistration(string Name, string? Address, int AreaId, string? PhoneNumber = null, string? Description = null);
