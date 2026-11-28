# PrintHub

Upload-and-print queue for a campus print shop.

- **Students** (`/`): enter name, upload PDF/Word/PPT/Excel/image, choose pages and copies, get a print code and live status.
- **Shopkeeper** (`/owner.html`): password-protected live queue. Per job choose **colour or B/W** and **back-to-back or single-sided**, preview, then **Print** straight to the printer.

## Setup (shop computer, Windows)
```bash
npm install
cp .env.example .env     # set OWNER_PASSWORD (and PRINTER_NAME if needed)
npm start
```
Open `http://localhost:3000/owner.html` on the shop PC.
Install [LibreOffice](https://www.libreoffice.org/) so Word/PowerPoint/Excel files convert to PDF (`soffice` must be on PATH). PDFs and images work without it.

## Make it reachable for students
The server must run on the shop PC (it talks to the printer), so expose it with a tunnel:
```bash
# Cloudflare Tunnel (free)
cloudflared tunnel --url http://localhost:3000
```
Or use the shop Wi-Fi: students open `http://<shop-pc-ip>:3000`.

## QR code
```bash
npm run qr -- https://your-public-url.example.com
```
Creates `printhub-qr.png`. Print it and stick it on the shop counter.

## Notes
- Printing uses [`pdf-to-printer`](https://www.npmjs.com/package/pdf-to-printer) (Windows). On Linux/macOS swap in `unix-print`.
- Jobs are stored in `jobs.json`; files in `uploads/` (deleted when the owner deletes a job).
- Not included yet: payments, per-student accounts, auto-delete after N days. Good next issues to open.
