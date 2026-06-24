using System;

namespace SmartBabyIncubator.Models
{
    public class Alert
    {
        public int Id { get; set; }
        public int BabyId { get; set; }
        public string BabyName { get; set; } = string.Empty;
        public string Message { get; set; } = string.Empty;
        public DateTime Timestamp { get; set; } = DateTime.Now;
        public bool IsResolved { get; set; } = false;
        public string Severity { get; set; } = "Critical"; // Critical, Warning
        public string? AcknowledgedBy { get; set; } // Doctor Name who acknowledged
        public string State { get; set; } = "NEW"; // NEW, ACTIVE, ACKNOWLEDGED, RESOLVED
    }
}
