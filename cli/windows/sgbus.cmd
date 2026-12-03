@echo off
rem sgbus for Windows with Node.js 18 or newer: runs sgbus.js, beside this file, with what was typed.
rem sgbus.exe needs no Node, and is what winget installs (UwuApps.SGBus).
node "%~dp0sgbus.js" %*
