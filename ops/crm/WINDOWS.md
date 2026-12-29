# NeuroNest on the Windows PC running Hermes

## First run

1. Install Node.js 24 LTS from https://nodejs.org/. Extract the whole package to a permanent local folder such as %LOCALAPPDATA%\NeuroNest\App outside OneDrive and the Hermes directory. Use a private Windows account and encrypted drive. No npm install is needed.
2. Double-click **Start NeuroNest.cmd**. Save the one-time password privately. Open http://127.0.0.1:4191 only after the launcher prints this address. If it reports a busy port, leave the existing program alone. Keep the terminal open during manual use.
3. Sign in, try a fictional lead and sign out. Press Ctrl+C to stop. Restarting reuses the same database at %LOCALAPPDATA%\NeuroNest\CRM. The launcher does not configure Hermes, Cloudflare or firewall rules. If Hermes uses this same Windows account, it may have file access. Use separate accounts for isolation.

## Optional automation

From PowerShell in the extracted folder, with the manual server stopped, run:

    .\ops\crm\windows-tasks.ps1

The two limited-user tasks start the CRM at sign-in and take snapshots at 03:00 local time. Keep the PC awake, powered and signed in. Locking the screen is fine. Test both tasks in Task Scheduler. To undo, stop and remove only **NeuroNest Owner CRM** and **NeuroNest CRM Backup**. The database stays in place. Do this before switching modes or moving the app. Respect local script execution policies.

To create a snapshot immediately, run:

    node ops/crm/windows.mjs backup

Keep each snapshot and its .json manifest together. Schedule encrypted off-device copies and monitor disk usage before adding real clients. Local snapshots are not automatically deleted. For an aggregate report, run:

    node ops/crm/windows.mjs report

This prints totals locally. No scheduled delivery to Hermes is enabled.

## Optional remote mode

Use the Cloudflare Access instructions in ops/crm/README.md. Substitute the Windows credential path in the tunnel template using forward slashes, for example C:/Users/OWNER/.cloudflared/UUID.json. Use a separate dedicated tunnel with Access verification and an owner-only policy. Preserve existing Hermes tunnels and keep port 4191 private. Validate with cloudflared before routing DNS. Run the following instead of scheduling local mode only after configuring Access:

    .\ops\crm\windows-tasks.ps1 -Mode Hosted

Sign in through https://crm.neuronest.co.ke only in this mode. Confirm that unauthenticated visitors are blocked, backups restore correctly and the PC resumes service after login. See docs/crm/INTEGRATIONS.md for optional connections.
