[CmdletBinding()]
param([ValidateSet('Local','Hosted')][string]$Mode = 'Local')
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
$node = (Get-Command node.exe -CommandType Application).Source
$database = Join-Path $env:LOCALAPPDATA 'NeuroNest\CRM\crm.sqlite'
if (!(Test-Path -LiteralPath $database)) { throw 'Run Start NeuroNest.cmd first.' }
if ((& $node -p 'process.versions.node.slice(0,2)') -ne '24') { throw 'Install Node.js 24 LTS.' }
if (Get-NetTCPConnection -LocalPort 4191 -State Listen -ErrorAction SilentlyContinue) {
    throw 'Port 4191 is busy. Close the manual CRM before scheduling. Leave unrelated processes running.'
}
$owner = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
$principal = New-ScheduledTaskPrincipal -UserId $owner -LogonType Interactive -RunLevel Limited
$names = @('NeuroNest Owner CRM', 'NeuroNest CRM Backup')
$existing = Get-ScheduledTask -TaskPath '\' | Where-Object { $_.TaskName -in $names }
if ($existing) { throw 'Existing NeuroNest tasks detected. No changes made.' }
$serve = if ($Mode -eq 'Hosted') { 'hosted' } else { 'serve' }
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 2)
$actions = @($serve, 'backup')
$triggers = @(
    (New-ScheduledTaskTrigger -AtLogOn -User $owner)
    (New-ScheduledTaskTrigger -Daily -At '03:00')
)
for ($i = 0; $i -lt 2; $i++) {
    $action = New-ScheduledTaskAction -Execute $node -WorkingDirectory $root -Argument ('ops\crm\windows.mjs ' + $actions[$i])
    Register-ScheduledTask -TaskPath '\' -TaskName $names[$i] -Action $action -Trigger $triggers[$i] -Principal $principal -Settings $settings | Out-Null
}
Start-ScheduledTask -TaskPath '\' -TaskName $names[0]
Write-Output "Registered both NeuroNest tasks for $owner. Check Task Scheduler for run results."
