/**
 * Google Apps Script - Backend Pemilihan Ketua RT Digital
 *
 * Fitur:
 * 1. Menggunakan Google Sheets sebagai database (tab: Pengaturan, Kandidat, Suara).
 * 2. Menyimpan foto kandidat langsung ke folder Google Drive yang SAMA dengan lokasi file Spreadsheet ini.
 * 3. Validasi 1 pemilih = 1 suara berdasarkan kombinasi ternormalisasi (Nama + Blok + Nomor Rumah).
 * 4. Jendela ubah pilihan 5 menit (300 detik) menggunakan waktu server Google (Date.now()) dan LockService.
 * 5. Mengunci pilihan secara permanen setelah melewati 5 menit.
 */

const SHEET_PENGATURAN = 'Pengaturan';
const SHEET_KANDIDAT = 'Kandidat';
const SHEET_SUARA = 'Suara';
const DEFAULT_EDIT_WINDOW_SEC = 300; // 5 menit

/**
 * Opsional: Setel Script Property 'ADMIN_API_SECRET' di Project Settings -> Script Properties
 * agar endpoint admin hanya bisa dipanggil oleh server aplikasi Anda.
 */
function getSharedSecret_() {
  return PropertiesService.getScriptProperties().getProperty('https://script.google.com/macros/s/AKfycbzHs02vTONDtlkoZGaAMdlYvUafZklHyy9Xc679KbXjK0Lhd8s_KXmr50Bxt3ucRHvt/exec') || '';
}

function verifySecret_(providedSecret) {
  const expected = getSharedSecret_();
  if (!expected) return true;
  return String(providedSecret || '') === expected;
}

function jsonResponse_(payload) {
  return ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}

function normalizeText_(val) {
  return String(val || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function normalizeBlok_(val) {
  return normalizeText_(val).replace(/^blok\s+/i, '');
}

function normalizeNomor_(val) {
  return normalizeText_(val).replace(/^(no\.?|nomor|#)\s*/i, '');
}

function buildVoterKey_(nama, blok, nomor) {
  return [
    normalizeText_(nama),
    normalizeBlok_(blok),
    normalizeNomor_(nomor)
  ].join('|');
}

/**
 * Inisialisasi otomatis struktur sheet jika belum ada.
 * Anda juga dapat menjalankan fungsi ini sekali secara manual dari editor Apps Script.
 */
function setupDatabase() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();

  // 1. Tab Pengaturan
  let sPengaturan = ss.getSheetByName(SHEET_PENGATURAN);
  if (!sPengaturan) {
    sPengaturan = ss.insertSheet(SHEET_PENGATURAN);
    sPengaturan.appendRow(['key', 'value']);
    sPengaturan.appendRow(['judul', 'Pemilihan Ketua RT 05 / RW 03']);
    sPengaturan.appendRow(['subjudul', 'Periode Masa Bakti 2026–2029 · Cluster Taman Harmoni']);
    sPengaturan.appendRow(['rt_rw', 'RT 05 / RW 03']);
    sPengaturan.appendRow(['periode', '2026–2029']);
    sPengaturan.appendRow(['status_pemilihan', 'aktif']);
    sPengaturan.appendRow(['durasi_edit_detik', String(DEFAULT_EDIT_WINDOW_SEC)]);
    sPengaturan.appendRow(['lokasi_tps', 'Balai Warga RT 05 & Portal Daring']);
    sPengaturan.getRange(1, 1, 1, 2).setFontWeight('bold');
  }

  // 2. Tab Kandidat
  let sKandidat = ss.getSheetByName(SHEET_KANDIDAT);
  if (!sKandidat) {
    sKandidat = ss.insertSheet(SHEET_KANDIDAT);
    sKandidat.appendRow([
      'id',
      'nomor_urut',
      'nama',
      'usia',
      'pekerjaan',
      'visi',
      'misi',
      'program_unggulan',
      'foto_url',
      'drive_file_id',
      'created_at'
    ]);
    sKandidat.getRange(1, 1, 1, 11).setFontWeight('bold');
  }

  // 3. Tab Suara
  let sSuara = ss.getSheetByName(SHEET_SUARA);
  if (!sSuara) {
    sSuara = ss.insertSheet(SHEET_SUARA);
    sSuara.appendRow([
      'vote_id',
      'voter_key',
      'nama_pemilih',
      'blok_rumah',
      'nomor_rumah',
      'kandidat_id',
      'kandidat_nama',
      'voted_at_ms',
      'updated_at_ms',
      'locked_at_ms'
    ]);
    sSuara.getRange(1, 1, 1, 10).setFontWeight('bold');
  }

  return { ok: true, message: 'Struktur Spreadsheet siap digunakan.' };
}

function getSettingsMap_(ss) {
  const sheet = ss.getSheetByName(SHEET_PENGATURAN);
  const defaults = {
    judul: 'Pemilihan Ketua RT 05 / RW 03',
    subjudul: 'Periode Masa Bakti 2026–2029 · Cluster Taman Harmoni',
    rt_rw: 'RT 05 / RW 03',
    periode: '2026–2029',
    status_pemilihan: 'aktif',
    durasi_edit_detik: DEFAULT_EDIT_WINDOW_SEC,
    lokasi_tps: 'Balai Warga RT 05 & Portal Daring'
  };
  if (!sheet) return defaults;

  const rows = sheet.getDataRange().getValues();
  for (let i = 1; i < rows.length; i++) {
    const k = String(rows[i][0] || '').trim();
    const v = rows[i][1];
    if (k) {
      defaults[k] = k === 'durasi_edit_detik' ? Number(v || DEFAULT_EDIT_WINDOW_SEC) : String(v || '');
    }
  }
  return defaults;
}

function getCandidatesList_(ss) {
  const sheet = ss.getSheetByName(SHEET_KANDIDAT);
  if (!sheet) return [];
  const rows = sheet.getDataRange().getValues();
  const list = [];

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (!r[0]) continue;
    let misiArr = [];
    try {
      const parsed = JSON.parse(String(r[6] || '[]'));
      misiArr = Array.isArray(parsed) ? parsed : [String(r[6] || '')];
    } catch (e) {
      misiArr = String(r[6] || '')
        .split('\n')
        .map(function (item) { return item.trim(); })
        .filter(Boolean);
    }

    list.push({
      id: String(r[0]),
      nomor_urut: Number(r[1] || i),
      nama: String(r[2] || ''),
      usia: String(r[3] || ''),
      pekerjaan: String(r[4] || ''),
      visi: String(r[5] || ''),
      misi: misiArr,
      program_unggulan: String(r[7] || ''),
      foto_url: String(r[8] || ''),
      drive_file_id: String(r[9] || ''),
      created_at: String(r[10] || '')
    });
  }

  list.sort(function (a, b) {
    return a.nomor_urut - b.nomor_urut;
  });
  return list;
}

function getVotesList_(ss) {
  const sheet = ss.getSheetByName(SHEET_SUARA);
  if (!sheet) return [];
  const rows = sheet.getDataRange().getValues();
  const list = [];

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (!r[0]) continue;
    list.push({
      rowIndex: i + 1,
      vote_id: String(r[0]),
      voter_key: String(r[1]),
      nama_pemilih: String(r[2]),
      blok_rumah: String(r[3]),
      nomor_rumah: String(r[4]),
      kandidat_id: String(r[5]),
      kandidat_nama: String(r[6]),
      voted_at_ms: Number(r[7]),
      updated_at_ms: Number(r[8]),
      locked_at_ms: Number(r[9])
    });
  }
  return list;
}

function buildTally_(candidates, votes) {
  const countMap = {};
  for (let i = 0; i < candidates.length; i++) {
    countMap[candidates[i].id] = 0;
  }
  let total = 0;
  for (let j = 0; j < votes.length; j++) {
    const kid = votes[j].kandidat_id;
    if (Object.prototype.hasOwnProperty.call(countMap, kid)) {
      countMap[kid] += 1;
      total += 1;
    }
  }
  const tally = candidates.map(function (c) {
    const count = countMap[c.id] || 0;
    const pct = total > 0 ? Math.round((count / total) * 1000) / 10 : 0;
    return {
      kandidat_id: c.id,
      nomor_urut: c.nomor_urut,
      nama: c.nama,
      foto_url: c.foto_url,
      jumlah_suara: count,
      persentase: pct
    };
  });
  return { tally: tally, total_suara: total };
}

function doGet(e) {
  setupDatabase();
  const action = (e && e.parameter && e.parameter.action) || 'publicState';
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const nowMs = Date.now();

  if (action === 'ping') {
    const ssFile = DriveApp.getFileById(ss.getId());
    const parents = ssFile.getParents();
    const folderName = parents.hasNext() ? parents.next().getName() : 'My Drive (Root)';
    return jsonResponse_({
      ok: true,
      spreadsheet_name: ss.getName(),
      drive_folder_name: folderName,
      server_now_ms: nowMs
    });
  }

  if (action === 'publicState') {
    const settings = getSettingsMap_(ss);
    const candidates = getCandidatesList_(ss);
    const votes = getVotesList_(ss);
    const summary = buildTally_(candidates, votes);
    return jsonResponse_({
      ok: true,
      settings: settings,
      candidates: candidates,
      tally: summary.tally,
      total_suara: summary.total_suara,
      server_now_ms: nowMs
    });
  }

  return jsonResponse_({ ok: false, message: 'Aksi GET tidak dikenal.' });
}

function doPost(e) {
  setupDatabase();
  let body = {};
  try {
    body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
  } catch (err) {
    return jsonResponse_({ ok: false, message: 'Payload JSON tidak valid.' });
  }

  const action = body.action || '';
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const nowMs = Date.now();

  // --- ENDPOINT PUBLIK: CEK STATUS PEMILIH ---
  if (action === 'checkVoterStatus') {
    const key = buildVoterKey_(body.nama, body.blok, body.nomor);
    if (!body.nama || !body.blok || !body.nomor) {
      return jsonResponse_({ ok: false, message: 'Nama, Blok, dan Nomor Rumah wajib diisi.' });
    }
    const votes = getVotesList_(ss);
    const found = votes.find(function (v) { return v.voter_key === key; });
    if (!found) {
      return jsonResponse_({
        ok: true,
        has_voted: false,
        is_locked: false,
        remaining_seconds: 0,
        server_now_ms: nowMs,
        vote: null
      });
    }
    const remainingMs = Math.max(0, found.locked_at_ms - nowMs);
    const isLocked = remainingMs <= 0;
    return jsonResponse_({
      ok: true,
      has_voted: true,
      is_locked: isLocked,
      remaining_seconds: Math.ceil(remainingMs / 1000),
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
        locked_at_ms: found.locked_at_ms
      }
    });
  }

  // --- ENDPOINT PUBLIK: SIMPAN / UBAH PILIHAN (5 MENIT LOCK) ---
  if (action === 'submitVote') {
    const lock = LockService.getScriptLock();
    lock.waitLock(10000);
    try {
      const settings = getSettingsMap_(ss);
      if (settings.status_pemilihan !== 'aktif') {
        return jsonResponse_({ ok: false, code: 'ELECTION_CLOSED', message: 'Pemilihan saat ini sedang ditutup.' });
      }

      const nama = String(body.nama || '').trim();
      const blok = String(body.blok || '').trim();
      const nomor = String(body.nomor || '').trim();
      const kandidatId = String(body.kandidat_id || '').trim();

      if (!nama || !blok || !nomor || !kandidatId) {
        return jsonResponse_({ ok: false, message: 'Lengkapi Nama, Blok, Nomor Rumah, dan pilihan kandidat.' });
      }

      const candidates = getCandidatesList_(ss);
      const chosen = candidates.find(function (c) { return c.id === kandidatId; });
      if (!chosen) {
        return jsonResponse_({ ok: false, message: 'Kandidat tidak ditemukan.' });
      }

      const editWindowMs = Number(settings.durasi_edit_detik || DEFAULT_EDIT_WINDOW_SEC) * 1000;
      const key = buildVoterKey_(nama, blok, nomor);
      const votes = getVotesList_(ss);
      const existing = votes.find(function (v) { return v.voter_key === key; });
      const sSuara = ss.getSheetByName(SHEET_SUARA);
      const currentNowMs = Date.now();

      if (existing) {
        const remainingMs = existing.locked_at_ms - currentNowMs;
        if (remainingMs <= 0) {
          return jsonResponse_({
            ok: false,
            code: 'ALREADY_LOCKED',
            message: 'Identitas warga ini sudah tercatat memilih dan masa ubah pilihan (5 menit) telah berakhir.',
            server_now_ms: currentNowMs,
            vote: existing
          });
        }
        // Update pilihan dalam jendela waktu 5 menit tanpa me-reset voted_at_ms atau locked_at_ms
        sSuara.getRange(existing.rowIndex, 6, 1, 4).setValues([[
          chosen.id,
          chosen.nama,
          currentNowMs,
          existing.locked_at_ms
        ]]);
        return jsonResponse_({
          ok: true,
          updated: true,
          remaining_seconds: Math.ceil(remainingMs / 1000),
          server_now_ms: currentNowMs,
          vote: {
            vote_id: existing.vote_id,
            nama_pemilih: existing.nama_pemilih,
            blok_rumah: existing.blok_rumah,
            nomor_rumah: existing.nomor_rumah,
            kandidat_id: chosen.id,
            kandidat_nama: chosen.nama,
            voted_at_ms: existing.voted_at_ms,
            updated_at_ms: currentNowMs,
            locked_at_ms: existing.locked_at_ms
          }
        });
      }

      const newVoteId = 'V-' + Utilities.getUuid().slice(0, 8).toUpperCase();
      const lockedAtMs = currentNowMs + editWindowMs;
      sSuara.appendRow([
        newVoteId,
        key,
        nama,
        blok.toUpperCase(),
        nomor,
        chosen.id,
        chosen.nama,
        currentNowMs,
        currentNowMs,
        lockedAtMs
      ]);

      return jsonResponse_({
        ok: true,
        updated: false,
        remaining_seconds: Math.ceil(editWindowMs / 1000),
        server_now_ms: currentNowMs,
        vote: {
          vote_id: newVoteId,
          nama_pemilih: nama,
          blok_rumah: blok.toUpperCase(),
          nomor_rumah: nomor,
          kandidat_id: chosen.id,
          kandidat_nama: chosen.nama,
          voted_at_ms: currentNowMs,
          updated_at_ms: currentNowMs,
          locked_at_ms: lockedAtMs
        }
      });
    } finally {
      lock.releaseLock();
    }
  }

  // --- ENDPOINT ADMIN (VERIFIKASI SHARED SECRET) ---
  if (!verifySecret_(body.secret)) {
    return jsonResponse_({ ok: false, message: 'Akses ditolak: Shared Secret Google Apps Script tidak cocok.' });
  }

  if (action === 'getAdminOverview') {
    const settings = getSettingsMap_(ss);
    const candidates = getCandidatesList_(ss);
    const votes = getVotesList_(ss).map(function (v) {
      const remMs = Math.max(0, v.locked_at_ms - nowMs);
      return {
        vote_id: v.vote_id,
        voter_key: v.voter_key,
        nama_pemilih: v.nama_pemilih,
        blok_rumah: v.blok_rumah,
        nomor_rumah: v.nomor_rumah,
        kandidat_id: v.kandidat_id,
        kandidat_nama: v.kandidat_nama,
        voted_at_ms: v.voted_at_ms,
        updated_at_ms: v.updated_at_ms,
        locked_at_ms: v.locked_at_ms,
        is_locked: remMs <= 0,
        remaining_seconds: Math.ceil(remMs / 1000)
      };
    });
    const summary = buildTally_(candidates, votes);
    return jsonResponse_({
      ok: true,
      settings: settings,
      candidates: candidates,
      tally: summary.tally,
      total_suara: summary.total_suara,
      votes: votes,
      server_now_ms: nowMs
    });
  }

  /**
   * Upload foto kandidat ke Google Drive di folder yang SAMA dengan Spreadsheet!
   */
  if (action === 'uploadPhoto') {
    const base64Data = String(body.base64Data || '');
    const mimeType = String(body.mimeType || 'image/jpeg');
    const filename = String(body.filename || ('kandidat_' + nowMs + '.jpg')).replace(/[^a-zA-Z0-9._-]/g, '_');

    if (!base64Data) {
      return jsonResponse_({ ok: false, message: 'Data gambar kosong.' });
    }

    const ssFile = DriveApp.getFileById(ss.getId());
    const parents = ssFile.getParents();
    const targetFolder = parents.hasNext() ? parents.next() : DriveApp.getRootFolder();

    const bytes = Utilities.base64Decode(base64Data);
    const blob = Utilities.newBlob(bytes, mimeType, filename);
    const createdFile = targetFolder.createFile(blob);
    createdFile.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

    const fileId = createdFile.getId();
    const directUrl = 'https://lh3.googleusercontent.com/d/' + fileId;

    return jsonResponse_({
      ok: true,
      drive_file_id: fileId,
      foto_url: directUrl,
      folder_name: targetFolder.getName()
    });
  }

  if (action === 'saveCandidate') {
    const sKandidat = ss.getSheetByName(SHEET_KANDIDAT);
    const rows = sKandidat.getDataRange().getValues();
    const c = body.candidate || {};
    const id = c.id || ('K-' + Utilities.getUuid().slice(0, 6).toUpperCase());
    const misiJson = JSON.stringify(Array.isArray(c.misi) ? c.misi : []);

    let foundRow = -1;
    for (let i = 1; i < rows.length; i++) {
      if (String(rows[i][0]) === String(id)) {
        foundRow = i + 1;
        break;
      }
    }

    const rowData = [
      id,
      Number(c.nomor_urut || 1),
      String(c.nama || ''),
      String(c.usia || ''),
      String(c.pekerjaan || ''),
      String(c.visi || ''),
      misiJson,
      String(c.program_unggulan || ''),
      String(c.foto_url || ''),
      String(c.drive_file_id || ''),
      c.created_at || new Date(nowMs).toISOString()
    ];

    if (foundRow > 0) {
      sKandidat.getRange(foundRow, 1, 1, 11).setValues([rowData]);
    } else {
      sKandidat.appendRow(rowData);
    }

    return jsonResponse_({ ok: true, id: id });
  }

  if (action === 'deleteCandidate') {
    const sKandidat = ss.getSheetByName(SHEET_KANDIDAT);
    const rows = sKandidat.getDataRange().getValues();
    const targetId = String(body.id || '');
    for (let i = 1; i < rows.length; i++) {
      if (String(rows[i][0]) === targetId) {
        sKandidat.deleteRow(i + 1);
        return jsonResponse_({ ok: true });
      }
    }
    return jsonResponse_({ ok: false, message: 'Kandidat tidak ditemukan.' });
  }

  if (action === 'saveSettings') {
    const sPengaturan = ss.getSheetByName(SHEET_PENGATURAN);
    const next = body.settings || {};
    const keys = ['judul', 'subjudul', 'rt_rw', 'periode', 'status_pemilihan', 'durasi_edit_detik', 'lokasi_tps'];
    const existingRows = sPengaturan.getDataRange().getValues();

    keys.forEach(function (key) {
      if (next[key] === undefined) return;
      let rowIdx = -1;
      for (let i = 1; i < existingRows.length; i++) {
        if (String(existingRows[i][0]).trim() === key) {
          rowIdx = i + 1;
          break;
        }
      }
      if (rowIdx > 0) {
        sPengaturan.getRange(rowIdx, 2).setValue(String(next[key]));
      } else {
        sPengaturan.appendRow([key, String(next[key])]);
      }
    });

    return jsonResponse_({ ok: true });
  }

  return jsonResponse_({ ok: false, message: 'Aksi POST tidak dikenal.' });
}
