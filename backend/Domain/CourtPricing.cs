using System.Text.Json;

namespace BadmiBooking.Api.Domain;

// Existing schema has two rates. Do not invent a third peak/weekend tariff.
public static class CourtPricing
{
    public static bool IsHalfHour(TimeOnly time) => time.Ticks % TimeSpan.FromMinutes(30).Ticks == 0;

    public static (decimal Total, string Snapshot) Calculate(TimeSpan start, TimeSpan end, decimal dayRate, decimal nightRate, TimeSpan? eveningCutoff = null)
    {
        if (start < TimeSpan.Zero || end > TimeSpan.FromDays(1) || start >= end ||
            start.Ticks % TimeSpan.FromMinutes(30).Ticks != 0 || end.Ticks % TimeSpan.FromMinutes(30).Ticks != 0 ||
            dayRate <= 0 || nightRate <= 0)
            throw new ArgumentException("Khoảng giờ hoặc đơn giá sân không hợp lệ.");
        var cutoff = eveningCutoff ?? TimeSpan.FromHours(17);
        var slots = new List<object>();
        decimal total = 0;
        for (var slot = start; slot < end; slot += TimeSpan.FromMinutes(30))
        {
            var evening = slot >= cutoff;
            var hourlyRate = evening ? nightRate : dayRate;
            var slotAmount = Math.Round(hourlyRate / 2m, 0, MidpointRounding.AwayFromZero);
            total += slotAmount;
            slots.Add(new { startTime = slot.ToString(@"hh\:mm"),
                endTime = (slot + TimeSpan.FromMinutes(30)).ToString(@"hh\:mm"),
                rateType = evening ? $"TOI_TU_{cutoff:hh\\:mm}" : $"BAN_NGAY_TRUOC_{cutoff:hh\\:mm}", hourlyRate, slotAmount });
        }
        return (total, JsonSerializer.Serialize(slots));
    }
}
