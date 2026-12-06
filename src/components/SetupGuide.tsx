import { useEffect, useState } from 'react';
import { Check, Copy } from 'lucide-react';

export function SetupGuide() {
  const [scriptCode, setScriptCode] = useState<string>('Memuat kode Google Apps Script...');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    void (async () => {
      try {
        const resp = await fetch('/api/apps-script-code');
        const data = (await resp.json()) as { ok: boolean; code?: string };
        if (data.ok && data.code) {
          setScriptCode(data.code);
        } else {
          setScriptCode('// Gagal memuat file google-apps-script/Code.gs');
        }
      } catch {
        setScriptCode('// Gagal memuat file google-apps-script/Code.gs');
      }
    })();
  }, []);

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(scriptCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div className="space-y-8">
      <section className="bg-white border border-[#E2E6E2] rounded-2xl p-6 sm:p-8">
        <p className="text-sm font-medium text-[#0F766E] mb-2">Dokumentasi Teknis & Panduan Panitia</p>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-[#17231E] tracking-tight mb-3">
          Panduan Menghubungkan Google Sheets, Google Drive & Deploy Aplikasi
        </h1>
        <p className="text-sm text-[#52605A] leading-relaxed max-w-3xl">
          Ikuti langkah-langkah berikut agar seluruh data kandidat, catatan suara pemilih, jendela edit 5 menit, dan upload foto kandidat tersimpan langsung di Google Spreadsheet serta folder Google Drive yang sama.
        </p>
      </section>

      {/* Step-by-step Cards */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <article className="bg-white border border-[#E2E6E2] rounded-2xl p-6 space-y-3">
          <p className="font-mono text-xs font-semibold text-[#0F766E]">LANGKAH 01</p>
          <h2 className="text-lg font-bold text-[#17231E]">Buat Folder Drive & File Google Spreadsheet</h2>
          <ol className="text-sm text-[#394741] space-y-2 list-decimal pl-5 leading-relaxed">
            <li>Buka Google Drive Anda lalu buat satu folder khusus, misalnya <span className="font-semibold">Pemilihan Ketua RT 05</span>.</li>
            <li>Masuk ke dalam folder tersebut, klik <span className="font-semibold">+ Baru → Google Spreadsheet</span>.</li>
            <li>Beri nama Spreadsheet, misalnya <span className="font-semibold">Database Pemilihan RT 05</span>.</li>
            <li>Tab <span className="font-mono text-xs">Pengaturan</span>, <span className="font-mono text-xs">Kandidat</span>, dan <span className="font-mono text-xs">Suara</span> akan dibuat otomatis oleh script saat pertama kali dijalankan.</li>
          </ol>
        </article>

        <article className="bg-white border border-[#E2E6E2] rounded-2xl p-6 space-y-3">
          <p className="font-mono text-xs font-semibold text-[#0F766E]">LANGKAH 02</p>
          <h2 className="text-lg font-bold text-[#17231E]">Pasang Google Apps Script (Code.gs)</h2>
          <ol className="text-sm text-[#394741] space-y-2 list-decimal pl-5 leading-relaxed">
            <li>Di dalam Google Spreadsheet tadi, klik menu <span className="font-semibold">Ekstensi (Extensions) → Apps Script</span>.</li>
            <li>Hapus isi file <span className="font-mono text-xs">Code.gs</span> bawaan lalu tempel seluruh kode Apps Script di bawah ini.</li>
            <li>Opsional: Di ikon gerigi <span className="font-semibold">Project Settings → Script Properties</span>, tambahkan properti <span className="font-mono text-xs">ADMIN_API_SECRET</span> untuk mengamankan aksi admin.</li>
            <li>Pilih fungsi <span className="font-mono text-xs">setupDatabase</span> lalu klik <span className="font-semibold">Run</span> sekali dan izinkan akses Drive & Spreadsheet.</li>
          </ol>
        </article>

        <article className="bg-white border border-[#E2E6E2] rounded-2xl p-6 space-y-3">
          <p className="font-mono text-xs font-semibold text-[#0F766E]">LANGKAH 03</p>
          <h2 className="text-lg font-bold text-[#17231E]">Deploy sebagai Web App & Hubungkan Foto Drive</h2>
          <ol className="text-sm text-[#394741] space-y-2 list-decimal pl-5 leading-relaxed">
            <li>Klik tombol <span className="font-semibold">Deploy → New deployment</span> di editor Apps Script.</li>
            <li>Pilih tipe <span className="font-semibold">Web app</span>.</li>
            <li>Atur <span className="font-semibold">Execute as: Me</span> (akun pemilik folder Drive) dan <span className="font-semibold">Who has access: Anyone</span>.</li>
            <li>Salin <span className="font-semibold">Web App URL</span> (<span className="font-mono text-xs">https://script.google.com/macros/s/.../exec</span>).</li>
            <li>Setiap foto calon yang diunggah lewat Panel Admin otomatis masuk ke folder yang sama melalui perintah <span className="font-mono text-xs">DriveApp.getFileById(ss.getId()).getParents()</span>.</li>
          </ol>
        </article>

        <article className="bg-white border border-[#E2E6E2] rounded-2xl p-6 space-y-3">
          <p className="font-mono text-xs font-semibold text-[#0F766E]">LANGKAH 04</p>
          <h2 className="text-lg font-bold text-[#17231E]">Menghubungkan, Menjalankan & Deploy Web App</h2>
          <ol className="text-sm text-[#394741] space-y-2 list-decimal pl-5 leading-relaxed">
            <li>Buka <span className="font-semibold">Panel Admin → Pengaturan & Google Sheets</span>, tempel Web App URL lalu klik <span className="font-semibold">Tes Koneksi</span> dan <span className="font-semibold">Simpan URL Integrasi</span>.</li>
            <li>Atau setel variabel lingkungan <span className="font-mono text-xs">GAS_WEBAPP_URL</span> dan <span className="font-mono text-xs">ADMIN_PIN</span> di panel Secrets / file <span className="font-mono text-xs">.env</span>.</li>
            <li>Untuk menjalankan di server/VPS sendiri: jalankan <span className="font-mono text-xs">npm install</span>, <span className="font-mono text-xs">npm run build</span>, lalu <span className="font-mono text-xs">npm start</span> (berjalan di port 3000).</li>
          </ol>
        </article>
      </section>

      {/* Copyable Code.gs Viewer */}
      <section className="bg-white border border-[#E2E6E2] rounded-2xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[#17231E]">Kode Lengkap google-apps-script/Code.gs</h2>
            <p className="text-xs text-[#52605A]">
              Salin kode berikut ke editor Google Apps Script yang terhubung dengan Spreadsheet Anda.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleCopyCode()}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-[#0F766E] text-white text-xs font-semibold hover:bg-[#0D655E] transition-colors whitespace-nowrap shrink-0 flex items-center gap-2 self-start sm:self-auto"
          >
            {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            {copied ? 'Kode Disalin' : 'Salin Kode Code.gs'}
          </button>
        </div>

        <pre className="p-4 rounded-xl bg-[#17231E] text-[#E6ECE7] font-mono text-xs overflow-x-auto max-h-[420px] leading-relaxed">
          <code>{scriptCode}</code>
        </pre>
      </section>
    </div>
  );
}
