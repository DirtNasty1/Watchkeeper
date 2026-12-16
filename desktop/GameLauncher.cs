// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.Diagnostics;

// Called on the WebView dispatcher. Steam can take time to open or ask for
// sign-in. Only seeing a game process counts as a successful start.
internal sealed class GameLauncher {
    const string SteamGame = "steam://rungameid/1783560";
    const int WaitMs = 45000;
    readonly Func<bool> running;
    readonly Action<ProcessStartInfo> open;
    readonly Func<int> clock;
    int? requested;

    internal GameLauncher() : this(UpdateSwap.GameRunning,
        info => { using (Process.Start(info)) {} }, () => Environment.TickCount) {}

    internal GameLauncher(Func<bool> running, Action<ProcessStartInfo> open, Func<int> clock) {
        this.running = running;
        this.open = open;
        this.clock = clock;
    }

    internal bool Starting {
        get { return requested.HasValue && unchecked((uint)(clock() - requested.Value)) < WaitMs; }
    }

    internal string Status() {
        try {
            if (running()) {
                requested = null;
                return "running";
            }
        } catch (Exception) {
            // A failed process query must not interrupt the save or live feed.
            return "unavailable";
        }
        if (Starting) return "starting";
        requested = null;
        return "closed";
    }

    internal string Launch() {
        var status = Status(); // The player could have started it independently.
        if (status != "closed") return status;
        requested = clock();
        try {
            // Use the game's Steam shortcut. No URI, arguments or paths from the page.
            open(new ProcessStartInfo(SteamGame) { UseShellExecute = true });
            return "starting";
        } catch (Exception) {
            requested = null;
            return "failed";
        }
    }
}
