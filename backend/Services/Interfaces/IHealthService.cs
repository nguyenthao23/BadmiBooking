using BadmiBooking.Api.Dtos;

namespace BadmiBooking.Api.Services.Interfaces;

public interface IHealthService
{
    HealthStatusResponse GetHealth();
    Task<DatabaseHealthResponse> GetDatabaseHealthAsync(CancellationToken ct);
    Task<DatabaseHealthResponse> GetReadinessAsync(CancellationToken ct);
}
