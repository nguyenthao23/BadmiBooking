namespace BadmiBooking.Api.Options;

public sealed class VnpayOptions
{
    public const string SectionName = "Vnpay";

    public bool Enabled { get; set; } = true;
    public string TmnCode { get; set; } = string.Empty;
    public string HashSecret { get; set; } = string.Empty;
    public string PaymentUrl { get; set; } = "https://sandbox.vnpayment.vn/paymentv2/vpcpay.html";
    public string ReturnUrl { get; set; } = "http://localhost:5000/api/payments/vnpay/return";
    public string FrontendReturnUrl { get; set; } = "http://localhost:5500/badmi-book-v2/frontend/pages/vnpay_return.html";
    public int PaymentWindowMinutes { get; set; } = 15;
    public string DefaultLocale { get; set; } = "vn";
    public string DefaultOrderType { get; set; } = "other";
}
