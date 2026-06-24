using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using SmartBabyIncubator.Models;
using System;
using System.Threading.Tasks;

namespace SmartBabyIncubator.Controllers
{
    [ApiController]
    [Route("api/[controller]")]
    public class AuthController : ControllerBase
    {
        private readonly IncubatorDbContext _context;

        public AuthController(IncubatorDbContext context)
        {
            _context = context;
        }

        public class LoginRequest
        {
            public string Email { get; set; } = string.Empty;
            public string Password { get; set; } = string.Empty;
        }

        [HttpPost("login")]
        public async Task<IActionResult> Login([FromBody] LoginRequest request)
        {
            if (string.IsNullOrWhiteSpace(request.Email) || string.IsNullOrWhiteSpace(request.Password))
            {
                return BadRequest(new { message = "Username and password are required" });
            }

            var trimmedEmail = request.Email.Trim().ToLowerInvariant();
            var trimmedPassword = request.Password.Trim();

            var doctor = await _context.Doctors
                .FirstOrDefaultAsync(d => (d.Email.ToLower() == trimmedEmail || (d.Role == "Admin" && trimmedEmail == "admin")) && d.Password == trimmedPassword);

            if (doctor == null)
            {
                return Unauthorized(new { message = "Invalid username or password" });
            }

            if (!doctor.IsActive)
            {
                return StatusCode(StatusCodes.Status403Forbidden, new { message = "This account has been deactivated. Please contact an administrator." });
            }

            HttpContext.Session.SetString("DoctorEmail", doctor.Email);
            HttpContext.Session.SetString("DoctorName", doctor.Name);
            HttpContext.Session.SetString("DoctorRole", doctor.Role);

            return Ok(new
            {
                email = doctor.Email,
                name = doctor.Name,
                role = doctor.Role
            });
        }

        [HttpPost("logout")]
        public IActionResult Logout()
        {
            HttpContext.Session.Clear();
            return Ok(new { message = "Logged out successfully" });
        }

        [HttpGet("current")]
        public IActionResult GetCurrentUser()
        {
            var email = HttpContext.Session.GetString("DoctorEmail");
            if (string.IsNullOrEmpty(email))
            {
                return Unauthorized(new { message = "Not authenticated" });
            }

            return Ok(new
            {
                email = email,
                name = HttpContext.Session.GetString("DoctorName") ?? "Doctor",
                role = HttpContext.Session.GetString("DoctorRole") ?? "Doctor"
            });
        }
    }
}
