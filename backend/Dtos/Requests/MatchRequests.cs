namespace BadmiBooking.Api.Dtos;

public sealed record CreateMatchRequest(
    int CourtId,
    DateOnly MatchDate,
    TimeOnly StartTime,
    TimeOnly EndTime,
    byte TotalSlots,
    byte? MinimumSlots = null,
    string? SkillLevel = null,
    string? Description = null,
    string? PhoneNumber = null);

public sealed record ApplyMatchRequest(
    string? SkillLevel,
    string? Note,
    string? PhoneNumber = null);

public sealed record PayRemainingMatchRequest(string? BankCode = null, string? FrontendReturnUrl = null);
