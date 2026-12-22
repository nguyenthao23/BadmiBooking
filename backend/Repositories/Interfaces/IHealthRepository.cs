namespace BadmiBooking.Api.Repositories.Interfaces;

public interface IHealthRepository
{
    Task<string?> GetDatabaseNameAsync(CancellationToken ct);
    Task<string?> GetReadyDatabaseNameAsync(CancellationToken ct);
}
