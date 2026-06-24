using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using SmartBabyIncubator.Hubs;
using SmartBabyIncubator.Models;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Net.Http;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;

namespace SmartBabyIncubator.Services
{
    public static class ActiveMonitoringState
    {
        public static int ActiveBabyId { get; set; } = 1; // Default to first baby
    }

    public class GestureLoggingService : BackgroundService
    {
        private readonly IServiceScopeFactory _scopeFactory;
        private readonly IHubContext<IncubatorHub> _hubContext;
        private readonly ILogger<GestureLoggingService> _logger;
        private readonly HttpClient _httpClient;
        private static readonly SemaphoreSlim _dbSemaphore = new SemaphoreSlim(1, 1);

        public static bool IsSidecarOnline { get; private set; } = false;

        private class BabyStateCache
        {
            public string Gesture { get; set; } = "no_hand";
            public string Status { get; set; } = "Stable";
            public string CameraState { get; set; } = "OFFLINE";
            
            // In-Memory state for alerts & cooldown
            public DateTime LastAlertTime { get; set; } = DateTime.MinValue;
            public DateTime? NervousStateStartTime { get; set; } = null;
            
            // Database sync buffering flags
            public bool NeedDbStatusUpdate { get; set; } = false;
            public bool NeedDbCameraStateUpdate { get; set; } = false;
            public string? PendingGestureToLog { get; set; } = null;
            
            // Pending alerts to add to the database
            public List<Alert> PendingAlertsToCreate { get; } = new List<Alert>();
            public bool NeedTransitionNewToActiveAlert { get; set; } = false;
        }

        private static readonly Dictionary<int, BabyStateCache> _stateCache = new Dictionary<int, BabyStateCache>();

        public GestureLoggingService(
            IServiceScopeFactory scopeFactory,
            IHubContext<IncubatorHub> hubContext,
            ILogger<GestureLoggingService> logger)
        {
            _scopeFactory = scopeFactory;
            _hubContext = hubContext;
            _logger = logger;
            _httpClient = new HttpClient { Timeout = TimeSpan.FromSeconds(1.5) };
        }

        protected override async Task ExecuteAsync(CancellationToken stoppingToken)
        {
            _logger.LogInformation("Gesture Logging Service is starting.");

            // Wait on startup for database context setup
            await Task.Delay(5000, stoppingToken);

            int tickCount = 0;

            while (!stoppingToken.IsCancellationRequested)
            {
                tickCount++;
                try
                {
                    // 1. Check AI sidecar server health status
                    bool sidecarHealthy = false;
                    try
                    {
                        var healthResp = await _httpClient.GetAsync("http://localhost:5000/health", stoppingToken);
                        if (healthResp.IsSuccessStatusCode)
                        {
                            sidecarHealthy = true;
                        }
                    }
                    catch
                    {
                        // Sidecar offline
                    }

                    if (IsSidecarOnline != sidecarHealthy)
                    {
                        IsSidecarOnline = sidecarHealthy;
                        await _hubContext.Clients.All.SendAsync("ReceiveSystemStatus", new { sidecarOnline = IsSidecarOnline }, stoppingToken);
                    }

                    // 2. Fetch babies list
                    List<Baby> babies = new List<Baby>();
                    using (var scope = _scopeFactory.CreateScope())
                    {
                        var dbContext = scope.ServiceProvider.GetRequiredService<IncubatorDbContext>();
                        babies = await dbContext.Babies.ToListAsync(stoppingToken);
                    }

                    if (babies.Any())
                    {
                        var tasks = babies.Select(async babyInfo =>
                        {
                            string gesture = "no_hand";
                            string cameraState = "OFFLINE";
                            double confidence = 0.0;
                            bool connected = false;

                            try
                            {
                                string url = $"http://localhost:5000/gesture?ip_cam={System.Net.WebUtility.UrlEncode(babyInfo.IncubatorIp.Trim())}";
                                var response = await _httpClient.GetAsync(url, stoppingToken);
                                if (response.IsSuccessStatusCode)
                                {
                                    var content = await response.Content.ReadAsStringAsync(stoppingToken);
                                    var doc = JsonDocument.Parse(content);
                                    if (doc.RootElement.TryGetProperty("gesture", out var gestureProp))
                                    {
                                        gesture = gestureProp.GetString() ?? "no_hand";
                                        connected = true;
                                    }
                                    if (doc.RootElement.TryGetProperty("camera_state", out var stateProp))
                                    {
                                        cameraState = stateProp.GetString() ?? "OFFLINE";
                                    }
                                    if (doc.RootElement.TryGetProperty("confidence", out var confProp))
                                    {
                                        confidence = confProp.GetDouble();
                                    }
                                }
                            }
                            catch
                            {
                                // Sidecar unreachable
                            }

                            if (!connected)
                            {
                                cameraState = "OFFLINE";
                            }

                            if (cameraState == "OFFLINE")
                            {
                                gesture = "camera_offline";
                                confidence = 0.0;
                            }

                            // A. Determine baby health status (Only when camera online)
                            string newStatus = babyInfo.Status;
                            if (cameraState != "OFFLINE")
                            {
                                if (gesture == "nervous")
                                {
                                    newStatus = "Critical";
                                }
                                else if (gesture == "sleepy")
                                {
                                    newStatus = "Observation";
                                }
                                else
                                {
                                    newStatus = "Stable";
                                }
                            }

                            // B. Check in-memory cache transitions and determine if updates are required
                            bool stateChanged = false;
                            bool gestureChanged = false;
                            
                            BabyStateCache cache;
                            lock (_stateCache)
                            {
                                if (!_stateCache.TryGetValue(babyInfo.Id, out cache!))
                                {
                                    cache = new BabyStateCache
                                    {
                                        Gesture = gesture,
                                        Status = newStatus,
                                        CameraState = cameraState
                                    };
                                    _stateCache[babyInfo.Id] = cache;
                                    stateChanged = true;
                                    gestureChanged = true;
                                }
                                else
                                {
                                    if (cache.Gesture != gesture || cache.Status != newStatus || cache.CameraState != cameraState)
                                    {
                                        stateChanged = true;
                                    }
                                    if (cache.Gesture != gesture)
                                    {
                                        gestureChanged = true;
                                    }
                                }

                                if (stateChanged)
                                {
                                    // Queue database writes
                                    if (cache.Status != newStatus)
                                    {
                                        cache.Status = newStatus;
                                        cache.NeedDbStatusUpdate = true;
                                    }
                                    if (cache.CameraState != cameraState)
                                    {
                                        cache.CameraState = cameraState;
                                        cache.NeedDbCameraStateUpdate = true;
                                    }
                                    if (gestureChanged && cameraState != "OFFLINE")
                                    {
                                        cache.Gesture = gesture;
                                        cache.PendingGestureToLog = gesture;
                                    }
                                    else
                                    {
                                        cache.Gesture = gesture;
                                    }
                                }
                            }

                            // C. Enforce in-memory Alert Hardening & State Machine transitions
                            if (cameraState != "OFFLINE" && gesture == "nervous")
                            {
                                if (cache.NervousStateStartTime == null)
                                {
                                    cache.NervousStateStartTime = DateTime.Now;

                                    // Check cooldown limit
                                    if (DateTime.Now - cache.LastAlertTime >= TimeSpan.FromMinutes(5))
                                    {
                                        // 1. Create a NEW Alert
                                        var alert = new Alert
                                        {
                                            BabyId = babyInfo.Id,
                                            BabyName = babyInfo.Name,
                                            Message = $"Critical: Baby {babyInfo.Name} is showing NERVOUS gestures!",
                                            Timestamp = DateTime.Now,
                                            IsResolved = false,
                                            Severity = "Critical",
                                            State = "NEW"
                                        };
                                        
                                        lock (_stateCache)
                                        {
                                            cache.PendingAlertsToCreate.Add(alert);
                                            cache.LastAlertTime = DateTime.Now;
                                        }

                                        // Broadcast NEW alert immediately over SignalR
                                        await _hubContext.Clients.All.SendAsync("ReceiveAlert", alert, stoppingToken);
                                    }
                                }
                                else if (DateTime.Now - cache.NervousStateStartTime >= TimeSpan.FromSeconds(10))
                                {
                                    // 2. Nervous state sustained >= 10s: Trigger transition of NEW alert to ACTIVE
                                    lock (_stateCache)
                                    {
                                        if (!cache.NeedTransitionNewToActiveAlert)
                                        {
                                            cache.NeedTransitionNewToActiveAlert = true;
                                        }
                                    }
                                }
                            }
                            else
                            {
                                cache.NervousStateStartTime = null;
                            }

                            // D. Broadcast dynamic telemetry changes immediately (for low latency)
                            if (stateChanged)
                            {
                                await _hubContext.Clients.All.SendAsync("ReceiveSensorData", new
                                {
                                    babyId = babyInfo.Id,
                                    babyName = babyInfo.Name,
                                    gesture = gesture,
                                    status = newStatus,
                                    cameraState = cameraState,
                                    confidence = cameraState != "OFFLINE" ? Math.Round(confidence * 100, 1) : 0.0,
                                    timestamp = DateTime.Now.ToString("HH:mm:ss")
                                }, stoppingToken);
                            }
                        });

                        await Task.WhenAll(tasks);
                    }

                    // 3. Batch database writes every 15 ticks (~3 seconds)
                    if (tickCount >= 15)
                    {
                        tickCount = 0;
                        await SyncPendingDbState(stoppingToken);
                    }
                }
                catch (Exception ex)
                {
                    _logger.LogError(ex, "Error in Gesture Logging Service execution loop.");
                }

                await Task.Delay(200, stoppingToken);
            }
        }

        private async Task SyncPendingDbState(CancellationToken stoppingToken)
        {
            List<int> babyIds;
            lock (_stateCache)
            {
                babyIds = _stateCache.Keys.ToList();
            }

            if (!babyIds.Any()) return;

            await _dbSemaphore.WaitAsync(stoppingToken);
            try
            {
                using (var scope = _scopeFactory.CreateScope())
                {
                    var dbContext = scope.ServiceProvider.GetRequiredService<IncubatorDbContext>();
                    bool dbModified = false;

                    foreach (var id in babyIds)
                    {
                        BabyStateCache cache;
                        lock (_stateCache)
                        {
                            cache = _stateCache[id];
                        }

                        var baby = await dbContext.Babies.FindAsync(new object[] { id }, stoppingToken);
                        if (baby != null)
                        {
                            if (cache.NeedDbStatusUpdate)
                            {
                                baby.Status = cache.Status;
                                dbContext.Entry(baby).State = EntityState.Modified;
                                cache.NeedDbStatusUpdate = false;
                                dbModified = true;
                            }

                            if (cache.NeedDbCameraStateUpdate)
                            {
                                baby.CameraState = cache.CameraState;
                                dbContext.Entry(baby).State = EntityState.Modified;
                                cache.NeedDbCameraStateUpdate = false;
                                dbModified = true;
                            }
                        }

                        // Add pending gesture log
                        string? pendingGesture;
                        lock (_stateCache)
                        {
                            pendingGesture = cache.PendingGestureToLog;
                            cache.PendingGestureToLog = null;
                        }

                        if (pendingGesture != null)
                        {
                            var logEntry = new GestureLog
                            {
                                BabyId = id,
                                Gesture = pendingGesture,
                                Timestamp = DateTime.Now
                            };
                            dbContext.GestureLogs.Add(logEntry);
                            dbModified = true;
                        }

                        // Add pending alerts to DB
                        List<Alert> pendingAlerts;
                        lock (_stateCache)
                        {
                            pendingAlerts = cache.PendingAlertsToCreate.ToList();
                            cache.PendingAlertsToCreate.Clear();
                        }

                        if (pendingAlerts.Any())
                        {
                            foreach (var alert in pendingAlerts)
                            {
                                dbContext.Alerts.Add(alert);
                            }
                            dbModified = true;
                        }

                        // Transition NEW -> ACTIVE in DB if sustained
                        bool transitionAlert = false;
                        lock (_stateCache)
                        {
                            if (cache.NeedTransitionNewToActiveAlert)
                            {
                                transitionAlert = true;
                                cache.NeedTransitionNewToActiveAlert = false;
                            }
                        }

                        if (transitionAlert)
                        {
                            var existingNewAlerts = await dbContext.Alerts
                                .Where(a => a.BabyId == id && !a.IsResolved && a.State == "NEW")
                                .ToListAsync(stoppingToken);

                            foreach (var alert in existingNewAlerts)
                            {
                                alert.State = "ACTIVE";
                                dbContext.Entry(alert).State = EntityState.Modified;
                                dbModified = true;
                                
                                // Send active notification update
                                await _hubContext.Clients.All.SendAsync("ReceiveAlert", alert, stoppingToken);
                            }
                        }
                    }

                    if (dbModified)
                    {
                        await dbContext.SaveChangesAsync(stoppingToken);
                        _logger.LogInformation("Successfully batched and saved database telemetry changes.");
                    }
                }
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Failed to sync pending telemetry state to database.");
            }
            finally
            {
                _dbSemaphore.Release();
            }
        }
    }
}
