using BadmiBooking.Api.Domain.Common;

namespace BadmiBooking.Api.Domain.Entities;

public sealed class Area : Entity
{
    public string Name { get; set; } = string.Empty;
    public int DisplayOrder { get; set; } = 0;
    public bool Status { get; set; } = true;

    public ICollection<Facility> Facilities { get; set; } = new List<Facility>();
}
