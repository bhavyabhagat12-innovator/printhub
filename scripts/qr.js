// Usage: node scripts/qr.js https://your-live-url.com [output.png]
const QRCode = require('qrcode');
const url = process.argv[2];
const out = process.argv[3] || 'printhub-qr.png';
if (!url || !/^https?:\/\//.test(url)) {
  console.error('Give the full public URL, e.g.\n  node scripts/qr.js https://printhub.example.com');
  process.exit(1);
}
QRCode.toFile(out, url, { width: 1024, margin: 2, errorCorrectionLevel: 'H' })
  .then(() => console.log(`Saved ${out} -> points to ${url}`));
