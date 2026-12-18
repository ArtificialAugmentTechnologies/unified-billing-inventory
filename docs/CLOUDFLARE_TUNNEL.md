# Cloudflare Tunnel (Phase 2 — Webhook Only)

The application server binds to the shop LAN IP only (`HOST=<shop-lan-ip>`).
To receive Meta WhatsApp Cloud API delivery status callbacks and `STOP` opt-out replies without exposing the application or login page to the internet, expose **only** `/api/v1/whatsapp/webhook` via a Cloudflare Tunnel.

## `config.yml`

```yaml
tunnel: <TUNNEL_UUID>
credentials-file: C:\ProgramData\cloudflared\<TUNNEL_UUID>.json

ingress:
  - hostname: wa-webhook.yourdomain.com
    path: ^/api/v1/whatsapp/webhook$
    service: http://127.0.0.1:4000
  - service: http_status:404
```

All other paths return `404` from `cloudflared`, preserving the "no public login" rule (Section 10.5, Q-13).
