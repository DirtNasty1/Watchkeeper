// SPDX-License-Identifier: GPL-3.0-or-later
// Exercise the desktop launch flow without opening Steam or probing real processes.
#if UPDATE_SWAP_TEST
using System;
using System.ComponentModel;
using System.Diagnostics;

internal static class TestLaunch {
    static void Check(bool ok, string label) {
        if (!ok) throw new Exception(label);
    }

    static int Main() {
        bool running = false, probeFails = false, steamFails = false;
        int now = 0, calls = 0;
        ProcessStartInfo target = null;
        var launcher = new GameLauncher(
            () => {
                if (probeFails) throw new Win32Exception(5);
                return running;
            },
            info => {
                calls++;
                target = info;
                if (steamFails) throw new Win32Exception(1155);
            },
            () => now);

        Check(launcher.Status() == "closed" && !launcher.Starting && calls == 0, "Unexpected startup launch.");
        running = true; // The game opened independently after the last status check.
        Check(launcher.Launch() == "running" && calls == 0, "Launched a second copy of the game.");
        running = false;
        probeFails = true;
        Check(launcher.Status() == "unavailable" && launcher.Launch() == "unavailable" && calls == 0,
            "Launched without knowing whether the game was running.");
        probeFails = false;
        steamFails = true;
        Check(launcher.Launch() == "failed" && calls == 1 && !launcher.Starting && launcher.Status() == "closed",
            "Failed Steam request blocked a retry.");
        steamFails = false;
        Check(launcher.Launch() == "starting" && launcher.Starting && calls == 2, "Steam retry failed.");
        Check(target != null && target.UseShellExecute && target.FileName == "steam://rungameid/1783560" &&
            target.Arguments == "" && target.Verb == "", "Unexpected Steam target or launch parameters.");
        Check(launcher.Status() == "starting" && launcher.Launch() == "starting" && calls == 2,
            "Duplicate request while Steam was opening.");
        probeFails = true;
        Check(launcher.Status() == "unavailable" && launcher.Starting, "Lost a pending request on probe failure.");
        probeFails = false;
        running = true;
        Check(launcher.Status() == "running" && !launcher.Starting, "Game start did not clear the pending request.");
        running = false;
        Check(launcher.Status() == "closed" && calls == 2, "Game exit did not restore the launch option.");

        // Cross the signed Environment.TickCount boundary during the wait.
        now = int.MaxValue - 1000;
        Check(launcher.Launch() == "starting" && calls == 3, "Could not relaunch after exit.");
        now = unchecked(now + 44999);
        Check(launcher.Starting && launcher.Launch() == "starting" && calls == 3, "Retry allowed too early.");
        now++;
        Check(!launcher.Starting && launcher.Status() == "closed" && calls == 3, "Steam wait did not expire.");
        Check(launcher.Launch() == "starting" && calls == 4, "Could not retry after timeout.");
        Console.WriteLine("Steam launch target, detection, failures, duplicate prevention and timeout passed.");
        return 0;
    }
}
#endif
