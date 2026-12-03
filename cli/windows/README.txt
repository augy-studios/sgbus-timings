sgbus: SG Bus Timings in the terminal, for Windows
==================================================

Singapore's live bus timings, stop search, bus routes, the route planner, Navigate, favourites,
places, routines, service alerts and the weather, typed in Command Prompt, PowerShell or Windows
Terminal. The same commands as the web app's terminal and the Linux command line.

This zip is for computers that already have Node.js 18 or newer (https://nodejs.org).
Without Node, use sgbus.exe instead, from winget:

    winget install UwuApps.SGBus

or from the release page:
https://github.com/augy-studios/sgbus-timings/releases/latest


Set it up
---------

1. Unzip this folder somewhere to keep it, such as %LOCALAPPDATA%\Programs\sgbus.
2. Add that folder to your PATH: Start, "Edit environment variables for your account", Path,
   Edit, New, then the folder. Open a new terminal afterwards.
3. Type:  sgbus 84009

sgbus on its own opens its own prompt, sgbus>, where each command goes without "sgbus" in
front. sgbus help lists every command.


Updating
--------

sgbus update replaces sgbus.js with the newest version. With winget's sgbus.exe, it's
winget upgrade UwuApps.SGBus instead.


Where things are kept
---------------------

What you save:     %APPDATA%\sgbus\config.json
The stop list:     %LOCALAPPDATA%\sgbus\Cache\

The guide: https://guide.sgbus.uwuapps.org
