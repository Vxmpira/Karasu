#!/usr/bin/env bash
# One-time install of Karasu on the BlackCrown EC2 box (Ubuntu, nginx, user "ubuntu").
#   bash deploy/install.sh karasu.blackcrownvxj.com
# Safe to run again: it never overwrites an existing .env or an existing ADMIN_TOKEN.
set -euo pipefail
DOMAIN="${1:-}"
[ -n "$DOMAIN" ] || { echo "Usage: bash deploy/install.sh your.domain"; exit 1; }
cd "$(dirname "$0")/.."
[ "$PWD" = "/home/ubuntu/karasu" ] || echo "Note: the service file expects /home/ubuntu/karasu, and this is $PWD. Edit deploy/karasu.service if that is on purpose."

NODE_MAJOR="$(node -v 2>/dev/null | sed 's/^v\([0-9]*\).*/\1/' || true)"
if [ -z "$NODE_MAJOR" ] || [ "$NODE_MAJOR" -lt 20 ]; then echo "Node 20 or newer is needed (found: ${NODE_MAJOR:-none}). Install it, then run this again."; exit 1; fi
[ "$(command -v node)" = "/usr/bin/node" ] || echo "Note: node is at $(command -v node), and the service file starts /usr/bin/node. Edit ExecStart in deploy/karasu.service if the service fails to start."

echo "== Packages"; npm ci --omit=dev
echo "== Settings"
[ -f .env ] || cp .env.example .env
chmod 600 .env
if grep -q '^ADMIN_TOKEN=$' .env; then
  TOKEN="$(openssl rand -hex 24)"; sed -i "s/^ADMIN_TOKEN=$/ADMIN_TOKEN=$TOKEN/" .env
  echo "Admin token created. Save it in your password manager, it signs you in at /admin:"; echo "  $TOKEN"
fi
if grep -q '^SEC_USER_AGENT=$' .env; then sed -i 's/^SEC_USER_AGENT=$/SEC_USER_AGENT="Karasu BlackCrownVxJ.LLC@outlook.com"/' .env; fi
mkdir -p data

echo "== Service"
sudo cp deploy/karasu.service /etc/systemd/system/karasu.service
sudo systemctl daemon-reload && sudo systemctl enable karasu && sudo systemctl restart karasu
sleep 2; curl -fsS localhost:3010/api/health && echo

echo "== Site"
sed "s/KARASU_DOMAIN/$DOMAIN/" deploy/nginx-karasu.conf | sudo tee /etc/nginx/sites-available/karasu >/dev/null
sudo ln -sf /etc/nginx/sites-available/karasu /etc/nginx/sites-enabled/karasu
sudo nginx -t && sudo systemctl reload nginx

echo
echo "Done. Next, once DNS for $DOMAIN points at this box:"
echo "  sudo certbot --nginx -d $DOMAIN"
