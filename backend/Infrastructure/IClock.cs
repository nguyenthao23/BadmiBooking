namespace BadmiBooking.Api.Infrastructure;

public interface IClock
{
    DateTime UtcNow { get; }
    DateTimeOffset OffsetUtcNow { get; }
    DateTime LocalNow { get; }
}
