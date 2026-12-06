import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import type {
  AdminAuditVote,
  Candidate,
  CandidateTally,
  ElectionSettings,
} from './src/types/election.ts';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = path.resolve(process.cwd(), 'data');
const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');
const STORE_PATH = path.join(DATA_DIR, 'election-store.json');
const CONFIG_PATH = path.join(DATA_DIR, 'server-config.json');

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

// In-memory session signing secret (per process if SESSION_SECRET is unset)
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

interface StoredVote {
  vote_id: string;
  voter_key: string;
  nama_pemilih: string;
  blok_rumah: string;
  nomor_rumah: string;
  kandidat_id: string;
  kandidat_nama: string;
  voted_at_ms: number;
  updated_at_ms: number;
  locked_at_ms: number;
}

interface LocalElectionStore {
  settings: ElectionSettings;
  candidates: Candidate[];
  votes: StoredVote[];
}

interface ServerConfigStore {
  adminPinHash?: string;
  adminPinSalt?: string;
  gasWebappUrl?: string;
  gasSharedSecret?: string;
}

const DEFAULT_STORE: LocalElectionStore = {
  settings: {
    judul: 'Pemilihan Ketua RT 05 / RW 03',
    subjudul: 'Periode Masa Bakti 2026–2029 · Cluster Taman Harmoni',
    rt_rw: 'RT 05 / RW 03',
    periode: '2026–2029',
    status_pemilihan: 'aktif',
    durasi_edit_detik: 300,
    lokasi_tps: 'Balai Warga RT 05 & Portal Daring',
  },
  candidates: [
    {
      id: 'K-01',
      nomor_urut: 1,
      nama: 'Hendra Wijaya, S.T.',
      usia: '46 tahun',
      pekerjaan: 'Insinyur Sipil & Pengurus Warga',
      visi: 'Mewujudkan lingkungan RT 05 yang aman, bersih, transparan dalam pengelolaan kas warga, serta guyub dalam kegiatan sosial.',
      misi: [
        'Digitalisasi laporan kas dan iuran warga secara berkala setiap awal bulan.',
        'Peremajaan penerangan jalan lingkungan dan pemeliharaan pos keamanan 24 jam.',
        'Program kerja bakti tematik dan bank sampah terpadu bersama kader PKK.',
      ],
      program_unggulan: 'Portal Kas Warga Terbuka & Pos Keamanan Terpadu',
      foto_url: '/src/assets/images/kandidat_pak_hendra_1796546162391.jpg',
      drive_file_id: '',
      created_at: '2026-12-01T08:00:00.000Z',
    },
    {
      id: 'K-02',
      nomor_urut: 2,
      nama: 'Ratna Sari Kusuma, S.E.',
      usia: '42 tahun',
      pekerjaan: 'Wirausaha & Ketua Posyandu Melati',
      visi: 'Membangun RT 05 yang ramah keluarga, peduli kesehatan lansia dan anak, serta mendorong ekonomi kreatif ibu-ibu warga.',
      misi: [
        'Penguatan layanan Posyandu balita dan pemeriksaan kesehatan rutin lansia tiap bulan.',
        'Bazar UMKM warga akhir pekan untuk menggerakkan usaha rumahan sekitar.',
        'Optimalisasi taman bermain dan ruang hijau bersama agar nyaman untuk semua usia.',
      ],
      program_unggulan: 'Taman Ramah Keluarga & Bazar UMKM Warga Bulanan',
      foto_url: '/src/assets/images/kandidat_bu_ratna_1796546162462.jpg',
      drive_file_id: '',
      created_at: '2026-12-01T08:05:00.000Z',
    },
    {
      id: 'K-03',
      nomor_urut: 3,
      nama: 'Dimas Pratama Putra, M.Kom.',
      usia: '35 tahun',
      pekerjaan: 'Praktisi Teknologi & Koordinator Karang Taruna',
      visi: 'Menghadirkan tata kelola RT modern yang responsif terhadap keluhan warga, cepat tanggap darurat, dan aktif melibatkan generasi muda.',
      misi: [
        'Layanan aduan warga 1 pintu dengan target respons pengurus maksimal 1x24 jam.',
        'Pemetaan sistem drainase dan antisipasi genangan menjelang musim hujan.',
        'Pelatihan literasi digital dan kegiatan olahraga rutin untuk pemuda RT 05.',
      ],
      program_unggulan: 'Layanan Aduan Warga Cepat Tanggap & Drainase Siaga',
      foto_url: '/src/assets/images/kandidat_mas_dimas_1796546162526.jpg',
      drive_file_id: '',
      created_at: '2026-12-01T08:10:00.000Z',
    },
  ],
  votes: [],
};

function readStore(): LocalElectionStore {
  if (!fs.existsSync(STORE_PATH)) {
    fs.writeFileSync(STORE_PATH, JSON.stringify(DEFAULT_STORE, null, 2), 'utf-8');
    return structuredClone(DEFAULT_STORE);
  }
  try {
    const raw = fs.readFileSync(STORE_PATH, 'utf-8');
    return JSON.parse(raw) as LocalElectionStore;
  } catch {
    return structuredClone(DEFAULT_STORE);
  }
}

function writeStore(store: LocalElectionStore): void {
  fs.writeFileSync(STORE_PATH, JSON.stringify(store, null, 2), 'utf-8');
}

function readServerConfig(): ServerConfigStore {
  if (!fs.existsSync(CONFIG_PATH)) {
    return {};
  }
  try {
    return JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf-8')) as ServerConfigStore;
  } catch {
    return {};
  }
}

function writeServerConfig(cfg: ServerConfigStore): void {
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(cfg, null, 2), 'utf-8');
}

function normalizeText(val: unknown): string {
  return String(val || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function normalizeBlok(val: unknown): string {
  return normalizeText(val).replace(/^blok\s+/i, '');
}

function normalizeNomor(val: unknown): string {
  return normalizeText(val).replace(/^(no\.?|nomor|#)\s*/i, '');
}

function buildVoterKey(nama: unknown, blok: unknown, nomor: unknown): string {
  return [normalizeText(nama), normalizeBlok(blok), normalizeNomor(nomor)].join('|');
}

function buildTally(candidates: Candidate[], votes: StoredVote[]): { tally: CandidateTally[]; total_suara: number } {
  const counts: Record<string, number> = {};
  for (const c of candidates) {
    counts[c.id] = 0;
  }
  let total = 0;
  for (const v of votes) {
    if (Object.prototype.hasOwnProperty.call(counts, v.kandidat_id)) {
      counts[v.kandidat_id] += 1;
      total += 1;
    }
  }
  const sorted = [...candidates].sort((a, b) => a.nomor_urut - b.nomor_urut);
  const tally: CandidateTally[] = sorted.map((c) => {
    const jumlah = counts[c.id] || 0;
    const persentase = total > 0 ? Math.round((jumlah / total) * 1000) / 10 : 0;
    return {
      kandidat_id: c.id,
      nomor_urut: c.nomor_urut,
      nama: c.nama,
      foto_url: c.foto_url,
      jumlah_suara: jumlah,
      persentase,
    };
  });
  return { tally, total_suara: total };
}

function validateGasUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Format URL Google Apps Script tidak valid.');
  }
  if (parsed.protocol !== 'https:') {
    throw new Error('URL Google Apps Script harus menggunakan HTTPS.');
  }
  const allowedHosts = ['script.google.com', 'script.googleusercontent.com'];
  if (!allowedHosts.includes(parsed.hostname)) {
    throw new Error('Host URL harus berasal dari script.google.com atau script.googleusercontent.com.');
  }
  return parsed.toString();
}

function getEffectiveGasConfig(): { url: string; secret: string; usingEnvUrl: boolean } {
  const cfg = readServerConfig();
  const envUrl = (process.env.GAS_WEBAPP_URL || '').trim();
  const envSecret = (process.env.GAS_SHARED_SECRET || '').trim();
  if (envUrl) {
    return { url: envUrl, secret: envSecret || cfg.gasSharedSecret || '', usingEnvUrl: true };
  }
  return { url: (cfg.gasWebappUrl || '').trim(), secret: cfg.gasSharedSecret || envSecret || '', usingEnvUrl: false };
}

async function callGasGet(action: string): Promise<Record<string, unknown>> {
  const { url } = getEffectiveGasConfig();
  const validated = validateGasUrl(url);
  if (!validated) {
    throw new Error('GAS_WEBAPP_URL belum dikonfigurasi.');
  }
  const target = new URL(validated);
  target.searchParams.set('action', action);
  const resp = await fetch(target.toString(), { method: 'GET', redirect: 'follow' });
  if (!resp.ok) {
    throw new Error(`Google Apps Script merespons HTTP ${resp.status}`);
  }
  return (await resp.json()) as Record<string, unknown>;
}

async function callGasPost(action: string, payload: Record<string, unknown>): Promise<Record<string, unknown>> {
  const { url, secret } = getEffectiveGasConfig();
  const validated = validateGasUrl(url);
  if (!validated) {
    throw new Error('GAS_WEBAPP_URL belum dikonfigurasi.');
  }
  const resp = await fetch(validated, {
    method: 'POST',
    redirect: 'follow',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ ...payload, action, secret }),
  });
  if (!resp.ok) {
    throw new Error(`Google Apps Script merespons HTTP ${resp.status}`);
  }
  return (await resp.json()) as Record<string, unknown>;
}

function hashPin(pin: string, salt: string): string {
  return crypto.scryptSync(pin, salt, 64).toString('hex');
}

function verifyPinAgainstServer(pin: string): boolean {
  const envPin = (process.env.ADMIN_PIN || '').trim();
  if (envPin) {
    const a = Buffer.from(pin);
    const b = Buffer.from(envPin);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }
  const cfg = readServerConfig();
  if (!cfg.adminPinHash || !cfg.adminPinSalt) return false;
  const candidateHash = hashPin(pin, cfg.adminPinSalt);
  const a = Buffer.from(candidateHash, 'hex');
  const b = Buffer.from(cfg.adminPinHash, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function isAdminConfigured(): { configured: boolean; usingEnvPin: boolean } {
  const envPin = (process.env.ADMIN_PIN || '').trim();
  if (envPin) return { configured: true, usingEnvPin: true };
  const cfg = readServerConfig();
  return { configured: Boolean(cfg.adminPinHash && cfg.adminPinSalt), usingEnvPin: false };
}

function signAdminToken(): string {
  const exp = Date.now() + 1000 * 60 * 60 * 8; // 8 hours
  const payload = Buffer.from(JSON.stringify({ role: 'admin', exp })).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyAdminToken(token: string): boolean {
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;
  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf-8')) as { role?: string; exp?: number };
    return decoded.role === 'admin' && typeof decoded.exp === 'number' && decoded.exp > Date.now();
  } catch {
    return false;
  }
}

function requireAdmin(req: express.Request, res: express.Response, next: express.NextFunction): void {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token || !verifyAdminToken(token)) {
    res.status(401).json({ ok: false, message: 'Sesi admin tidak valid atau telah berakhir.' });
    return;
  }
  next();
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '8mb' }));

  // Serve locally uploaded candidate photos safely
  app.get('/api/uploads/:filename', (req, res) => {
    const safeName = path.basename(req.params.filename || '');
    if (!/^[a-zA-Z0-9._-]+$/.test(safeName)) {
      res.status(400).json({ ok: false, message: 'Nama file tidak valid.' });
      return;
    }
    const resolved = path.resolve(UPLOADS_DIR, safeName);
    if (!resolved.startsWith(UPLOADS_DIR + path.sep)) {
      res.status(403).json({ ok: false, message: 'Akses ditolak.' });
      return;
    }
    if (!fs.existsSync(resolved)) {
      res.status(404).json({ ok: false, message: 'Foto tidak ditemukan.' });
      return;
    }
    res.sendFile(resolved);
  });

  // Return Google Apps Script source code for 1-click copy in Setup Guide
  app.get('/api/apps-script-code', (_req, res) => {
    const gsPath = path.resolve(process.cwd(), 'google-apps-script', 'Code.gs');
    if (!fs.existsSync(gsPath)) {
      res.status(404).json({ ok: false, message: 'File Code.gs tidak ditemukan.' });
      return;
    }
    const code = fs.readFileSync(gsPath, 'utf-8');
    res.json({ ok: true, code });
  });

  // Public election state (anonymous tally only, no voter identities!)
  app.get('/api/election', async (_req, res) => {
    const gas = getEffectiveGasConfig();
    if (gas.url) {
      try {
        const data = await callGasGet('publicState');
        if (data.ok) {
          res.json({ ...data, storage_mode: 'google_sheets' });
          return;
        }
      } catch (err) {
        console.error('GAS publicState fallback error:', err);
      }
    }
    const store = readStore();
    const candidates = [...store.candidates].sort((a, b) => a.nomor_urut - b.nomor_urut);
    const { tally, total_suara } = buildTally(candidates, store.votes);
    res.json({
      ok: true,
      settings: store.settings,
      candidates,
      tally,
      total_suara,
      server_now_ms: Date.now(),
      storage_mode: 'local',
    });
  });

  // Public voter status check (returns only that specific voter's status + remaining seconds)
  app.post('/api/voter/status', async (req, res) => {
    const { nama, blok, nomor } = req.body as { nama?: string; blok?: string; nomor?: string };
    if (!nama?.trim() || !blok?.trim() || !nomor?.trim()) {
      res.status(400).json({ ok: false, message: 'Nama, Blok Rumah, dan Nomor Rumah wajib diisi.' });
      return;
    }

    const gas = getEffectiveGasConfig();
    if (gas.url) {
      try {
        const data = await callGasPost('checkVoterStatus', { nama, blok, nomor });
        res.json(data);
        return;
      } catch (err) {
        res.status(502).json({ ok: false, message: err instanceof Error ? err.message : 'Gagal menghubungi Google Apps Script.' });
        return;
      }
    }

    const store = readStore();
    const key = buildVoterKey(nama, blok, nomor);
    const found = store.votes.find((v) => v.voter_key === key);
    const nowMs = Date.now();
    if (!found) {
      res.json({
        ok: true,
        has_voted: false,
        is_locked: false,
        remaining_seconds: 0,
        server_now_ms: nowMs,
        vote: null,
      });
      return;
    }

    const remMs = Math.max(0, found.locked_at_ms - nowMs);
    res.json({
      ok: true,
      has_voted: true,
      is_locked: remMs <= 0,
      remaining_seconds: Math.ceil(remMs / 1000),
      server_now_ms: nowMs,
      vote: {
        vote_id: found.vote_id,
        nama_pemilih: found.nama_pemilih,
        blok_rumah: found.blok_rumah,
        nomor_rumah: found.nomor_rumah,
        kandidat_id: found.kandidat_id,
        kandidat_nama: found.kandidat_nama,
        voted_at_ms: found.voted_at_ms,
        updated_at_ms: found.updated_at_ms,
        locked_at_ms: found.locked_at_ms,
      },
    });
  });

  // Public vote submit / update within 5-minute window
  app.post('/api/vote', async (req, res) => {
    const { nama, blok, nomor, kandidat_id } = req.body as {
      nama?: string;
      blok?: string;
      nomor?: string;
      kandidat_id?: string;
    };
    if (!nama?.trim() || !blok?.trim() || !nomor?.trim() || !kandidat_id?.trim()) {
      res.status(400).json({ ok: false, message: 'Lengkapi Nama Pemilih, Blok Rumah, Nomor Rumah, dan Kandidat pilihan.' });
      return;
    }

    const gas = getEffectiveGasConfig();
    if (gas.url) {
      try {
        const data = await callGasPost('submitVote', { nama, blok, nomor, kandidat_id });
        res.status(data.ok ? 200 : 400).json(data);
        return;
      } catch (err) {
        res.status(502).json({ ok: false, message: err instanceof Error ? err.message : 'Gagal mengirim suara ke Google Sheets.' });
        return;
      }
    }

    const store = readStore();
    if (store.settings.status_pemilihan !== 'aktif') {
      res.status(400).json({ ok: false, code: 'ELECTION_CLOSED', message: 'Pemilihan saat ini sedang ditutup oleh panitia.' });
      return;
    }

    const chosen = store.candidates.find((c) => c.id === kandidat_id.trim());
    if (!chosen) {
      res.status(404).json({ ok: false, message: 'Kandidat pilihan tidak ditemukan.' });
      return;
    }

    const nowMs = Date.now();
    const editWindowMs = Math.max(60, Number(store.settings.durasi_edit_detik || 300)) * 1000;
    const key = buildVoterKey(nama, blok, nomor);
    const existing = store.votes.find((v) => v.voter_key === key);

    if (existing) {
      const remMs = existing.locked_at_ms - nowMs;
      if (remMs <= 0) {
        res.status(409).json({
          ok: false,
          code: 'ALREADY_LOCKED',
          message: 'Identitas warga ini sudah tercatat memilih dan masa ubah pilihan (5 menit) telah berakhir.',
          server_now_ms: nowMs,
          vote: existing,
        });
        return;
      }
      existing.kandidat_id = chosen.id;
      existing.kandidat_nama = chosen.nama;
      existing.updated_at_ms = nowMs;
      writeStore(store);

      res.json({
        ok: true,
        updated: true,
        remaining_seconds: Math.ceil(remMs / 1000),
        server_now_ms: nowMs,
        vote: existing,
      });
      return;
    }

    const newVote: StoredVote = {
      vote_id: 'V-' + crypto.randomBytes(4).toString('hex').toUpperCase(),
      voter_key: key,
      nama_pemilih: nama.trim(),
      blok_rumah: blok.trim().toUpperCase(),
      nomor_rumah: nomor.trim(),
      kandidat_id: chosen.id,
      kandidat_nama: chosen.nama,
      voted_at_ms: nowMs,
      updated_at_ms: nowMs,
      locked_at_ms: nowMs + editWindowMs,
    };
    store.votes.push(newVote);
    writeStore(store);

    res.json({
      ok: true,
      updated: false,
      remaining_seconds: Math.ceil(editWindowMs / 1000),
      server_now_ms: nowMs,
      vote: newVote,
    });
  });

  // Admin auth status
  app.get('/api/admin/auth-status', (_req, res) => {
    res.json({ ok: true, ...isAdminConfigured() });
  });

  // First-run admin PIN claim (atomic, locked once set or if env ADMIN_PIN is set)
  app.post('/api/admin/claim', (req, res) => {
    const status = isAdminConfigured();
    if (status.configured) {
      res.status(403).json({ ok: false, message: 'PIN Admin sudah dikonfigurasi. Silakan masuk menggunakan PIN yang berlaku.' });
      return;
    }
    const { pin } = req.body as { pin?: string };
    const cleanPin = String(pin || '').trim();
    if (cleanPin.length < 4) {
      res.status(400).json({ ok: false, message: 'PIN atau password Admin minimal 4 karakter.' });
      return;
    }
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = hashPin(cleanPin, salt);
    const cfg = readServerConfig();
    cfg.adminPinSalt = salt;
    cfg.adminPinHash = hash;
    writeServerConfig(cfg);

    res.json({ ok: true, token: signAdminToken() });
  });

  // Admin login
  app.post('/api/admin/login', (req, res) => {
    const status = isAdminConfigured();
    if (!status.configured) {
      res.status(400).json({ ok: false, message: 'PIN Admin belum dibuat. Silakan buat PIN Admin terlebih dahulu.' });
      return;
    }
    const { pin } = req.body as { pin?: string };
    if (!verifyPinAgainstServer(String(pin || '').trim())) {
      res.status(401).json({ ok: false, message: 'PIN atau password Admin salah.' });
      return;
    }
    res.json({ ok: true, token: signAdminToken() });
  });

  // Admin overview (candidates + full voter audit log + settings + integration)
  app.get('/api/admin/overview', requireAdmin, async (_req, res) => {
    const gas = getEffectiveGasConfig();
    if (gas.url) {
      try {
        const data = await callGasPost('getAdminOverview', {});
        if (data.ok) {
          res.json({
            ...data,
            storage_mode: 'google_sheets',
            integration: {
              gas_webapp_url: gas.url,
              has_shared_secret: Boolean(gas.secret),
              using_env_url: gas.usingEnvUrl,
            },
          });
          return;
        }
      } catch (err) {
        console.error('GAS getAdminOverview fallback error:', err);
      }
    }

    const store = readStore();
    const nowMs = Date.now();
    const candidates = [...store.candidates].sort((a, b) => a.nomor_urut - b.nomor_urut);
    const { tally, total_suara } = buildTally(candidates, store.votes);
    const votes: AdminAuditVote[] = [...store.votes]
      .sort((a, b) => b.voted_at_ms - a.voted_at_ms)
      .map((v) => {
        const remMs = Math.max(0, v.locked_at_ms - nowMs);
        return {
          ...v,
          is_locked: remMs <= 0,
          remaining_seconds: Math.ceil(remMs / 1000),
        };
      });

    res.json({
      ok: true,
      settings: store.settings,
      candidates,
      tally,
      total_suara,
      votes,
      server_now_ms: nowMs,
      storage_mode: 'local',
      integration: {
        gas_webapp_url: gas.url,
        has_shared_secret: Boolean(gas.secret),
        using_env_url: gas.usingEnvUrl,
      },
    });
  });

  // Admin: Upload candidate photo (to Google Drive folder via GAS, or local /uploads)
  app.post('/api/admin/upload-photo', requireAdmin, async (req, res) => {
    const { base64Data, mimeType, filename } = req.body as {
      base64Data?: string;
      mimeType?: string;
      filename?: string;
    };

    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp'];
    if (!base64Data || !mimeType || !allowedTypes.includes(mimeType)) {
      res.status(400).json({ ok: false, message: 'Format foto harus JPG, PNG, atau WEBP.' });
      return;
    }

    const rawBuffer = Buffer.from(base64Data, 'base64');
    if (rawBuffer.length === 0 || rawBuffer.length > 5 * 1024 * 1024) {
      res.status(400).json({ ok: false, message: 'Ukuran foto maksimal 5 MB.' });
      return;
    }

    const gas = getEffectiveGasConfig();
    if (gas.url) {
      try {
        const data = await callGasPost('uploadPhoto', {
          base64Data,
          mimeType,
          filename: filename || `kandidat_${Date.now()}.jpg`,
        });
        res.status(data.ok ? 200 : 400).json(data);
        return;
      } catch (err) {
        res.status(502).json({ ok: false, message: err instanceof Error ? err.message : 'Gagal upload foto ke Google Drive.' });
        return;
      }
    }

    const ext = mimeType === 'image/png' ? 'png' : mimeType === 'image/webp' ? 'webp' : 'jpg';
    const safeBase = path
      .basename(filename || 'kandidat')
      .replace(/\.[^.]+$/, '')
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 40);
    const outName = `${safeBase || 'kandidat'}_${Date.now()}.${ext}`;
    const resolved = path.resolve(UPLOADS_DIR, outName);
    if (!resolved.startsWith(UPLOADS_DIR + path.sep)) {
      res.status(403).json({ ok: false, message: 'Nama file tidak diizinkan.' });
      return;
    }
    fs.writeFileSync(resolved, rawBuffer);

    res.json({
      ok: true,
      drive_file_id: '',
      foto_url: `/api/uploads/${outName}`,
      folder_name: 'Penyimpanan Lokal Preview (/uploads)',
    });
  });

  // Admin: Add or edit candidate
  app.post('/api/admin/candidates', requireAdmin, async (req, res) => {
    const candidate = req.body as Partial<Candidate>;
    if (!candidate.nama?.trim() || !candidate.visi?.trim()) {
      res.status(400).json({ ok: false, message: 'Nama dan Visi kandidat wajib diisi.' });
      return;
    }

    const gas = getEffectiveGasConfig();
    if (gas.url) {
      try {
        const data = await callGasPost('saveCandidate', { candidate });
        res.status(data.ok ? 200 : 400).json(data);
        return;
      } catch (err) {
        res.status(502).json({ ok: false, message: err instanceof Error ? err.message : 'Gagal menyimpan kandidat ke Google Sheets.' });
        return;
      }
    }

    const store = readStore();
    const id = candidate.id?.trim() || `K-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const idx = store.candidates.findIndex((c) => c.id === id);
    const record: Candidate = {
      id,
      nomor_urut: Number(candidate.nomor_urut || store.candidates.length + 1),
      nama: candidate.nama.trim(),
      usia: String(candidate.usia || '').trim(),
      pekerjaan: String(candidate.pekerjaan || '').trim(),
      visi: candidate.visi.trim(),
      misi: Array.isArray(candidate.misi) ? candidate.misi.map((m) => String(m).trim()).filter(Boolean) : [],
      program_unggulan: String(candidate.program_unggulan || '').trim(),
      foto_url: String(candidate.foto_url || '').trim(),
      drive_file_id: String(candidate.drive_file_id || '').trim(),
      created_at: idx >= 0 ? store.candidates[idx].created_at : new Date().toISOString(),
    };

    if (idx >= 0) {
      store.candidates[idx] = record;
    } else {
      store.candidates.push(record);
    }
    writeStore(store);
    res.json({ ok: true, id: record.id });
  });

  // Admin: Delete candidate
  app.delete('/api/admin/candidates/:id', requireAdmin, async (req, res) => {
    const targetId = String(req.params.id || '').trim();
    if (!targetId) {
      res.status(400).json({ ok: false, message: 'ID kandidat tidak valid.' });
      return;
    }

    const gas = getEffectiveGasConfig();
    if (gas.url) {
      try {
        const data = await callGasPost('deleteCandidate', { id: targetId });
        res.status(data.ok ? 200 : 400).json(data);
        return;
      } catch (err) {
        res.status(502).json({ ok: false, message: err instanceof Error ? err.message : 'Gagal menghapus kandidat di Google Sheets.' });
        return;
      }
    }

    const store = readStore();
    store.candidates = store.candidates.filter((c) => c.id !== targetId);
    writeStore(store);
    res.json({ ok: true });
  });

  // Admin: Save election settings
  app.put('/api/admin/settings', requireAdmin, async (req, res) => {
    const nextSettings = req.body as Partial<ElectionSettings>;
    const gas = getEffectiveGasConfig();
    if (gas.url) {
      try {
        const data = await callGasPost('saveSettings', { settings: nextSettings });
        res.status(data.ok ? 200 : 400).json(data);
        return;
      } catch (err) {
        res.status(502).json({ ok: false, message: err instanceof Error ? err.message : 'Gagal menyimpan pengaturan ke Google Sheets.' });
        return;
      }
    }

    const store = readStore();
    store.settings = {
      ...store.settings,
      ...nextSettings,
      durasi_edit_detik: Math.max(60, Number(nextSettings.durasi_edit_detik || store.settings.durasi_edit_detik || 300)),
    };
    writeStore(store);
    res.json({ ok: true });
  });

  // Admin: Configure & test Google Apps Script URL
  app.put('/api/admin/integration', requireAdmin, async (req, res) => {
    const { gas_webapp_url, gas_shared_secret } = req.body as {
      gas_webapp_url?: string;
      gas_shared_secret?: string;
    };

    try {
      const validated = validateGasUrl(String(gas_webapp_url || ''));
      const cfg = readServerConfig();
      cfg.gasWebappUrl = validated;
      if (gas_shared_secret !== undefined) {
        cfg.gasSharedSecret = String(gas_shared_secret).trim();
      }
      writeServerConfig(cfg);
      res.json({ ok: true, gas_webapp_url: validated });
    } catch (err) {
      res.status(400).json({ ok: false, message: err instanceof Error ? err.message : 'URL tidak valid.' });
    }
  });

  app.post('/api/admin/integration/test', requireAdmin, async (req, res) => {
    const { gas_webapp_url } = req.body as { gas_webapp_url?: string };
    try {
      const candidateUrl = gas_webapp_url ? validateGasUrl(gas_webapp_url) : validateGasUrl(getEffectiveGasConfig().url);
      if (!candidateUrl) {
        res.status(400).json({ ok: false, message: 'Masukkan URL Web App Google Apps Script terlebih dahulu.' });
        return;
      }
      const target = new URL(candidateUrl);
      target.searchParams.set('action', 'ping');
      const resp = await fetch(target.toString(), { method: 'GET', redirect: 'follow' });
      if (!resp.ok) {
        res.status(502).json({ ok: false, message: `HTTP ${resp.status} dari Google Apps Script.` });
        return;
      }
      const data = (await resp.json()) as Record<string, unknown>;
      res.json(data);
    } catch (err) {
      res.status(400).json({ ok: false, message: err instanceof Error ? err.message : 'Koneksi gagal.' });
    }
  });

  // Vite dev middleware or static dist serving
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
