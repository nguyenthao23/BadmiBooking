using System.Security.Cryptography;
using System.Text;
using System.Net;
using BadmiBooking.Api.Options;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;

namespace BadmiBooking.Api.Services;

/// <summary>VNPAY PAY v2.1.0 URL generation and HMAC-SHA512 signature validation.</summary>
public sealed class VnpayGateway(IOptions<VnpayOptions> options)
{
    private readonly VnpayOptions _options = options.Value;

    public VnpayOptions Settings => _options;

    public string EffectiveReturnUrl =>
        !string.IsNullOrWhiteSpace(Settings.ReturnUrl)
            ? Settings.ReturnUrl
            : "http://localhost:5000/api/payments/vnpay/return";

    public string EffectiveFrontendReturnUrl =>
        !string.IsNullOrWhiteSpace(Settings.FrontendReturnUrl)
            ? Settings.FrontendReturnUrl
            : "http://localhost:5500/badmi-book-v2/frontend/pages/vnpay_return.html";

    public bool IsConfigured => Settings.Enabled
        && !string.IsNullOrWhiteSpace(Settings.TmnCode)
        && !string.IsNullOrWhiteSpace(Settings.HashSecret)
        && Uri.TryCreate(Settings.PaymentUrl, UriKind.Absolute, out var paymentUri)
        && paymentUri.Scheme == Uri.UriSchemeHttps
        && Uri.TryCreate(EffectiveReturnUrl, UriKind.Absolute, out _)
        && Uri.TryCreate(EffectiveFrontendReturnUrl, UriKind.Absolute, out _);

    public string CreatePaymentUrl(IDictionary<string, string> parameters)
    {
        if (!IsConfigured)
            throw new InvalidOperationException("VNPAY chưa được cấu hình đầy đủ. Kiểm tra Vnpay trong User Secrets/biến môi trường.");

        var sorted = new SortedDictionary<string, string>(parameters, StringComparer.Ordinal);
        var signData = BuildSignData(sorted);
        sorted["vnp_SecureHash"] = ComputeSignature(signData);

        var query = string.Join("&", sorted.Select(pair =>
            $"{WebUtility.UrlEncode(pair.Key)}={WebUtility.UrlEncode(pair.Value)}"));
        return $"{Settings.PaymentUrl}?{query}";
    }

    public bool TryValidateQuery(IQueryCollection query, out SortedDictionary<string, string> parameters)
    {
        parameters = new SortedDictionary<string, string>(StringComparer.Ordinal);
        if (string.IsNullOrWhiteSpace(Settings.HashSecret)) return false;

        string? suppliedHash = null;
        foreach (var item in query)
        {
            if (!item.Key.StartsWith("vnp_", StringComparison.Ordinal)) continue;
            if (item.Value.Count != 1) return false;
            var value = item.Value.ToString();
            if (item.Key.Equals("vnp_SecureHash", StringComparison.Ordinal))
            {
                suppliedHash = value;
                continue;
            }
            if (item.Key.Equals("vnp_SecureHashType", StringComparison.Ordinal)) continue;
            parameters[item.Key] = value;
        }

        if (string.IsNullOrWhiteSpace(suppliedHash)) return false;
        var calculated = ComputeSignature(BuildSignData(parameters));
        var suppliedBytes = Encoding.ASCII.GetBytes(suppliedHash.ToLowerInvariant());
        var calculatedBytes = Encoding.ASCII.GetBytes(calculated);
        return suppliedBytes.Length == calculatedBytes.Length
            && CryptographicOperations.FixedTimeEquals(suppliedBytes, calculatedBytes);
    }

    private string ComputeSignature(string data)
    {
        var key = Encoding.UTF8.GetBytes(Settings.HashSecret);
        var bytes = HMACSHA512.HashData(key, Encoding.UTF8.GetBytes(data));
        return Convert.ToHexString(bytes).ToLowerInvariant();
    }

    // PAY v2.1.0 signs the sorted URL-encoded key=value data (spaces use '+').
    // Official migration guide: https://sandbox.vnpayment.vn/apis/docs/chuyen-doi-thuat-toan/changeTypeHash.html
    private static string BuildSignData(IEnumerable<KeyValuePair<string, string>> parameters)
        => string.Join("&", parameters
            .Where(pair => !string.IsNullOrEmpty(pair.Value))
            .OrderBy(pair => pair.Key, StringComparer.Ordinal)
            .Select(pair => $"{WebUtility.UrlEncode(pair.Key)}={WebUtility.UrlEncode(pair.Value)}"));
}
