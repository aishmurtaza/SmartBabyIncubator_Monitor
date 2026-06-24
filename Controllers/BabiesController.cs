using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using SmartBabyIncubator.Models;
using SmartBabyIncubator.Services;
using System;
using System.Linq;
using System.Threading.Tasks;

namespace SmartBabyIncubator.Controllers
{
    [ApiController]
    [Route("api/[controller]")]
    public class BabiesController : ControllerBase
    {
        private readonly IncubatorDbContext _context;

        public BabiesController(IncubatorDbContext context)
        {
            _context = context;
        }

        private bool IsLoggedIn()
        {
            return HttpContext.Session.GetString("DoctorEmail") != null;
        }

        private string? GetUserRole()
        {
            return HttpContext.Session.GetString("DoctorRole");
        }

        public class BabyRequest
        {
            public string Name { get; set; } = string.Empty;
            public string Ip { get; set; } = string.Empty;
        }

        [HttpGet]
        public async Task<IActionResult> GetBabies()
        {
            if (!IsLoggedIn()) return Unauthorized(new { message = "Not authenticated" });
            if (GetUserRole() == "Admin") return Forbid();

            var babies = await _context.Babies.ToListAsync();
            return Ok(babies);
        }

        [HttpGet("{id}")]
        public async Task<IActionResult> GetBaby(int id)
        {
            if (!IsLoggedIn()) return Unauthorized(new { message = "Not authenticated" });
            if (GetUserRole() == "Admin") return Forbid();

            var baby = await _context.Babies.FindAsync(id);
            if (baby == null) return NotFound(new { message = "Baby not found" });

            // Mark as active baby monitored when viewed
            ActiveMonitoringState.ActiveBabyId = baby.Id;

            // Get last logged gesture
            var lastReading = await _context.GestureLogs
                .Where(r => r.BabyId == baby.Id)
                .OrderByDescending(r => r.Timestamp)
                .FirstOrDefaultAsync();

            return Ok(new { baby, lastReading });
        }

        [HttpPost]
        public async Task<IActionResult> AddBaby([FromBody] BabyRequest request)
        {
            if (!IsLoggedIn() || GetUserRole() != "Doctor") return Unauthorized(new { message = "Unauthorized access" });

            if (string.IsNullOrWhiteSpace(request.Name))
            {
                return BadRequest(new { message = "Name is required" });
            }

            var baby = new Baby
            {
                Name = request.Name.Trim(),
                IncubatorIp = string.IsNullOrWhiteSpace(request.Ip) ? "localhost:5000" : request.Ip.Trim(),
                Status = "Offline",
                BirthDate = DateTime.Now
            };

            _context.Babies.Add(baby);
            await _context.SaveChangesAsync();

            return Ok(new { success = true, babyId = baby.Id, baby });
        }

        [HttpPut("{id}")]
        public async Task<IActionResult> UpdateBaby(int id, [FromBody] BabyRequest request)
        {
            if (!IsLoggedIn() || GetUserRole() != "Doctor") return Unauthorized(new { message = "Unauthorized access" });

            var baby = await _context.Babies.FindAsync(id);
            if (baby == null) return NotFound(new { message = "Baby not found" });

            if (string.IsNullOrWhiteSpace(request.Name))
            {
                return BadRequest(new { message = "Name is required" });
            }

            baby.Name = request.Name.Trim();
            baby.IncubatorIp = request.Ip.Trim();

            _context.Entry(baby).State = EntityState.Modified;
            await _context.SaveChangesAsync();

            return Ok(new { success = true });
        }

        [HttpDelete("{id}")]
        public async Task<IActionResult> DeleteBaby(int id)
        {
            if (!IsLoggedIn() || GetUserRole() != "Doctor") return Unauthorized(new { message = "Unauthorized access" });

            var baby = await _context.Babies.FindAsync(id);
            if (baby == null) return NotFound(new { message = "Baby not found" });

            // Remove associated gesture logs and alerts
            var readings = _context.GestureLogs.Where(r => r.BabyId == id);
            _context.GestureLogs.RemoveRange(readings);

            var alerts = _context.Alerts.Where(a => a.BabyId == id);
            _context.Alerts.RemoveRange(alerts);

            _context.Babies.Remove(baby);
            await _context.SaveChangesAsync();

            return Ok(new { success = true });
        }

        [HttpPost("{id}/active")]
        public IActionResult SetActiveBaby(int id)
        {
            if (!IsLoggedIn() || GetUserRole() != "Doctor") return Unauthorized(new { message = "Unauthorized access" });
            ActiveMonitoringState.ActiveBabyId = id;
            return Ok(new { success = true });
        }

        [HttpGet("{id}/gestures")]
        public async Task<IActionResult> GetGestureHistory(int id, [FromQuery] int count = 10)
        {
            if (!IsLoggedIn() || GetUserRole() != "Doctor") return Unauthorized(new { message = "Unauthorized access" });

            var history = await _context.GestureLogs
                .Where(r => r.BabyId == id)
                .OrderByDescending(r => r.Timestamp)
                .Take(count)
                .Select(r => new
                {
                    gesture = r.Gesture,
                    timestamp = r.Timestamp.ToString("yyyy-MM-dd HH:mm:ss")
                })
                .ToListAsync();

            return Ok(history);
        }
    }
}
