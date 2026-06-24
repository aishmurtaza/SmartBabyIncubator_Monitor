namespace SmartBabyIncubator.Models
{
    public class Doctor
    {
        public int Id { get; set; }
        public string Email { get; set; } = string.Empty;
        public string Password { get; set; } = string.Empty;
        public string Name { get; set; } = string.Empty;
        public string Role { get; set; } = "Doctor"; // Admin, Doctor
        public bool IsActive { get; set; } = true;
    }
}
