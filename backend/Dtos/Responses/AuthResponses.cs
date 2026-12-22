namespace BadmiBooking.Api.Dtos;

public sealed record AuthUserSummary(
    int Id,
    string FullName,
    string Email,
    string Role,
    string? PhoneNumber = null);

public sealed record AuthResponse(
    int UserId,
    string FullName,
    string Email,
    string Role,
    string AccessToken,
    DateTime ExpiresAtUtc,
    bool Success = true,
    string Message = "Xác thực thành công!",
    object? Data = null,
    bool RequiresOtp = false,
    string? RegistrationType = null);

public sealed record CurrentUserResponse(
    int UserId,
    string FullName,
    string Email,
    string? Role,
    IReadOnlyList<string> Roles,
    string? PhoneNumber = null,
    string? AvatarUrl = null,
    string? SkillLevel = null,
    bool HasPassword = true,
    bool IsGoogleLinked = false);

public sealed record RegisterInitiationResponse(
    bool RequiresOtp,
    string Type,
    string Message,
    string? Email = null,
    AuthResponse? Auth = null);

public sealed record ForgotPasswordResponse(
    bool Success,
    string Message);

public sealed record ChangePasswordResponse(
    bool Success,
    string Message,
    string? AccessToken = null,
    DateTime? ExpiresAtUtc = null);
