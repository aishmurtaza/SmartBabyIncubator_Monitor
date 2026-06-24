using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;
using SmartBabyIncubator.Models;
using SmartBabyIncubator.Services;
using System.Diagnostics;
using System.Linq;
using System.Threading.Tasks;

namespace SmartBabyIncubator.Controllers
{
    public class HomeController : Controller
    {
        private readonly IncubatorDbContext _context;
        private readonly ILogger<HomeController> _logger;

        public HomeController(IncubatorDbContext context, ILogger<HomeController> logger)
        {
            _context = context;
            _logger = logger;
        }

        private bool IsLoggedIn()
        {
            return HttpContext.Session.GetString("DoctorEmail") != null;
        }

        private string? GetUserRole()
        {
            return HttpContext.Session.GetString("DoctorRole");
        }

        public async Task<IActionResult> Index()
        {
            if (!IsLoggedIn()) return RedirectToAction("Login");
            if (GetUserRole() == "Admin") return RedirectToAction("Users");

            ViewBag.IsSidecarOnline = GestureLoggingService.IsSidecarOnline;

            var babies = await _context.Babies.ToListAsync();
            return View(babies);
        }

        public IActionResult Splash()
        {
            return RedirectToAction("Index");
        }

        [HttpGet]
        public IActionResult Login()
        {
            if (IsLoggedIn())
            {
                if (GetUserRole() == "Admin") return RedirectToAction("Users");
                return RedirectToAction("Index");
            }
            return View();
        }

        [HttpPost]
        public async Task<IActionResult> Login(string email, string password)
        {
            if (string.IsNullOrWhiteSpace(email) || string.IsNullOrWhiteSpace(password))
            {
                ViewBag.Error = "Username and password are required";
                return View();
            }

            var trimmedEmail = email.Trim().ToLowerInvariant();
            var trimmedPassword = password.Trim();

            var doctor = await _context.Doctors
                .FirstOrDefaultAsync(d => (d.Email.ToLower() == trimmedEmail || (d.Role == "Admin" && trimmedEmail == "admin")) && d.Password == trimmedPassword);

            if (doctor != null)
            {
                if (!doctor.IsActive)
                {
                    ViewBag.Error = "This account has been deactivated. Please contact an administrator.";
                    return View();
                }

                HttpContext.Session.SetString("DoctorEmail", doctor.Email);
                HttpContext.Session.SetString("DoctorName", doctor.Name);
                HttpContext.Session.SetString("DoctorRole", doctor.Role);

                if (doctor.Role == "Admin")
                {
                    return RedirectToAction("Users");
                }
                return RedirectToAction("Index");
            }

            ViewBag.Error = "Invalid username or password";
            return View();
        }

        public IActionResult Logout()
        {
            HttpContext.Session.Clear();
            return RedirectToAction("Login");
        }

        public async Task<IActionResult> Babies()
        {
            if (!IsLoggedIn()) return RedirectToAction("Login");
            if (GetUserRole() == "Admin") return RedirectToAction("Users");

            var babies = await _context.Babies.ToListAsync();
            return View(babies);
        }

        public async Task<IActionResult> Alerts()
        {
            if (!IsLoggedIn()) return RedirectToAction("Login");
            if (GetUserRole() == "Admin") return RedirectToAction("Users");

            var alerts = await _context.Alerts
                .OrderByDescending(a => a.Timestamp)
                .ToListAsync();

            return View(alerts);
        }

        public async Task<IActionResult> IncubatorView(int? id)
        {
            if (!IsLoggedIn()) return RedirectToAction("Login");
            if (GetUserRole() == "Admin") return RedirectToAction("Users");

            Baby? baby = null;
            if (id.HasValue)
            {
                baby = await _context.Babies.FindAsync(id.Value);
            }
            else
            {
                baby = await _context.Babies.FirstOrDefaultAsync();
            }

            if (baby == null)
            {
                return RedirectToAction("Index");
            }

            // Mark this baby as the active baby being monitored by C# background service
            ActiveMonitoringState.ActiveBabyId = baby.Id;

            // Get last logged gesture
            var lastReading = await _context.GestureLogs
                .Where(r => r.BabyId == baby.Id)
                .OrderByDescending(r => r.Timestamp)
                .FirstOrDefaultAsync();

            ViewBag.LastReading = lastReading;

            return View(baby);
        }

        // ==================== AJAX / API ENDPOINTS ====================

        [HttpPost]
        public async Task<IActionResult> AddBaby(string name, string ip)
        {
            if (!IsLoggedIn() || GetUserRole() != "Doctor") return Unauthorized();

            if (string.IsNullOrWhiteSpace(name))
            {
                return Json(new { success = false, message = "Name is required" });
            }

            var baby = new Baby
            {
                Name = name,
                IncubatorIp = ip ?? "localhost:5000",
                Status = "Offline",
                BirthDate = DateTime.Now
            };

            _context.Babies.Add(baby);
            await _context.SaveChangesAsync();

            return Json(new { success = true, babyId = baby.Id });
        }

        [HttpPost]
        public async Task<IActionResult> UpdateBaby(int id, string name, string ip)
        {
            if (!IsLoggedIn() || GetUserRole() != "Doctor") return Unauthorized();

            var baby = await _context.Babies.FindAsync(id);
            if (baby == null) return Json(new { success = false, message = "Baby not found" });

            if (string.IsNullOrWhiteSpace(name))
            {
                return Json(new { success = false, message = "Name is required" });
            }

            baby.Name = name;
            baby.IncubatorIp = ip;

            _context.Entry(baby).State = EntityState.Modified;
            await _context.SaveChangesAsync();

            return Json(new { success = true });
        }

        [HttpPost]
        public async Task<IActionResult> DeleteBaby(int id)
        {
            if (!IsLoggedIn() || GetUserRole() != "Doctor") return Unauthorized();

            var baby = await _context.Babies.FindAsync(id);
            if (baby == null) return Json(new { success = false, message = "Baby not found" });

            // Remove associated gesture logs and alerts
            var readings = _context.GestureLogs.Where(r => r.BabyId == id);
            _context.GestureLogs.RemoveRange(readings);

            var alerts = _context.Alerts.Where(a => a.BabyId == id);
            _context.Alerts.RemoveRange(alerts);

            _context.Babies.Remove(baby);
            await _context.SaveChangesAsync();

            return Json(new { success = true });
        }

        [HttpPost]
        public async Task<IActionResult> ResolveAlert(int id)
        {
            if (!IsLoggedIn() || GetUserRole() != "Doctor") return Unauthorized();

            var alert = await _context.Alerts.FindAsync(id);
            if (alert == null) return Json(new { success = false, message = "Alert not found" });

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

            return Json(new { success = true });
        }

        [HttpPost]
        public IActionResult SetActiveBaby(int id)
        {
            if (!IsLoggedIn() || GetUserRole() != "Doctor") return Unauthorized();
            ActiveMonitoringState.ActiveBabyId = id;
            return Json(new { success = true });
        }

        [HttpGet]
        public async Task<IActionResult> GetGestureHistory(int babyId, int count = 10)
        {
            if (!IsLoggedIn() || GetUserRole() != "Doctor") return Unauthorized();

            var history = await _context.GestureLogs
                .Where(r => r.BabyId == babyId)
                .OrderByDescending(r => r.Timestamp)
                .Take(count)
                .Select(r => new
                {
                    gesture = r.Gesture,
                    timestamp = r.Timestamp.ToString("yyyy-MM-dd HH:mm:ss")
                })
                .ToListAsync();

            return Json(history);
        }

        // ==================== USER MANAGEMENT (ADMIN ONLY) ====================

        [HttpGet]
        public async Task<IActionResult> Users()
        {
            if (!IsLoggedIn()) return RedirectToAction("Login");
            if (GetUserRole() != "Admin") return RedirectToAction("Index");

            var doctors = await _context.Doctors
                .Where(d => d.Role != "Admin")
                .ToListAsync();

            return View(doctors);
        }

        [HttpPost]
        public async Task<IActionResult> AddDoctor(string email, string password, string name)
        {
            if (!IsLoggedIn() || GetUserRole() != "Admin") return Unauthorized();

            if (string.IsNullOrWhiteSpace(email) || string.IsNullOrWhiteSpace(password) || string.IsNullOrWhiteSpace(name))
            {
                return Json(new { success = false, message = "All fields are required" });
            }

            var trimmedEmail = email.Trim().ToLowerInvariant();
            var trimmedPassword = password.Trim();
            var trimmedName = name.Trim();

            var existing = await _context.Doctors.FirstOrDefaultAsync(d => d.Email.ToLower() == trimmedEmail);
            if (existing != null)
            {
                return Json(new { success = false, message = "A doctor with this username already exists" });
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

            return Json(new { success = true });
        }

        [HttpPost]
        public async Task<IActionResult> ToggleDoctorActive(int id)
        {
            if (!IsLoggedIn() || GetUserRole() != "Admin") return Unauthorized();

            var doctor = await _context.Doctors.FindAsync(id);
            if (doctor == null || doctor.Role == "Admin")
            {
                return Json(new { success = false, message = "User not found or cannot be modified" });
            }

            doctor.IsActive = !doctor.IsActive;
            _context.Entry(doctor).State = EntityState.Modified;
            await _context.SaveChangesAsync();

            return Json(new { success = true, isActive = doctor.IsActive });
        }

        [HttpPost]
        public async Task<IActionResult> ResetDoctorPassword(int id, string newPassword)
        {
            if (!IsLoggedIn() || GetUserRole() != "Admin") return Unauthorized();

            if (string.IsNullOrWhiteSpace(newPassword))
            {
                return Json(new { success = false, message = "Password cannot be empty" });
            }

            var doctor = await _context.Doctors.FindAsync(id);
            if (doctor == null || doctor.Role == "Admin")
            {
                return Json(new { success = false, message = "User not found or cannot be modified" });
            }

            doctor.Password = newPassword;
            _context.Entry(doctor).State = EntityState.Modified;
            await _context.SaveChangesAsync();

            return Json(new { success = true });
        }

        public IActionResult Privacy()
        {
            return View();
        }

        [ResponseCache(Duration = 0, Location = ResponseCacheLocation.None, NoStore = true)]
        public IActionResult Error()
        {
            return View(new ErrorViewModel { RequestId = Activity.Current?.Id ?? HttpContext.TraceIdentifier });
        }
    }
}


