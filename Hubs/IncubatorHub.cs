using Microsoft.AspNetCore.SignalR;
using System.Threading.Tasks;

namespace SmartBabyIncubator.Hubs
{
    public class IncubatorHub : Hub
    {
        public async Task SendMessage(string user, string message)
        {
            await Clients.All.SendAsync("ReceiveMessage", user, message);
        }
    }
}
