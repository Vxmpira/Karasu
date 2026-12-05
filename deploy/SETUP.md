# Putting Karasu on the BlackCrown EC2 box

One-time setup. After this, pushes to `main` go live through the existing deploy timer.

## Short path

With DNS pointed at the box (step 1), these do steps 2 to 5 in one go:
```
cd ~ && git clone https://github.com/Vxmpira/Karasu.git karasu && cd karasu
bash deploy/install.sh karasu.blackcrownvxj.com
sudo certbot --nginx -d karasu.blackcrownvxj.com
```
The script creates `.env`, makes an admin token and prints it once, starts the service and adds the nginx site. It can be run again safely. To move to another domain later, run it again with the new name and run certbot for it.

## The same steps by hand

1. **DNS.** Point the Karasu domain at the box with an A record in Route 53.

2. **Code.** On the box:
   ```
   cd ~ && git clone https://github.com/Vxmpira/Karasu.git karasu && cd karasu
   node -v            # needs 20 or newer
   npm ci --omit=dev
   cp .env.example .env
   ```
   If the repo is private, the box needs a read-only deploy key first.

3. **Settings.** Open `.env` and fill in what you have. Every setting is listed in `docs/APIS.md`. The site runs with none of them; each one switches something on.
   - Set `ADMIN_TOKEN` to a long random value now, at least 16 characters (`openssl rand -hex 24` makes a good one). It is what signs you in to the admin page at `/admin`: accounts, plans, contact messages, and which keys and feeds are in place. The page stays off until the token is set. The same token works from the shell:
     `ADMIN_TOKEN=... node scripts/set-plan.mjs someone@example.com paid`
   - Set `OWNER_EMAILS` to your own account's email (several can be listed, separated by commas). Those accounts are always on the paid plan. It grants the plan only, never the admin page.
   - Data feeds: the CFTC and USAspending feeds need no key and start on their own. The EIA and FRED feeds turn on when `EIA_API_KEY` and `FRED_API_KEY` are filled in. The admin page, under Keys and feeds, shows each feed's state, links to where each key is issued, and has a Run now button.
   - Accounts are saved in `data/store.json` and contact messages in `data/contact.jsonl`. The server copies both into `data/backups/` once a day and keeps 30 days (`BACKUP_KEEP_DAYS` changes that). The admin page, under Keys and feeds, shows the copies and has a Back up now button: press it before a risky change.
     Those copies are on the same disk. For a copy off the box, turn on EBS snapshots for the instance's volume in the AWS console (EC2, Lifecycle Manager, a daily snapshot policy).
     The same daily pass deletes contact messages older than 12 months, which is what the privacy policy promises (`MESSAGE_KEEP_DAYS` changes that, and the policy would have to change with it).
     To put a copy back: `sudo systemctl stop karasu`, then `cp data/backups/store-YYYY-MM-DD.json data/store.json`, then `sudo systemctl start karasu`.
   - Alerts: set `ALERT_WEBHOOK_URL` to a Discord channel's webhook address and the server posts there when a feed, the ship feed, mail, Stripe, the backup or disk space fails, and when it is back. The admin page has a button that sends a test.

4. **Service.**
   ```
   sudo cp deploy/karasu.service /etc/systemd/system/
   sudo systemctl daemon-reload && sudo systemctl enable --now karasu
   curl -s localhost:3010/api/health
   ```

5. **Site.**
   ```
   sudo cp deploy/nginx-karasu.conf /etc/nginx/sites-available/karasu
   sudo sed -i 's/KARASU_DOMAIN/your.domain/' /etc/nginx/sites-available/karasu
   sudo ln -s /etc/nginx/sites-available/karasu /etc/nginx/sites-enabled/karasu
   sudo nginx -t && sudo systemctl reload nginx
   sudo certbot --nginx -d your.domain
   ```

6. **Auto-deploy.** Add this line to `/etc/blackcrown-deploy.conf` (`sudo nano /etc/blackcrown-deploy.conf`):
   ```
   ubuntu|/home/ubuntu/karasu|runuser -u ubuntu -- bash -lc 'cd /home/ubuntu/karasu && npm ci --omit=dev' && systemctl restart karasu
   ```

7. **Company list.** Once, and then monthly:
   ```
   SEC_USER_AGENT="Karasu your@email" npm run companies
   ```
   This builds `data/companies.json` from SEC EDGAR with every listed company and its state, and the server serves it in place of the stand-in. It takes about 20 minutes the first time. No restart is needed.

8. **Before opening sign-ups to the public.** Have a lawyer review `/terms`, `/privacy` and `/disclosure`, and fill in every placeholder in square brackets.

After a key is added to `.env`: `sudo systemctl restart karasu`.
