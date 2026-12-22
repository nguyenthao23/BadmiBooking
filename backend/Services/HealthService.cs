using BadmiBooking.Api.Dtos;
using BadmiBooking.Api.Repositories.Interfaces;
using BadmiBooking.Api.Services.Interfaces;

namespace BadmiBooking.Api.Services;

public sealed class HealthService(IHealthRepository healthRepository) : IHealthService
{
    public async Task<DatabaseHealthResponse> GetReadinessAsync(CancellationToken ct)
        => new("ok", await healthRepository.GetReadyDatabaseNameAsync(ct));

    public HealthStatusResponse GetHealth() => new("ok", "BadmiBooking.Api");

    public async Task<DatabaseHealthResponse> GetDatabaseHealthAsync(CancellationToken ct)
    {
        var database = await healthRepository.GetDatabaseNameAsync(ct);
        return new DatabaseHealthResponse("ok", database);
    }
}
