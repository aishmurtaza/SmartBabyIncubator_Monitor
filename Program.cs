using Microsoft.EntityFrameworkCore;
using SmartBabyIncubator.Models;
using SmartBabyIncubator.Hubs;
using SmartBabyIncubator.Services;

var builder = WebApplication.CreateBuilder(args);

// Add services to the container.
builder.Services.AddControllersWithViews();

// Add Entity Framework Core SQL Server DbContext
builder.Services.AddDbContext<IncubatorDbContext>(options =>
    options.UseSqlServer(builder.Configuration.GetConnectionString("DefaultConnection") ?? "Server=(localdb)\\mssqllocaldb;Database=SmartBabyIncubator;Trusted_Connection=True;MultipleActiveResultSets=true;TrustServerCertificate=True"));

// Add CORS
builder.Services.AddCors(options =>
{
    options.AddPolicy("CorsPolicy", policy =>
    {
        policy.WithOrigins("http://localhost:5173", "http://127.0.0.1:5173")
              .AllowAnyHeader()
              .AllowAnyMethod()
              .AllowCredentials();
    });
});

// Add SignalR
builder.Services.AddSignalR();

// Add Session for simple authentication
builder.Services.AddSession(options =>
{
    options.IdleTimeout = TimeSpan.FromMinutes(30);
    options.Cookie.HttpOnly = true;
    options.Cookie.IsEssential = true;
    options.Cookie.SameSite = SameSiteMode.None; // Required for cross-origin CORS session cookies in dev
    options.Cookie.SecurePolicy = CookieSecurePolicy.Always; // Required when SameSite = None
});

// Add Background Gesture Logging Service
builder.Services.AddHostedService<GestureLoggingService>();


var app = builder.Build();

// Verify the database schema on startup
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
        logger.LogCritical(ex, "FATAL: Database schema mismatch or corruption detected. Database auto-delete is disabled. Please resolve manually.");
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

// Use CORS before session and authorization
app.UseCors("CorsPolicy");

// Use Session middleware before Authorization
app.UseSession();

app.UseAuthorization();

app.MapStaticAssets();

// Map REST API controllers
app.MapControllers();

// Map SignalR Hub
app.MapHub<IncubatorHub>("/incubatorHub");

// Fallback to React index.html for client SPA routing
app.MapFallbackToFile("index.html");

app.Run();

