namespace BadmiBooking.Api.Dtos;

public sealed record RoleAccessResponse(
    string? UserId,
    string? FullName,
    string Role,
    bool Authorized = true);

public sealed record HealthStatusResponse(
    string Status,
    string Service);

public sealed record DatabaseHealthResponse(
    string Status,
    string? Database);
