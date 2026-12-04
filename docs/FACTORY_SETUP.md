# Factory setup runbook (Phase 0)

How to take the micro-SaaS factory live on `nanolinks.app`. Steps marked **You** need your accounts; nothing here is automated by the app.

The factory is **off** until `FACTORY_DOMAIN` is set in `backend/.env` on the VM. Until then, deploys only restart the existing admin app.

## 0. Before you start

- **You:** Check the domain's reputation:
  - Google Safe Browsing: <https://transparencyreport.google.com/safe-browsing/search?url=nanolinks.app>
  - MXToolbox blacklists: <https://mxtoolbox.com/blacklists.aspx>
- Decide the postal address for email footers (required by anti-spam law; a PO box or registered office is fine).

## 1. Cloudflare (free plan)

1. **You:** Add `nanolinks.app` as a site in Cloudflare and switch the domain's nameservers at your registrar (Namecheap) to the two Cloudflare gives you. Wait until Cloudflare shows the site as active. Keep every imported mail record unchanged and **DNS only** (grey cloud): Hostinger `MX` (`mx1`/`mx2.hostinger.com`), the SPF `TXT`, the `google-site-verification` `TXT` and any other `TXT`.
2. **You:** Only after nginx is running on the VM (section 2), replace the old website records with these (all **Proxied**, orange cloud), pointing at the VM's public IP:
   | Type | Name    | Value |
   | ---- | ------- | ----- |
   | A    | `@`     | VM IP |
   | A    | `*`     | VM IP |
   | A    | `admin` | VM IP |
   | A    | `www`   | VM IP |
3. **You:** SSL/TLS → mode **Full (strict)**. Edge Certificates → **Always Use HTTPS** on. (`.app` is HTTPS-only in every browser.)
4. **You:** SSL/TLS → Origin Server → **Create certificate** for `nanolinks.app, *.nanolinks.app` (15 years). Save the certificate and key on the VM as `/etc/ssl/cloudflare/nanolinks.app.pem` and `/etc/ssl/cloudflare/nanolinks.app.key` (`chmod 600` the key).

Cloudflare's free Universal SSL covers the apex and one level of subdomains (`<slug>.nanolinks.app`), which is all the factory uses.

## 2. nginx on the VM

```bash
sudo apt-get update && sudo apt-get install -y nginx
sudo cp /home/kvm/ideagen/ideagen/deploy/nginx/nanolinks.app.conf /etc/nginx/sites-available/
sudo ln -s /etc/nginx/sites-available/nanolinks.app.conf /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
```

The config restores real visitor IPs from Cloudflare, sends `admin.nanolinks.app` to the admin app (port 5000) and everything else to `factory-public` (port 5100, bound to 127.0.0.1). Optionally firewall ports 80/443 to Cloudflare's IP ranges only.

After this, set `CORS_ORIGIN=https://admin.nanolinks.app` in `backend/.env` if the admin app should only accept that origin.

## 3. Cloudflare Turnstile (spam check)

**You:** Cloudflare dashboard → Turnstile → Add widget → hostname `nanolinks.app` (covers subdomains), mode **Managed**. Put the keys in `backend/.env`:

```
TURNSTILE_SITE_KEY=…
TURNSTILE_SECRET_KEY=…
```

In production, signups are rejected if the secret is missing.

## 4. Resend (email)

1. **You:** Create a Resend account → Domains → add **`mail.nanolinks.app`** (a subdomain keeps the apex's reputation separate).
2. **You:** Add the DNS records Resend shows (MX, SPF TXT, DKIM TXT) in Cloudflare as **DNS only** (grey cloud).
3. **You:** Add DMARC in Cloudflare: TXT `_dmarc.nanolinks.app` → `v=DMARC1; p=none; rua=mailto:<your address>` (start at `p=none`; tighten to `quarantine` after a few weeks of clean reports).
4. **You:** Resend → API keys → create a **sending-only** key for `mail.nanolinks.app` → `RESEND_API_KEY`.
5. **You:** Resend → Webhooks → endpoint `https://nanolinks.app/webhooks/resend`, events `email.bounced`, `email.complained`, `email.delivered` → copy the signing secret → `RESEND_WEBHOOK_SECRET`.

Bounces and complaints are suppressed automatically. Sending warms up from 150/day to 2,000/day over the first week, raises an alarm at a 0.1% complaint rate and stops all sending at 0.3% (Email health page in the admin app).

## 5. Environment on the VM

Add to `/home/kvm/ideagen/ideagen/backend/.env` (names documented in `backend/.env.example`):

```
FACTORY_DOMAIN=nanolinks.app
FACTORY_SECRET=<node -e "console.log(require('crypto').randomBytes(32).toString('hex'))">
FACTORY_POSTAL_ADDRESS=<your postal address>
FACTORY_CONTACT_EMAIL=<address shown in page footers>
FACTORY_FOUNDER_NAME=<optional>
FACTORY_FROM_EMAIL=hello@mail.nanolinks.app
TURNSTILE_SITE_KEY=…
TURNSTILE_SECRET_KEY=…
RESEND_API_KEY=…
RESEND_WEBHOOK_SECRET=…
```

`FACTORY_SECRET` signs confirmation and unsubscribe links: never change it once emails have gone out.

Then redeploy (merge to `main`) or run `bash ~/ideagen/ideagen/deploy/deploy.sh` on the VM. `pm2 ls` should show `painpoint-backend`, `factory-public` and `factory-worker` online.

## 6. Phase 0 go-live check

1. Admin app → **Factory → Projects** → create a project from a starred idea with slug `test` → **Request publish**.
2. **Factory → Approvals** → review the exact page content → **Approve**.
3. Open the project's **internal-traffic link** once in your browser so your own visits are excluded.
4. Visit `https://test.nanolinks.app`:
   - response header `X-Robots-Tag: noindex, nofollow` and the noindex meta tag (`curl -sI https://test.nanolinks.app`);
   - sign up with a real address and `?utm_source=check` in the URL.
5. Confirm the email arrives (check spam), click the link, and check **Factory → Leads** shows the lead as confirmed with source `check` and its consent record.
6. Click **Unsubscribe** in the email and check the lead becomes unsubscribed.
7. Request a kill for `test` and approve it; the page must return **410 Gone**.

That is Phase 0's "done when" from [FACTORY_PLAN.md](FACTORY_PLAN.md).

## Local development

```
# backend/.env (dev)
FACTORY_DOMAIN=localhost
FACTORY_PUBLIC_BASE_URL=http://{slug}.localhost:5100
FACTORY_STUDIO_BASE_URL=http://localhost:5100
```

Run `node public-server.js` and `node worker.js` in `backend/` next to `npm run dev`. Browsers resolve `*.localhost` to your machine. Without Resend and Turnstile keys, the spam check is skipped and the worker prints confirmation links instead of sending email.
