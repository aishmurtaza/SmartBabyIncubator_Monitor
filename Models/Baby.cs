using System;

namespace SmartBabyIncubator.Models
{
    public class Baby
    {
        public int Id { get; set; }
        public string Name { get; set; } = string.Empty;
        public string Status { get; set; } = "Stable"; // Stable, Observation, Critical
        public DateTime BirthDate { get; set; } = DateTime.Now;
        public string IncubatorIp { get; set; } = string.Empty; // Mobile Webcam IP
        public string CameraState { get; set; } = "OFFLINE"; // ONLINE, OFFLINE, DEGRADED
    }
}
