using System;

namespace SmartBabyIncubator.Models
{
    public class GestureLog
    {
        public int Id { get; set; }
        public int BabyId { get; set; }
        public string Gesture { get; set; } = "sleep"; // happy, nervous, sleep, sleepy
        public DateTime Timestamp { get; set; } = DateTime.Now;
    }
}
