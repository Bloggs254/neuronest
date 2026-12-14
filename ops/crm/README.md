# Owner CRM behind Cloudflare Access

This is a deployment template for one private Linux host. It keeps the public Worker and its dist release unchanged. The host runs Node 24 and cloudflared on the same machine and keeps SQLite on encrypted persistent local storage. The public Worker token cannot configure Access or Tunnel.

## Prepare the host

1. Install the reviewed checkout at /opt/neuronest, owned by root and readable by the dedicated non-login neuronest user. Make Node 24 available on the system PATH. Create /var/lib/neuronest owned by neuronest with mode 0700. Allow outbound tunnel connections and keep port 4191 closed externally.
2. From the checkout on an empty host, run `sudo -u neuronest env NN_CRM_HOME=/var/lib/neuronest node server/crm/main.mjs setup` once in a private terminal. Save the generated password securely. Never run seed in production.
3. Install the supplied units in /etc/systemd/system. Run `systemctl daemon-reload`, then `systemctl enable --now neuronest-crm.service neuronest-backup.timer`. Confirm the listener is bound only to 127.0.0.1. Keep optional provider settings in a root-only /etc/neuronest/providers.env. Leave this file absent initially.
4. Run `systemctl start neuronest-backup.service`. The timer takes daily local snapshots at 03:00 Nairobi. Copy each SQLite and manifest pair to encrypted off-host storage, monitor job failures and disk space, and define retention. Test a scratch restore per [CRM recovery](../../docs/crm/README.md) with the same NN_CRM_HOME before accepting client records. The timer does not prune or upload files.

## Configure Cloudflare

1. In Zero Trust create a self-hosted Access application for the entire crm.neuronest.co.ke hostname. Allow only the verified owner identity with MFA. Require HTTPS and bypass caching for this hostname. Record the application AUD and team name.
2. Create a dedicated locally managed tunnel. Place its credential JSON on the host outside the checkout, readable only by the tunnel service. Copy cloudflared.example.yml to /etc/cloudflared/config.yml on a new connector, substituting the UUID, team name and AUD. Preserve any existing connector configuration by using a separate service.
3. Run `cloudflared tunnel --config /etc/cloudflared/config.yml ingress validate`. Start the connector as a managed service. After confirming the hostname is unused and the Access policy is active, route only crm.neuronest.co.ke to the tunnel. Leave apex and www records untouched.
4. Check that an anonymous browser reaches Access before CRM login, a different identity is denied, and the owner can sign in, sign out and restore a fictional record from backup in scratch. Confirm the public homepage still works. The owner route excludes provider webhooks and Orion API access. Follow [connection setup](../../docs/crm/INTEGRATIONS.md) for those separate channels.

For rollback disable only the dedicated CRM route and connector before stopping the CRM. Retain Access protections and preserve the data directory and backups.
