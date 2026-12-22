namespace BadmiBooking.Api.Dtos;

public sealed record HealthStatusResponse(
    string Status,
    string Service);

public sealed record DatabaseHealthResponse(
    string Status,
    string? Database);
