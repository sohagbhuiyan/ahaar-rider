# Regenerates every app icon / splash / favicon / notification PNG from the AHAAR-RIDER
# tile artwork (assets/images/brand/AHAAR-RIDER Delivery Scooter Icon.png, 1254x1254).
# Usage (Windows PowerShell):
#   powershell -ExecutionPolicy Bypass -File scripts/brand-icons/gen.ps1 "<source.png>" <project>/assets/images
Add-Type -AssemblyName System.Drawing
Add-Type -Path "$PSScriptRoot\Brand.cs","$PSScriptRoot\Gen.cs" -ReferencedAssemblies System.Drawing
[Gen]::Run($args[0],$args[1])
