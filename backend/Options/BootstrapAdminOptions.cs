namespace BadmiBooking.Api.Options;

public sealed class BootstrapAdminOptions
{
    public const string SectionName = "BootstrapAdmin";

    public bool Enabled { get; set; }
    public string SetupKey { get; set; } = string.Empty;
}
