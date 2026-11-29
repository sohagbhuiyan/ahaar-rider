# Regenerates every app icon / splash / favicon PNG from the 2048x2048 rider artwork,
# and the Android notification icon from assets/images/logo.png.
# Usage (Windows PowerShell): powershell -ExecutionPolicy Bypass -File scripts/brand-icons/gen.ps1 <source.jfif|png> <project>/assets/images
Add-Type -AssemblyName System.Drawing
Add-Type -Path "$PSScriptRoot\Brand.cs","$PSScriptRoot\Gen.cs" -ReferencedAssemblies System.Drawing
[Gen]::Run($args[0],$args[1])
[Notif]::Run("$($args[1])/logo.png","$($args[1])/notification-icon.png")
