require('dotenv').config();
const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { execFile } = require('child_process');
const { PDFDocument } = require('pdf-lib');
const printer = require('pdf-to-printer');

const PORT = process.env.PORT || 3000;
const OWNER_PASSWORD = process.env.OWNER_PASSWORD || 'change-me';
const UPLOADS = path.join(__dirname, 'uploads');
const DB = path.join(__dirname, 'jobs.json');
const PAGES_RE = /^(all|\d+(-\d+)?(,\d+(-\d+)?)*)$/i;
const IMAGE_EXT = ['.jpg', '.jpeg', '.png'];
const OFFICE_EXT = ['.doc', '.docx', '.ppt', '.pptx', '.xls', '.xlsx', '.odt', '.txt'];
const ALLOWED = ['.pdf', ...IMAGE_EXT, ...OFFICE_EXT];

let jobs = fs.existsSync(DB) ? JSON.parse(fs.readFileSync(DB, 'utf8')) : [];
const save = () => fs.writeFileSync(DB, JSON.stringify(jobs, null, 2));

const upload = multer({
  dest: UPLOADS,
  limits: { fileSize: 50 * 1024 * 1024 },
  fileFilter: (_, f, cb) => cb(null, ALLOWED.includes(path.extname(f.originalname).toLowerCase())),
});

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const owner = (req, res, next) => {
  const key = req.get('x-owner-key') || req.query.key;
  if (key !== OWNER_PASSWORD) return res.status(401).json({ error: 'Wrong password' });
  next();
};
const find = (id) => jobs.find((j) => j.id === id);
const publicJob = (j) => ({ id: j.id, status: j.status });

// ---- Student side ----
app.post('/api/jobs', upload.single('file'), (req, res) => {
  const name = (req.body.name || '').trim().slice(0, 60);
  const pages = (req.body.pages || 'all').replace(/\s/g, '');
  const copies = Math.min(Math.max(parseInt(req.body.copies) || 1, 1), 50);
  if (!name) return res.status(400).json({ error: 'Enter your name.' });
  if (!req.file) return res.status(400).json({ error: 'Upload a PDF, Word, PowerPoint, Excel or image file (max 50 MB).' });
  if (!PAGES_RE.test(pages)) return res.status(400).json({ error: 'Pages look like: all, 1-5, or 1,3,7-9.' });
  const job = {
    id: crypto.randomBytes(3).toString('hex'),
    name, pages: pages.toLowerCase(), copies,
    original: req.file.originalname,
    stored: req.file.filename,
    ext: path.extname(req.file.originalname).toLowerCase(),
    status: 'queued',
    createdAt: new Date().toISOString(),
  };
  jobs.push(job); save();
  res.json(publicJob(job));
});

app.get('/api/status/:id', (req, res) => {
  const j = find(req.params.id);
  j ? res.json(publicJob(j)) : res.status(404).json({ error: 'Not found' });
});

// ---- Owner side ----
app.get('/api/jobs', owner, (_, res) => res.json(jobs.filter((j) => j.status !== 'deleted')));
app.get('/api/printers', owner, async (_, res) => res.json(await printer.getPrinters().catch(() => [])));

async function toPdf(job) {
  const src = path.join(UPLOADS, job.stored);
  const out = src + '.pdf';
  if (fs.existsSync(out)) return out;
  if (job.ext === '.pdf') { fs.copyFileSync(src, out); return out; }
  if (IMAGE_EXT.includes(job.ext)) {
    const pdf = await PDFDocument.create();
    const bytes = fs.readFileSync(src);
    const img = job.ext === '.png' ? await pdf.embedPng(bytes) : await pdf.embedJpg(bytes);
    const [W, H] = [595, 842]; // A4
    const s = Math.min((W - 40) / img.width, (H - 40) / img.height, 1);
    const page = pdf.addPage([W, H]);
    page.drawImage(img, { x: (W - img.width * s) / 2, y: (H - img.height * s) / 2, width: img.width * s, height: img.height * s });
    fs.writeFileSync(out, await pdf.save());
    return out;
  }
  // Office docs need LibreOffice installed (soffice on PATH)
  await new Promise((resolve, reject) =>
    execFile('soffice', ['--headless', '--convert-to', 'pdf', '--outdir', UPLOADS, src], (e) => (e ? reject(new Error('LibreOffice (soffice) is required for Word/PowerPoint/Excel files.')) : resolve())));
  return out;
}

app.get('/api/jobs/:id/file', owner, async (req, res) => {
  const j = find(req.params.id);
  if (!j) return res.sendStatus(404);
  try { res.sendFile(await toPdf(j)); } catch (e) { res.status(500).send(e.message); }
});

app.post('/api/jobs/:id/print', owner, async (req, res) => {
  const j = find(req.params.id);
  if (!j) return res.status(404).json({ error: 'Not found' });
  const { color = false, duplex = false, printerName } = req.body;
  try {
    j.status = 'printing'; save();
    const file = await toPdf(j);
    const opts = {
      copies: j.copies,
      monochrome: !color,
      side: duplex ? 'duplexlong' : 'simplex',
    };
    if (j.pages !== 'all') opts.pages = j.pages;
    const p = printerName || process.env.PRINTER_NAME;
    if (p) opts.printer = p;
    await printer.print(file, opts);
    Object.assign(j, { status: 'done', color, duplex, printedAt: new Date().toISOString() });
    save(); res.json(j);
  } catch (e) {
    j.status = 'queued'; save();
    res.status(500).json({ error: e.message });
  }
});

app.delete('/api/jobs/:id', owner, (req, res) => {
  const j = find(req.params.id);
  if (!j) return res.sendStatus(404);
  j.status = 'deleted'; save();
  for (const f of [j.stored, j.stored + '.pdf']) fs.rmSync(path.join(UPLOADS, f), { force: true });
  res.sendStatus(204);
});

app.listen(PORT, '0.0.0.0', () => console.log(`PrintHub running → http://localhost:${PORT}  (shop: /owner.html)`));
