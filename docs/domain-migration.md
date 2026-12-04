# NeuroNest domain migration

Target: https://neuronest.co.ke/. The current project URL is https://bloggs254.github.io/neuronest/. GitHub Actions deploys the checked-in `dist` folder. Set the custom domain in GitHub Pages settings. The Actions workflow does not use a repository CNAME file.

## Cutover

1. Record the current GitHub Pages settings and Cloudflare web and mail DNS records. Verify the domain in the GitHub owner account using the separate TXT challenge GitHub supplies.
2. Set `neuronest.co.ke` as the repository's Pages custom domain. Add the following Cloudflare records, DNS only, with Auto TTL.

| Type | Name | Values |
| --- | --- | --- |
| A | @ | 185.199.108.153, 185.199.109.153, 185.199.110.153, 185.199.111.153 |
| AAAA | @ | 2606:50c0:8000::153, 2606:50c0:8001::153, 2606:50c0:8002::153, 2606:50c0:8003::153 |
| CNAME | www | bloggs254.github.io |

3. Wait for Pages DNS validation and certificate issuance. Enable Enforce HTTPS. Confirm that HTTPS validates for both hostnames and that www redirects to the apex.
4. Deploy the tested metadata update. Check all 23 published HTML files and their linked resources, desktop and mobile navigation, and the old project URL. Check that protected guide drafts remain outside the sitemap.
5. Compare MX, SPF, DKIM, DMARC and Zoho verification records with the baseline. Have the mailbox owner send a test to an external mailbox, verify SPF, DKIM and DMARC in the received Authentication-Results header, and reply to confirm inbound delivery.

## Rollback

Remove the web DNS records added for this cutover, or restore their recorded prior values if applicable. Keep ownership verification and the Zoho records. After the DNS change has propagated, clear the Pages custom domain, revert the migration commit and let the existing Actions workflow redeploy the GitHub project URL. Verify that URL and compare the mail DNS records with the baseline.
