namespace BadmiBooking.Api.Domain.Common;

public abstract class Entity<TId>
{
    public TId Id { get; set; } = default!;
}

public abstract class Entity : Entity<int>
{
}

public abstract class AuditableEntity<TId> : Entity<TId>
{
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

public abstract class AuditableEntity : AuditableEntity<int>
{
}
