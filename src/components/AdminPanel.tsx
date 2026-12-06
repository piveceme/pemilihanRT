import { useEffect, useMemo, useState } from 'react';
import {
  Download,
  Edit3,
  FileSpreadsheet,
  FileText,
  KeyRound,
  LogOut,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import type { AdminOverviewResponse, Candidate, ElectionSettings } from '../types/election';
import { exportElectionPdf, exportElectionXls } from '../utils/exporters';
import { CandidateImage } from './CandidateImage';

interface AdminPanelProps {
  onElectionUpdated: () => void;
}

type AdminTab = 'kandidat' | 'pemilih' | 'pengaturan';

interface CandidateFormState {
  id?: string;
  nomor_urut: number;
  nama: string;
  usia: string;
  pekerjaan: string;
  visi: string;
  misiText: string;
  program_unggulan: string;
  foto_url: string;
  drive_file_id: string;
}

const EMPTY_FORM: CandidateFormState = {
  nomor_urut: 1,
  nama: '',
  usia: '',
  pekerjaan: '',
  visi: '',
  misiText: '',
  program_unggulan: '',
  foto_url: '',
  drive_file_id: '',
};

export function AdminPanel({ onElectionUpdated }: AdminPanelProps) {
  // Admin Bearer token stored strictly in React state memory
  const [adminToken, setAdminToken] = useState<string>('');
  const [authStatus, setAuthStatus] = useState<{ configured: boolean; usingEnvPin: boolean } | null>(null);
  const [pinInput, setPinInput] = useState('');
  const [authError, setAuthError] = useState('');
  const [authLoading, setAuthLoading] = useState(false);

  const [activeTab, setActiveTab] = useState<AdminTab>('kandidat');
  const [overview, setOverview] = useState<AdminOverviewResponse | null>(null);
  const [loadingOverview, setLoadingOverview] = useState(false);
  const [actionMessage, setActionMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Candidate Form State
  const [showCandidateForm, setShowCandidateForm] = useState(false);
  const [candidateForm, setCandidateForm] = useState<CandidateFormState>(EMPTY_FORM);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [savingCandidate, setSavingCandidate] = useState(false);

  // Audit Log Filter State
  const [searchQuery, setSearchQuery] = useState('');
  const [lockFilter, setLockFilter] = useState<'all' | 'locked' | 'editable'>('all');

  // Settings & Integration Form State
  const [settingsForm, setSettingsForm] = useState<ElectionSettings | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);
  const [gasUrlInput, setGasUrlInput] = useState('');
  const [gasSecretInput, setGasSecretInput] = useState('');
  const [testingGas, setTestingGas] = useState(false);

  useEffect(() => {
    void (async () => {
      try {
        const resp = await fetch('/api/admin/auth-status');
        const data = (await resp.json()) as { configured: boolean; usingEnvPin: boolean };
        setAuthStatus(data);
      } catch {
        setAuthStatus({ configured: true, usingEnvPin: false });
      }
    })();
  }, []);

  const fetchOverview = async (tokenOverride?: string) => {
    const token = tokenOverride || adminToken;
    if (!token) return;
    setLoadingOverview(true);
    try {
      const resp = await fetch('/api/admin/overview', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (resp.status === 401) {
        setAdminToken('');
        setAuthError('Sesi admin telah berakhir. Silakan masuk kembali.');
        return;
      }
      const data = (await resp.json()) as AdminOverviewResponse & { ok?: boolean; message?: string };
      if (!resp.ok || data.ok === false) {
        setActionMessage({ type: 'error', text: data.message || 'Gagal memuat data admin.' });
        return;
      }
      setOverview(data);
      setSettingsForm(data.settings);
      setGasUrlInput(data.integration.gas_webapp_url || '');
    } catch {
      setActionMessage({ type: 'error', text: 'Gagal terhubung ke server admin.' });
    } finally {
      setLoadingOverview(false);
    }
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthLoading(true);
    try {
      const endpoint = authStatus?.configured ? '/api/admin/login' : '/api/admin/claim';
      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: pinInput }),
      });
      const data = (await resp.json()) as { ok: boolean; token?: string; message?: string };
      if (!resp.ok || !data.ok || !data.token) {
        setAuthError(data.message || 'Autentikasi gagal.');
        return;
      }
      setAdminToken(data.token);
      setPinInput('');
      setAuthStatus((prev) => (prev ? { ...prev, configured: true } : prev));
      await fetchOverview(data.token);
    } catch {
      setAuthError('Terjadi kesalahan jaringan saat verifikasi PIN.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handlePhotoUpload = async (file: File | undefined) => {
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setActionMessage({ type: 'error', text: 'Format foto harus JPG, PNG, atau WEBP.' });
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setActionMessage({ type: 'error', text: 'Ukuran file foto maksimal 5 MB.' });
      return;
    }

    setUploadingPhoto(true);
    setActionMessage(null);
    try {
      const base64Data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const result = String(reader.result || '');
          const commaIndex = result.indexOf(',');
          resolve(commaIndex >= 0 ? result.slice(commaIndex + 1) : result);
        };
        reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
        reader.readAsDataURL(file);
      });

      const resp = await fetch('/api/admin/upload-photo', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          base64Data,
          mimeType: file.type,
          filename: file.name,
        }),
      });
      const data = (await resp.json()) as {
        ok: boolean;
        foto_url?: string;
        drive_file_id?: string;
        folder_name?: string;
        message?: string;
      };
      if (!resp.ok || !data.ok || !data.foto_url) {
        setActionMessage({ type: 'error', text: data.message || 'Gagal mengunggah foto.' });
        return;
      }

      setCandidateForm((prev) => ({
        ...prev,
        foto_url: data.foto_url || '',
        drive_file_id: data.drive_file_id || '',
      }));
      setActionMessage({
        type: 'success',
        text: `Foto berhasil diunggah ke folder "${data.folder_name || 'Google Drive'}" dan tautan siap disimpan.`,
      });
    } catch (err) {
      setActionMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal mengunggah foto kandidat.',
      });
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSaveCandidate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingCandidate(true);
    setActionMessage(null);
    try {
      const payload = {
        id: candidateForm.id,
        nomor_urut: Number(candidateForm.nomor_urut),
        nama: candidateForm.nama.trim(),
        usia: candidateForm.usia.trim(),
        pekerjaan: candidateForm.pekerjaan.trim(),
        visi: candidateForm.visi.trim(),
        misi: candidateForm.misiText
          .split('\n')
          .map((line) => line.trim())
          .filter(Boolean),
        program_unggulan: candidateForm.program_unggulan.trim(),
        foto_url: candidateForm.foto_url.trim(),
        drive_file_id: candidateForm.drive_file_id.trim(),
      };

      const resp = await fetch('/api/admin/candidates', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify(payload),
      });
      const data = (await resp.json()) as { ok: boolean; message?: string };
      if (!resp.ok || !data.ok) {
        setActionMessage({ type: 'error', text: data.message || 'Gagal menyimpan data kandidat.' });
        return;
      }

      setShowCandidateForm(false);
      setCandidateForm(EMPTY_FORM);
      setActionMessage({ type: 'success', text: 'Data kandidat berhasil disimpan.' });
      await fetchOverview();
      onElectionUpdated();
    } catch {
      setActionMessage({ type: 'error', text: 'Gagal menghubungi server saat menyimpan kandidat.' });
    } finally {
      setSavingCandidate(false);
    }
  };

  const handleDeleteCandidate = async (c: Candidate) => {
    setActionMessage(null);
    try {
      const resp = await fetch(`/api/admin/candidates/${encodeURIComponent(c.id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const data = (await resp.json()) as { ok: boolean; message?: string };
      if (!resp.ok || !data.ok) {
        setActionMessage({ type: 'error', text: data.message || 'Gagal menghapus kandidat.' });
        return;
      }
      setActionMessage({ type: 'success', text: `Kandidat ${c.nama} berhasil dihapus.` });
      await fetchOverview();
      onElectionUpdated();
    } catch {
      setActionMessage({ type: 'error', text: 'Terjadi kesalahan saat menghapus kandidat.' });
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settingsForm) return;
    setSavingSettings(true);
    setActionMessage(null);
    try {
      const resp = await fetch('/api/admin/settings', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify(settingsForm),
      });
      const data = (await resp.json()) as { ok: boolean; message?: string };
      if (!resp.ok || !data.ok) {
        setActionMessage({ type: 'error', text: data.message || 'Gagal menyimpan pengaturan.' });
        return;
      }
      setActionMessage({ type: 'success', text: 'Pengaturan pemilihan berhasil diperbarui.' });
      await fetchOverview();
      onElectionUpdated();
    } catch {
      setActionMessage({ type: 'error', text: 'Gagal menghubungi server.' });
    } finally {
      setSavingSettings(false);
    }
  };

  const handleSaveIntegration = async () => {
    setActionMessage(null);
    try {
      const resp = await fetch('/api/admin/integration', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          gas_webapp_url: gasUrlInput,
          gas_shared_secret: gasSecretInput || undefined,
        }),
      });
      const data = (await resp.json()) as { ok: boolean; message?: string };
      if (!resp.ok || !data.ok) {
        setActionMessage({ type: 'error', text: data.message || 'Gagal menyimpan URL Google Apps Script.' });
        return;
      }
      setActionMessage({
        type: 'success',
        text: gasUrlInput.trim()
          ? 'URL Google Apps Script tersimpan. Data pemilihan sekarang tersinkron ke Google Sheets & Google Drive.'
          : 'Koneksi Google Apps Script dikosongkan (kembali ke mode penyimpanan lokal).',
      });
      await fetchOverview();
      onElectionUpdated();
    } catch {
      setActionMessage({ type: 'error', text: 'Gagal menyimpan konfigurasi integrasi.' });
    }
  };

  const handleTestGasConnection = async () => {
    setTestingGas(true);
    setActionMessage(null);
    try {
      const resp = await fetch('/api/admin/integration/test', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ gas_webapp_url: gasUrlInput }),
      });
      const data = (await resp.json()) as {
        ok: boolean;
        spreadsheet_name?: string;
        drive_folder_name?: string;
        message?: string;
      };
      if (!resp.ok || !data.ok) {
        setActionMessage({ type: 'error', text: data.message || 'Tes koneksi gagal.' });
        return;
      }
      setActionMessage({
        type: 'success',
        text: `Terhubung ke Spreadsheet "${data.spreadsheet_name}" di folder Drive "${data.drive_folder_name}".`,
      });
    } catch {
      setActionMessage({ type: 'error', text: 'Tidak dapat menguji koneksi ke Google Apps Script.' });
    } finally {
      setTestingGas(false);
    }
  };

  const filteredVotes = useMemo(() => {
    if (!overview) return [];
    const q = searchQuery.trim().toLowerCase();
    return overview.votes.filter((v) => {
      if (lockFilter === 'locked' && !v.is_locked) return false;
      if (lockFilter === 'editable' && v.is_locked) return false;
      if (!q) return true;
      return (
        v.nama_pemilih.toLowerCase().includes(q) ||
        v.blok_rumah.toLowerCase().includes(q) ||
        v.nomor_rumah.toLowerCase().includes(q) ||
        v.kandidat_nama.toLowerCase().includes(q)
      );
    });
  }, [overview, searchQuery, lockFilter]);

  // --- LOGIN / FIRST-RUN PIN CLAIM GATE ---
  if (!adminToken) {
    const isClaimMode = authStatus ? !authStatus.configured : false;
    return (
      <div className="max-w-md mx-auto py-8">
        <div className="bg-white border border-[#E2E6E2] rounded-2xl p-7 sm:p-8 space-y-6">
          <div className="flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-[#EEF2EF] text-[#0F766E] flex items-center justify-center shrink-0">
              <KeyRound className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-[#17231E]">
                {isClaimMode ? 'Buat PIN Admin Pertama Kali' : 'Masuk Panel Admin'}
              </h1>
              <p className="text-sm text-[#52605A] mt-1 leading-relaxed">
                {isClaimMode
                  ? 'Belum ada PIN Admin yang diatur di server. Buat PIN atau password baru untuk mengunci akses manajemen kandidat, audit pemilih, dan ekspor laporan.'
                  : 'Masukkan PIN atau password Panitia Admin untuk mengelola kandidat, melihat daftar pemilih, dan mengunduh laporan.'}
              </p>
            </div>
          </div>

          <form onSubmit={handleAuthSubmit} className="space-y-4">
            <div>
              <label htmlFor="admin-pin-input" className="block text-xs font-semibold text-[#17231E] mb-1.5">
                {isClaimMode ? 'PIN / Password Admin Baru (min. 4 karakter)' : 'PIN / Password Admin'}
              </label>
              <input
                id="admin-pin-input"
                type="password"
                required
                minLength={4}
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
                placeholder="Masukkan PIN Admin"
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-[#D4DBD6] text-sm text-[#17231E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/25 focus:border-[#0F766E]"
              />
            </div>

            {authError && (
              <p className="text-xs font-medium text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] rounded-xl px-3.5 py-2.5">
                {authError}
              </p>
            )}

            <button
              type="submit"
              disabled={authLoading}
              className="w-full min-h-[44px] py-2.5 px-4 rounded-xl bg-[#0F766E] text-white text-sm font-semibold hover:bg-[#0D655E] transition-colors disabled:opacity-60"
            >
              {authLoading ? 'Memverifikasi...' : isClaimMode ? 'Simpan PIN & Masuk Admin' : 'Masuk ke Panel Admin'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Admin Top Header Bar */}
      <section className="bg-white border border-[#E2E6E2] rounded-2xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#0F766E] mb-1">
            Panel Administrasi Panitia ·{' '}
            {overview?.storage_mode === 'google_sheets'
              ? 'Terhubung ke Google Sheets & Google Drive'
              : 'Mode Penyimpanan Lokal Server'}
          </p>
          <h1 className="text-2xl font-extrabold text-[#17231E] tracking-tight">
            Manajemen Pemilihan Ketua RT
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {overview && (
            <>
              <button
                type="button"
                onClick={() =>
                  exportElectionXls(overview.settings, overview.tally, overview.total_suara, overview.votes)
                }
                className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#EEF2EF] text-[#17231E] text-xs font-semibold hover:bg-[#DFE6E1] transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5"
              >
                <FileSpreadsheet className="w-4 h-4 text-[#0F766E]" />
                Export .xls (Excel 97-2003)
              </button>
              <button
                type="button"
                onClick={() =>
                  exportElectionPdf(overview.settings, overview.tally, overview.total_suara, overview.votes)
                }
                className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#EEF2EF] text-[#17231E] text-xs font-semibold hover:bg-[#DFE6E1] transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5"
              >
                <FileText className="w-4 h-4 text-[#B45309]" />
                Export .pdf
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => void fetchOverview()}
            disabled={loadingOverview}
            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#EEF2EF] text-[#17231E] text-xs font-semibold hover:bg-[#DFE6E1] transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5"
          >
            <RefreshCw className={`w-4 h-4 ${loadingOverview ? 'animate-spin' : ''}`} />
            Segarkan
          </button>
          <button
            type="button"
            onClick={() => {
              setAdminToken('');
              setOverview(null);
            }}
            className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[#D4DBD6] text-[#52605A] text-xs font-semibold hover:text-[#17231E] hover:bg-[#F3F5F3] transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5"
          >
            <LogOut className="w-4 h-4" />
            Keluar
          </button>
        </div>
      </section>

      {actionMessage && (
        <div
          role="status"
          className={`rounded-xl border px-4 py-3 text-sm ${
            actionMessage.type === 'success'
              ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
              : 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]'
          }`}
        >
          {actionMessage.text}
        </div>
      )}

      {/* Segmented Admin Tabs */}
      <div className="inline-flex items-center gap-1 p-1 bg-[#E7ECE8] rounded-xl">
        <button
          type="button"
          onClick={() => setActiveTab('kandidat')}
          className={`min-h-[40px] px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 flex items-center gap-2 ${
            activeTab === 'kandidat' ? 'bg-white text-[#17231E] shadow-xs' : 'text-[#52605A] hover:text-[#17231E]'
          }`}
        >
          <Users className="w-4 h-4" />
          Calon Ketua RT ({overview?.candidates.length || 0})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('pemilih')}
          className={`min-h-[40px] px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 flex items-center gap-2 ${
            activeTab === 'pemilih' ? 'bg-white text-[#17231E] shadow-xs' : 'text-[#52605A] hover:text-[#17231E]'
          }`}
        >
          <Download className="w-4 h-4" />
          Daftar Pemilih ({overview?.votes.length || 0})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('pengaturan')}
          className={`min-h-[40px] px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 flex items-center gap-2 ${
            activeTab === 'pengaturan' ? 'bg-white text-[#17231E] shadow-xs' : 'text-[#52605A] hover:text-[#17231E]'
          }`}
        >
          <Settings className="w-4 h-4" />
          Pengaturan & Google Sheets
        </button>
      </div>

      {/* TAB 1: MANAJEMEN KANDIDAT */}
      {activeTab === 'kandidat' && (
        <section className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-[#17231E]">Daftar Calon Ketua RT</h2>
              <p className="text-xs text-[#52605A]">
                Foto yang diunggah otomatis tersimpan ke folder Google Drive yang sama dengan file Spreadsheet.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setCandidateForm({
                  ...EMPTY_FORM,
                  nomor_urut: (overview?.candidates.length || 0) + 1,
                });
                setShowCandidateForm(true);
              }}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#0F766E] text-white text-sm font-semibold hover:bg-[#0D655E] transition-colors whitespace-nowrap shrink-0 flex items-center gap-2 self-start sm:self-auto"
            >
              <Plus className="w-4 h-4" />
              Tambah Kandidat
            </button>
          </div>

          {showCandidateForm && (
            <form
              onSubmit={handleSaveCandidate}
              className="bg-white border border-[#E2E6E2] rounded-2xl p-6 space-y-5"
            >
              <div className="flex items-center justify-between pb-4 border-b border-[#ECEFED]">
                <h3 className="text-base font-bold text-[#17231E]">
                  {candidateForm.id ? 'Edit Data Kandidat' : 'Tambah Kandidat Baru'}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowCandidateForm(false)}
                  className="text-xs font-medium text-[#52605A] hover:text-[#17231E]"
                >
                  Batal
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
                <div className="md:col-span-4 space-y-3">
                  <div className="aspect-square w-full max-w-[220px] rounded-xl overflow-hidden border border-[#E2E6E2] bg-[#EEF2EF]">
                    <CandidateImage
                      src={candidateForm.foto_url}
                      alt={candidateForm.nama || 'Pratinjau Foto Calon'}
                      className="w-full h-full object-cover object-top"
                    />
                  </div>
                  <label className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-xl bg-[#EEF2EF] text-[#17231E] text-xs font-semibold hover:bg-[#DFE6E1] cursor-pointer transition-colors">
                    <Upload className="w-4 h-4 text-[#0F766E]" />
                    <span>{uploadingPhoto ? 'Mengunggah ke Drive...' : 'Upload Foto Calon'}</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="sr-only"
                      disabled={uploadingPhoto}
                      onChange={(e) => void handlePhotoUpload(e.target.files?.[0])}
                    />
                  </label>
                  {candidateForm.drive_file_id && (
                    <p className="text-xs text-[#0F766E] font-mono break-all">
                      Drive ID: {candidateForm.drive_file_id}
                    </p>
                  )}
                </div>

                <div className="md:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-[#17231E] mb-1">Nomor Urut</label>
                    <input
                      type="number"
                      min={1}
                      required
                      value={candidateForm.nomor_urut}
                      onChange={(e) =>
                        setCandidateForm((prev) => ({ ...prev, nomor_urut: Number(e.target.value) }))
                      }
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4DBD6] text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#17231E] mb-1">Nama Lengkap & Gelar</label>
                    <input
                      type="text"
                      required
                      value={candidateForm.nama}
                      onChange={(e) => setCandidateForm((prev) => ({ ...prev, nama: e.target.value }))}
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4DBD6] text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#17231E] mb-1">Usia</label>
                    <input
                      type="text"
                      placeholder="Contoh: 45 tahun"
                      value={candidateForm.usia}
                      onChange={(e) => setCandidateForm((prev) => ({ ...prev, usia: e.target.value }))}
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4DBD6] text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#17231E] mb-1">Pekerjaan / Peran</label>
                    <input
                      type="text"
                      placeholder="Contoh: Karyawan Swasta"
                      value={candidateForm.pekerjaan}
                      onChange={(e) => setCandidateForm((prev) => ({ ...prev, pekerjaan: e.target.value }))}
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4DBD6] text-sm"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-[#17231E] mb-1">Program Unggulan</label>
                    <input
                      type="text"
                      value={candidateForm.program_unggulan}
                      onChange={(e) =>
                        setCandidateForm((prev) => ({ ...prev, program_unggulan: e.target.value }))
                      }
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4DBD6] text-sm"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-[#17231E] mb-1">Visi</label>
                    <textarea
                      rows={2}
                      required
                      value={candidateForm.visi}
                      onChange={(e) => setCandidateForm((prev) => ({ ...prev, visi: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl border border-[#D4DBD6] text-sm"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-[#17231E] mb-1">
                      Misi (pisahkan tiap poin dengan baris baru)
                    </label>
                    <textarea
                      rows={3}
                      value={candidateForm.misiText}
                      onChange={(e) => setCandidateForm((prev) => ({ ...prev, misiText: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl border border-[#D4DBD6] text-sm"
                    />
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-2 border-t border-[#ECEFED]">
                <button
                  type="button"
                  onClick={() => setShowCandidateForm(false)}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-[#EEF2EF] text-[#17231E] text-sm font-semibold"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingCandidate}
                  className="min-h-[42px] px-5 py-2 rounded-xl bg-[#0F766E] text-white text-sm font-semibold hover:bg-[#0D655E] disabled:opacity-60"
                >
                  {savingCandidate ? 'Menyimpan...' : 'Simpan Kandidat'}
                </button>
              </div>
            </form>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {(overview?.candidates || []).map((c) => (
              <div
                key={c.id}
                className="bg-white border border-[#E2E6E2] rounded-2xl overflow-hidden flex flex-col"
              >
                <div className="aspect-[4/3] bg-[#EEF2EF] overflow-hidden">
                  <CandidateImage
                    src={c.foto_url}
                    alt={c.nama}
                    className="w-full h-full object-cover object-top"
                  />
                </div>
                <div className="p-5 flex-1 flex flex-col">
                  <p className="text-xs text-[#52605A] mb-1">
                    No. Urut {String(c.nomor_urut).padStart(2, '0')} · {c.usia || 'Warga RT'}
                  </p>
                  <h3 className="text-base font-bold text-[#17231E] mb-1.5">{c.nama}</h3>
                  <p className="text-xs text-[#52605A] line-clamp-2 mb-4 flex-1">{c.visi}</p>
                  <div className="flex items-center gap-2 pt-3 border-t border-[#ECEFED]">
                    <button
                      type="button"
                      onClick={() => {
                        setCandidateForm({
                          id: c.id,
                          nomor_urut: c.nomor_urut,
                          nama: c.nama,
                          usia: c.usia,
                          pekerjaan: c.pekerjaan,
                          visi: c.visi,
                          misiText: c.misi.join('\n'),
                          program_unggulan: c.program_unggulan,
                          foto_url: c.foto_url,
                          drive_file_id: c.drive_file_id || '',
                        });
                        setShowCandidateForm(true);
                      }}
                      className="flex-1 min-h-[40px] px-3 py-2 rounded-xl bg-[#EEF2EF] text-[#17231E] text-xs font-semibold hover:bg-[#DFE6E1] flex items-center justify-center gap-1.5"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteCandidate(c)}
                      className="min-h-[40px] px-3 py-2 rounded-xl bg-[#FEF2F2] text-[#991B1B] text-xs font-semibold hover:bg-[#FEE2E2] flex items-center justify-center gap-1.5"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Hapus
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* TAB 2: DAFTAR PEMILIH (VOTER AUDIT LOG) */}
      {activeTab === 'pemilih' && (
        <section className="bg-white border border-[#E2E6E2] rounded-2xl p-6 space-y-5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-bold text-[#17231E]">Daftar Pemilih Masuk (Audit Log)</h2>
              <p className="text-xs text-[#52605A]">
                Menampilkan identitas warga, kandidat yang dipilih, waktu pencoblosan, dan status kunci 5 menit.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative">
                <Search className="w-4 h-4 text-[#52605A] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari nama, blok, no. rumah..."
                  className="min-h-[40px] pl-9 pr-3 py-1.5 rounded-xl border border-[#D4DBD6] text-xs text-[#17231E] w-56"
                />
              </div>

              <div className="inline-flex items-center gap-1 p-1 bg-[#EEF2EF] rounded-xl">
                {(['all', 'locked', 'editable'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setLockFilter(mode)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 ${
                      lockFilter === mode ? 'bg-white text-[#17231E] shadow-xs' : 'text-[#52605A]'
                    }`}
                  >
                    {mode === 'all' ? 'Semua' : mode === 'locked' ? 'Terkunci' : 'Masa Edit'}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="overflow-x-auto border border-[#ECEFED] rounded-xl">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-[#F6F7F5] border-b border-[#ECEFED] text-xs font-semibold text-[#52605A]">
                  <th className="py-3 px-4">No</th>
                  <th className="py-3 px-4">Nama Pemilih</th>
                  <th className="py-3 px-4">Blok / No.</th>
                  <th className="py-3 px-4">Calon Dipilih</th>
                  <th className="py-3 px-4">Waktu Memilih</th>
                  <th className="py-3 px-4">Status Kunci</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECEFED]">
                {filteredVotes.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 px-4 text-center text-sm text-[#52605A]">
                      Belum ada data suara pemilih yang cocok.
                    </td>
                  </tr>
                ) : (
                  filteredVotes.map((v, idx) => (
                    <tr key={v.vote_id} className="hover:bg-[#FAFBFA]">
                      <td className="py-3 px-4 font-mono text-xs text-[#52605A] tabular-nums">{idx + 1}</td>
                      <td className="py-3 px-4 font-semibold text-[#17231E]">{v.nama_pemilih}</td>
                      <td className="py-3 px-4 font-mono text-xs text-[#394741] tabular-nums">
                        {v.blok_rumah} / {v.nomor_rumah}
                      </td>
                      <td className="py-3 px-4 text-[#17231E]">{v.kandidat_nama}</td>
                      <td className="py-3 px-4 font-mono text-xs text-[#52605A] tabular-nums">
                        {new Intl.DateTimeFormat('id-ID', {
                          dateStyle: 'short',
                          timeStyle: 'medium',
                        }).format(new Date(v.voted_at_ms))}
                      </td>
                      <td className="py-3 px-4 text-xs font-semibold">
                        {v.is_locked ? (
                          <span className="text-[#065F46]">Terkunci Permanen</span>
                        ) : (
                          <span className="text-[#B45309] font-mono tabular-nums">
                            Masa Edit ({v.remaining_seconds} dtk)
                          </span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TAB 3: PENGATURAN & INTEGRASI GOOGLE SHEETS */}
      {activeTab === 'pengaturan' && settingsForm && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form
            onSubmit={handleSaveSettings}
            className="bg-white border border-[#E2E6E2] rounded-2xl p-6 space-y-4"
          >
            <h2 className="text-lg font-bold text-[#17231E] pb-3 border-b border-[#ECEFED]">
              Identitas Pemilihan RT
            </h2>

            <div>
              <label className="block text-xs font-semibold text-[#17231E] mb-1">Judul Pemilihan</label>
              <input
                type="text"
                required
                value={settingsForm.judul}
                onChange={(e) => setSettingsForm({ ...settingsForm, judul: e.target.value })}
                className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4DBD6] text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#17231E] mb-1">Subjudul / Lingkungan</label>
              <input
                type="text"
                value={settingsForm.subjudul}
                onChange={(e) => setSettingsForm({ ...settingsForm, subjudul: e.target.value })}
                className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4DBD6] text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#17231E] mb-1">RT / RW</label>
                <input
                  type="text"
                  value={settingsForm.rt_rw}
                  onChange={(e) => setSettingsForm({ ...settingsForm, rt_rw: e.target.value })}
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4DBD6] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#17231E] mb-1">Periode</label>
                <input
                  type="text"
                  value={settingsForm.periode}
                  onChange={(e) => setSettingsForm({ ...settingsForm, periode: e.target.value })}
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4DBD6] text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#17231E] mb-1">Status Pemilihan</label>
                <select
                  value={settingsForm.status_pemilihan}
                  onChange={(e) =>
                    setSettingsForm({
                      ...settingsForm,
                      status_pemilihan: e.target.value as 'aktif' | 'ditutup',
                    })
                  }
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4DBD6] text-sm bg-white"
                >
                  <option value="aktif">Aktif (Menerima Suara)</option>
                  <option value="ditutup">Ditutup</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#17231E] mb-1">
                  Jendela Ubah Pilihan (Detik)
                </label>
                <input
                  type="number"
                  min={60}
                  value={settingsForm.durasi_edit_detik}
                  onChange={(e) =>
                    setSettingsForm({ ...settingsForm, durasi_edit_detik: Number(e.target.value) })
                  }
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4DBD6] text-sm font-mono tabular-nums"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#17231E] mb-1">Lokasi TPS / Balai Warga</label>
              <input
                type="text"
                value={settingsForm.lokasi_tps}
                onChange={(e) => setSettingsForm({ ...settingsForm, lokasi_tps: e.target.value })}
                className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4DBD6] text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={savingSettings}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#0F766E] text-white text-sm font-semibold hover:bg-[#0D655E] disabled:opacity-60"
            >
              {savingSettings ? 'Menyimpan...' : 'Simpan Pengaturan Pemilihan'}
            </button>
          </form>

          <div className="bg-white border border-[#E2E6E2] rounded-2xl p-6 space-y-4">
            <h2 className="text-lg font-bold text-[#17231E] pb-3 border-b border-[#ECEFED]">
              Integrasi Google Sheets & Google Drive
            </h2>
            <p className="text-xs text-[#52605A] leading-relaxed">
              Tempelkan URL Web App dari Google Apps Script Anda untuk mengaktifkan penyimpanan langsung ke Google Sheets dan upload foto kandidat ke folder Google Drive yang sama.
            </p>

            <div>
              <label className="block text-xs font-semibold text-[#17231E] mb-1">
                URL Web App Google Apps Script
              </label>
              <input
                type="url"
                placeholder="https://script.google.com/macros/s/AKfycbzHs02vTONDtlkoZGaAMdlYvUafZklHyy9Xc679KbXjK0Lhd8s_KXmr50Bxt3ucRHvt/exec"
                value={gasUrlInput}
                disabled={Boolean(overview?.integration.using_env_url)}
                onChange={(e) => setGasUrlInput(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4DBD6] text-xs font-mono disabled:bg-[#F3F5F3]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#17231E] mb-1">
                Shared Secret Apps Script (Opsional)
              </label>
              <input
                type="password"
                placeholder="Sama dengan ADMIN_API_SECRET di Script Properties"
                value={gasSecretInput}
                onChange={(e) => setGasSecretInput(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4DBD6] text-xs font-mono"
              />
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => void handleTestGasConnection()}
                disabled={testingGas}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-[#EEF2EF] text-[#17231E] text-xs font-semibold hover:bg-[#DFE6E1]"
              >
                {testingGas ? 'Menguji...' : 'Tes Koneksi Sheets & Drive'}
              </button>
              {!overview?.integration.using_env_url && (
                <button
                  type="button"
                  onClick={() => void handleSaveIntegration()}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-[#17231E] text-white text-xs font-semibold hover:bg-[#24362F]"
                >
                  Simpan URL Integrasi
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
