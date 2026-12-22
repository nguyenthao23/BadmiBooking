namespace BadmiBooking.Api.Domain.Entities;

public sealed class VenueDocument
{
    public long Id { get; set; }
    public int FacilityId { get; set; }
    public string DocumentType { get; set; } = "";
    public string StoragePath { get; set; } = "";
    public string Status { get; set; } = "CHO_DUYET";
    public int? ReviewedBy { get; set; }
    public string? RejectionReason { get; set; }
    public DateTime UploadedAt { get; set; } = DateTime.Now;
    public DateTime? ReviewedAt { get; set; }
}

public sealed class VenueApprovalHistory
{
    public long Id { get; set; }
    public int FacilityId { get; set; }
    public string? PreviousStatus { get; set; }
    public string NewStatus { get; set; } = "";
    public int AdminId { get; set; }
    public string? Reason { get; set; }
    public DateTime ChangedAt { get; set; } = DateTime.Now;
}
