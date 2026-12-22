namespace BadmiBooking.Api.Domain.Enums;

public static class UserRoleType
{
    public const string Customer = "KHACH_HANG";
    public const string Owner = "CHU_SAN";
    public const string Admin = "ADMIN";

    public static bool IsValidRegistrationRole(string role)
        => string.Equals(role, Customer, StringComparison.OrdinalIgnoreCase) ||
           string.Equals(role, Owner, StringComparison.OrdinalIgnoreCase);

    public static bool IsValidLoginRole(string role)
        => string.Equals(role, Customer, StringComparison.OrdinalIgnoreCase) ||
           string.Equals(role, Owner, StringComparison.OrdinalIgnoreCase) ||
           string.Equals(role, Admin, StringComparison.OrdinalIgnoreCase);

    public static int GetPriority(string role) => role switch
    {
        Admin => 0,
        Owner => 1,
        _ => 2
    };
}
