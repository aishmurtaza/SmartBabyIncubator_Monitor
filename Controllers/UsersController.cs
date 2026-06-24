using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using SmartBabyIncubator.Models;
using System;
using System.Linq;
using System.Threading.Tasks;

namespace SmartBabyIncubator.Controllers
{
    [ApiController]
    [Route("api/[controller]")]
    public class UsersController : ControllerBase
    {
        private readonly IncubatorDbContext _context;

        public UsersController(IncubatorDbContext context)
        {
            _context = context;
        }

        private bool IsAdmin()
        {
            return HttpContext.Session.GetString("DoctorRole") == "Admin";
        }

        public class AddDoctorRequest
        {
            public string Email { get; set; } = string.Empty;
            public string Password { get; set; } = string.Empty;
            public string Name { get; set; } = string.Empty;
        }

        public class ResetPasswordRequest
        {
            public string NewPassword { get; set; } = string.Empty;
        }

        [HttpGet]
        public async Task<IActionResult> GetDoctors()
        {
            if (!IsAdmin()) return Unauthorized(new { message = "Admin authorization required" });

            var doctors = await _context.Doctors
                .Where(d => d.Role != "Admin")
                .ToListAsync();

            return Ok(doctors);
        }

        [HttpPost]
        public async Task<IActionResult> AddDoctor([FromBody] AddDoctorRequest request)
        {
            if (!IsAdmin()) return Unauthorized(new { message = "Admin authorization required" });

            if (string.IsNullOrWhiteSpace(request.Email) || string.IsNullOrWhiteSpace(request.Password) || string.IsNullOrWhiteSpace(request.Name))
            {
                return BadRequest(new { message = "All fields are required" });
            }

            var trimmedEmail = request.Email.Trim().ToLowerInvariant();
            var trimmedPassword = request.Password.Trim();
            var trimmedName = request.Name.Trim();

            var existing = await _context.Doctors.FirstOrDefaultAsync(d => d.Email.ToLower() == trimmedEmail);
            if (existing != null)
            {
                return BadRequest(new { message = "A doctor with this username already exists" });
            }

            var doctor = new Doctor
            {
                Email = trimmedEmail,
                Password = trimmedPassword,
                Name = trimmedName,
                Role = "Doctor",
                IsActive = true
            };

            _context.Doctors.Add(doctor);
            await _context.SaveChangesAsync();

            return Ok(new { success = true, doctor });
        }

        [HttpPost("{id}/toggle")]
        public async Task<IActionResult> ToggleDoctorActive(int id)
        {
            if (!IsAdmin()) return Unauthorized(new { message = "Admin authorization required" });

            var doctor = await _context.Doctors.FindAsync(id);
            if (doctor == null || doctor.Role == "Admin")
            {
                return NotFound(new { message = "Doctor not found or cannot be modified" });
            }

            doctor.IsActive = !doctor.IsActive;
            _context.Entry(doctor).State = EntityState.Modified;
            await _context.SaveChangesAsync();

            return Ok(new { success = true, isActive = doctor.IsActive });
        }

        [HttpPost("{id}/reset-password")]
        public async Task<IActionResult> ResetDoctorPassword(int id, [FromBody] ResetPasswordRequest request)
        {
            if (!IsAdmin()) return Unauthorized(new { message = "Admin authorization required" });

            if (string.IsNullOrWhiteSpace(request.NewPassword))
            {
                return BadRequest(new { message = "Password cannot be empty" });
            }

            var doctor = await _context.Doctors.FindAsync(id);
            if (doctor == null || doctor.Role == "Admin")
            {
                return NotFound(new { message = "Doctor not found or cannot be modified" });
            }

            doctor.Password = request.NewPassword;
            _context.Entry(doctor).State = EntityState.Modified;
            await _context.SaveChangesAsync();

            return Ok(new { success = true });
        }
    }
}
