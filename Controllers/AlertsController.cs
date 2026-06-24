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
    public class AlertsController : ControllerBase
    {
        private readonly IncubatorDbContext _context;

        public AlertsController(IncubatorDbContext context)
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

        [HttpGet]
        public async Task<IActionResult> GetAlerts()
        {
            if (!IsLoggedIn()) return Unauthorized(new { message = "Not authenticated" });
            if (GetUserRole() == "Admin") return Forbid();

            var alerts = await _context.Alerts
                .OrderByDescending(a => a.Timestamp)
                .ToListAsync();

            return Ok(alerts);
        }

        [HttpPost("{id}/resolve")]
        public async Task<IActionResult> ResolveAlert(int id)
        {
            if (!IsLoggedIn() || GetUserRole() != "Doctor") return Unauthorized(new { message = "Unauthorized access" });

            var alert = await _context.Alerts.FindAsync(id);
            if (alert == null) return NotFound(new { message = "Alert not found" });

            if (alert.State == "NEW" || alert.State == "ACTIVE")
            {
                alert.State = "ACKNOWLEDGED";
                alert.AcknowledgedBy = HttpContext.Session.GetString("DoctorName") ?? "Doctor";
            }
            else if (alert.State == "ACKNOWLEDGED")
            {
                alert.State = "RESOLVED";
                alert.IsResolved = true;
            }

            _context.Entry(alert).State = EntityState.Modified;
            await _context.SaveChangesAsync();

            return Ok(new { success = true, alert });
        }
    }
}
