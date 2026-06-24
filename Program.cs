using Microsoft.EntityFrameworkCore;
using SmartBabyIncubator.Models;
using SmartBabyIncubator.Hubs;
using SmartBabyIncubator.Services;

var builder = WebApplication.CreateBuilder(args);

// Add services to the container.
builder.Services.AddControllersWithViews();

// Add Entity Framework Core SQLite DbContext
builder.Services.AddDbContext<IncubatorDbContext>(options =>
    options.UseSqlite(builder.Configuration.GetConnectionString("DefaultConnection") ?? "Data Source=incubator.db"));

// Add SignalR
builder.Services.AddSignalR();

// Add Session for simple authentication
builder.Services.AddSession(options =>
{
    options.IdleTimeout = TimeSpan.FromMinutes(30);
    options.Cookie.HttpOnly = true;
    options.Cookie.IsEssential = true;
});

// Add Background Gesture Logging Service
builder.Services.AddHostedService<GestureLoggingService>();


var app = builder.Build();

// Verify the SQLite database schema on startup without auto-deleting data
using (var scope = app.Services.CreateScope())
{
    var db = scope.ServiceProvider.GetRequiredService<IncubatorDbContext>();
    try
    {
        bool dbExists = db.Database.CanConnect();
        if (!dbExists)
        {
            // First launch: create DB safely
            db.Database.EnsureCreated();
        }
        else
        {
            // Verify schema is queryable and columns exist
            _ = db.Babies.FirstOrDefault();
            _ = db.GestureLogs.FirstOrDefault();
            _ = db.Alerts.FirstOrDefault();
            _ = db.Doctors.FirstOrDefault();
        }
    }
    catch (Exception ex)
    {
        var logger = scope.ServiceProvider.GetRequiredService<ILogger<Program>>();
        logger.LogCritical(ex, "FATAL: Database schema mismatch or corruption detected. SQLite database auto-delete is disabled to protect production data. Please resolve manually.");
        throw new InvalidOperationException("Database schema verification failed. Application startup aborted to prevent data loss.", ex);
    }
}

// Configure the HTTP request pipeline.
if (!app.Environment.IsDevelopment())
{
    app.UseExceptionHandler("/Home/Error");
    app.UseHsts();
}

app.UseHttpsRedirection();
app.UseRouting();

// Use Session middleware before Authorization
app.UseSession();

app.UseAuthorization();

app.MapStaticAssets();

app.MapControllerRoute(
    name: "default",
    pattern: "{controller=Home}/{action=Index}/{id?}")
    .WithStaticAssets();

// Map SignalR Hub
app.MapHub<IncubatorHub>("/incubatorHub");

app.Run();

