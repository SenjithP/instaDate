# Release 2 — Infrastructure and Cost Optimization Plan

Complete monthly operating budget covering **all R1 + R2 operational services** at Launch (500 MAU) and Growth (5,000 MAU).

| Service / Line Item | Provider / Tier | Launch (500 MAU) | Growth (5,000 MAU) | Usage Assumptions & Upgrade Threshold |
|---|---|---:|---:|---|
| **Backend Compute** | Railway / Render / Fly.io (1–2 GB RAM) | \$7 – \$20 | \$25 – \$50 | Node.js + Socket.IO + WASM face/OCR; upgrade at > 70% RAM/CPU |
| **MongoDB Database** | MongoDB Atlas (M0 → M10) | \$0 | \$57 | M0 (512 MB) for launch; upgrade to M10 at > 400 MB or > 100 conns |
| **Redis (Cache/Socket/RL)** | Upstash / Managed Redis | \$0 | \$10 | Free tier up to 10k cmds/day; upgrade for Socket.IO Redis adapter |
| **External Backups** | Atlas Automated Snapshots / S3 gzip dumps | \$0 – \$5 | \$10 – \$15 | Daily `mongodump` gzip retained 30 days |
| **Media Storage & CDN** | Cloudinary (Free → Plus) + `G71` audio clips | \$0 | \$0 – \$89 | Free 25 credits/mo covers ~500 users; `G71` uses bundled/CDN royalty-free clips (`\$0` licensing) |
| **Google Places API (R1)** | Google Maps Platform (Pro SKU, March 2025 pricing) | \$0 | \$0 – \$35 | 5,000 free Pro calls/mo (no \$200 flat credit); ~\$32/1k calls above 5k |
| **Google Maps Routes API (R1)** | Google Maps Platform (Essentials SKU, March 2025 pricing) | \$0 | \$0 – \$25 | 10,000 free Essentials calls/mo; ~\$5/1k routes above 10k |
| **Transactional Email (R1)** | SMTP / Resend / AWS SES | \$0 | \$0 – \$10 | Resend free tier (3,000 emails/mo) / SES ~\$0.10 per 1,000 emails |
| **SMS OTP (Phone Auth, R1)** | Twilio / Firebase Phone Auth | \$0 – \$10 | \$30 – \$75 | ~\$0.0079–\$0.05/SMS depending on country; Firebase free tier covers initial quota |
| **WhatsApp OTP / SOS (R1)** | Meta WhatsApp Cloud API | \$0 – \$5 | \$15 – \$40 | Authentication template per-message fee (~\$0.005–\$0.015/msg) |
| **AI Assistant (`R2`)** | Gemini 2.5 Flash (`PD-R2-004`) | \$2 – \$5 | \$10 – \$25 | Capped at 20 req/day/user + Redis template cache |
| **Verification (Selfie/ID, R1)** | Local `@vladmandic/human` + `tesseract.js` | \$0 | \$0 | Runs on backend compute; paid KYC deferred until R3 |
| **Monitoring & Alerts** | Sentry Free + UptimeRobot / BetterStack | \$0 | \$0 – \$26 | Error tracking, `/health` & `/health/ready` alerts |
| **Real Payments / Billing** | Sandbox Only in R2 (`PD-R2-007`) | \$0 | \$0 | Real Stripe / IAP deferred to R3 |
| **Estimated Total / Month** | — | **\$9 – \$45 / mo** | **\$157 – \$457 / mo** | Exact arithmetic sum of line items above |
