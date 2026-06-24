using Microsoft.EntityFrameworkCore;
using System;

namespace SmartBabyIncubator.Models
{
    public class IncubatorDbContext : DbContext
    {
        public IncubatorDbContext(DbContextOptions<IncubatorDbContext> options)
            : base(options)
        {
        }

        public DbSet<Baby> Babies { get; set; } = null!;
        public DbSet<GestureLog> GestureLogs { get; set; } = null!;
        public DbSet<Alert> Alerts { get; set; } = null!;
        public DbSet<Doctor> Doctors { get; set; } = null!;

        protected override void OnModelCreating(ModelBuilder modelBuilder)
        {
            base.OnModelCreating(modelBuilder);

            // Configure relationships and cascading deletes
            modelBuilder.Entity<GestureLog>()
                .HasOne<Baby>()
                .WithMany()
                .HasForeignKey(g => g.BabyId)
                .OnDelete(DeleteBehavior.Cascade);

            modelBuilder.Entity<Alert>()
                .HasOne<Baby>()
                .WithMany()
                .HasForeignKey(a => a.BabyId)
                .OnDelete(DeleteBehavior.Cascade);

            // Configure performance indexes
            modelBuilder.Entity<GestureLog>()
                .HasIndex(g => g.BabyId);

            modelBuilder.Entity<Alert>()
                .HasIndex(a => a.BabyId);

            // Seed initial data
            modelBuilder.Entity<Doctor>().HasData(
                new Doctor { Id = 1, Email = "admin", Password = "admin123", Name = "System Administrator", Role = "Admin", IsActive = true }
            );
        }
    }
}

