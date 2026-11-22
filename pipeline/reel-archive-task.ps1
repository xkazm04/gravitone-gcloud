# THE REEL RETENTION SWEEP, WEEKLY - registers (or removes, or reports, or runs) the Windows Task Scheduler entry
# that runs `pipeline/reel-archive.mts` every Sunday at 04:00 local time (the owner's ruling of 2026-11-22: "we won't
# produce large mass, ideally 1-5 reels daily", so once a week is enough, and it must not wait for a worker - none is
# installed). Modelled on pipeline/worker-service.ps1.
#
#   powershell -NoProfile -ExecutionPolicy Bypass -File pipeline/reel-archive-task.ps1            # show what would be registered; changes nothing
#   powershell -NoProfile -ExecutionPolicy Bypass -File pipeline/reel-archive-task.ps1 -Install
#   powershell -NoProfile -ExecutionPolicy Bypass -File pipeline/reel-archive-task.ps1 -Uninstall
#   powershell -NoProfile -ExecutionPolicy Bypass -File pipeline/reel-archive-task.ps1 -Status    # the task's state, last and next run, the last log's tail
#   powershell -NoProfile -ExecutionPolicy Bypass -File pipeline/reel-archive-task.ps1 -Run       # what the task itself invokes; also by hand
#   ... -Run -Dry                                                                                 # the same, counting only
#
# The task runs as the logged-on user, only while that user is logged on (the reels, the exports and the store are
# that user's files), and starts late when the box was off or asleep at 04:00 (StartWhenAvailable). One run at a time
# (IgnoreNew); the sweep itself also holds <reels>/.archive.lock, so a worker's hourly timer firing at the same
# moment finds it held and leaves. The sweep opens the store the worker would: GRAVITONE_STORE_PATH when set, else
# foundry-out/gravitone.sqlite - its slots and publications are what start the copies' clocks.
#
# Logs: foundry-out/reels/_archive-logs/<date>.log (REELS_STORE_DIR/_archive-logs when that is set), beside the reels
# the sweep deletes from: one file a run, the sweep's own lines plus the start and the exit code.
#
# The operator installs this, never an agent: registering a scheduled task is a change to the machine, not to the repo.

param(
  [switch]$Install,
  [switch]$Uninstall,
  [switch]$Status,
  [switch]$Run,
  [switch]$Dry,
  [string]$TaskName = "Gravitone reel archive",
  [string]$At = "04:00"
)

$ErrorActionPreference = "Stop"
$repo = Split-Path -Parent $PSScriptRoot

function Get-LogDir {
  if ($env:REELS_STORE_DIR) { return Join-Path $env:REELS_STORE_DIR "_archive-logs" }
  return Join-Path $repo "foundry-out/reels/_archive-logs"
}

function Invoke-Sweep {
  $node = (Get-Command node -ErrorAction SilentlyContinue).Source
  if (-not $node) { throw "node is not on PATH for this user - install Node.js or add it to PATH." }
  # tsx from the checkout, not npx: under Task Scheduler npx may be absent from PATH, and the sweep's imports need
  # tsx's tsconfig paths (`@/lib/...`) that plain node does not resolve.
  $tsx = Join-Path $repo "node_modules\tsx\dist\cli.mjs"
  if (-not (Test-Path $tsx)) { throw "tsx is not installed in $repo (node_modules\tsx) - run npm install there." }
  $logs = Get-LogDir
  New-Item -ItemType Directory -Force -Path $logs | Out-Null
  $stamp = Get-Date -Format "yyyy-MM-dd-HHmmss"
  $log = Join-Path $logs ("{0}.log" -f $stamp)
  $out = Join-Path $logs ("{0}.out.tmp" -f $stamp)
  $err = Join-Path $logs ("{0}.err.tmp" -f $stamp)
  Set-Location $repo
  $argv = @("`"$tsx`"", "pipeline\reel-archive.mts")
  if ($Dry) { $argv += "--dry" }
  Add-Content -Path $log -Encoding utf8 -Value ("[reel-archive-task] {0} starting {1} in {2}" -f (Get-Date -Format "s"), ($argv -join " "), $repo)
  # Start-Process, not a native call: see pipeline/worker-service.ps1 (stderr under 5.1, and cmd's re-quoting).
  $p = Start-Process -FilePath $node -ArgumentList $argv -WorkingDirectory $repo -NoNewWindow -Wait -PassThru -RedirectStandardOutput $out -RedirectStandardError $err
  foreach ($f in @($out, $err)) {
    if (Test-Path $f) { Get-Content -Path $f -Encoding utf8 | Add-Content -Path $log -Encoding utf8; Remove-Item -Force $f }
  }
  $code = $p.ExitCode
  Add-Content -Path $log -Encoding utf8 -Value ("[reel-archive-task] {0} the sweep exited with {1}" -f (Get-Date -Format "s"), $code)
  exit $code
}

$self = Join-Path $PSScriptRoot "reel-archive-task.ps1"
$action = New-ScheduledTaskAction -Execute "powershell.exe" -Argument "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$self`" -Run" -WorkingDirectory $repo
$trigger = New-ScheduledTaskTrigger -Weekly -DaysOfWeek Sunday -At $At
# A sweep stats files and deletes a few; two hours is a hung one, never a slow one.
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Hours 2) -MultipleInstances IgnoreNew
$principal = New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" -LogonType Interactive

if ($Run) { Invoke-Sweep }
elseif ($Uninstall) {
  Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false
  Write-Output "removed: $TaskName"
}
elseif ($Install) {
  Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Settings $settings -Principal $principal -Force | Out-Null
  Write-Output "registered: $TaskName, Sundays at $At local as $env:USERDOMAIN\$env:USERNAME; logs in $(Get-LogDir)"
  Write-Output "run it now: Start-ScheduledTask -TaskName `"$TaskName`""
}
elseif ($Status) {
  $task = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
  if (-not $task) { Write-Output "not registered: $TaskName"; exit 1 }
  $info = Get-ScheduledTaskInfo -TaskName $TaskName
  Write-Output "task:      $TaskName ($($task.State))"
  Write-Output "last run:  $($info.LastRunTime) -> result $($info.LastTaskResult)"
  Write-Output "next run:  $($info.NextRunTime)"
  $last = Get-ChildItem -Path (Get-LogDir) -Filter "*.log" -ErrorAction SilentlyContinue | Sort-Object Name | Select-Object -Last 1
  if ($last) { Write-Output "log:       $($last.FullName)"; Get-Content -Path $last.FullName -Tail 12 }
  else { Write-Output "log:       none yet in $(Get-LogDir)" }
}
else {
  Write-Output "task:      $TaskName"
  Write-Output "when:      Sundays at $At local, as $env:USERDOMAIN\$env:USERNAME while logged on; late if the box was off; at most 2 h"
  Write-Output "runs:      powershell -NoProfile -ExecutionPolicy Bypass -File $self -Run   (in $repo)"
  Write-Output "sweep:     node node_modules\tsx\dist\cli.mjs pipeline\reel-archive.mts (reads .env and .env.local itself)"
  Write-Output "logs:      $(Get-LogDir)\<date-time>.log"
  Write-Output "install:   powershell -NoProfile -ExecutionPolicy Bypass -File pipeline/reel-archive-task.ps1 -Install"
}
