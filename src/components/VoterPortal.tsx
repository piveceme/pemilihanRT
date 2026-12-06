import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Clock, Lock, RefreshCw, ShieldCheck } from 'lucide-react';
import type {
  Candidate,
  PublicElectionState,
  VoterIdentity,
  VoterStatusResponse,
} from '../types/election';
import { CandidateImage } from './CandidateImage';

interface VoterPortalProps {
  election: PublicElectionState;
  onVoteSuccess: () => void;
  onGoToResults: () => void;
}

const STORAGE_KEY_VOTER = 'rt_election_active_voter_v1';

function formatCountdown(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function VoterPortal({ election, onVoteSuccess, onGoToResults }: VoterPortalProps) {
  const [identity, setIdentity] = useState<VoterIdentity>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_VOTER);
      if (saved) {
        const parsed = JSON.parse(saved) as VoterIdentity;
        if (parsed.nama && parsed.blok && parsed.nomor) return parsed;
      }
    } catch {
      // Ignore storage read failure
    }
    return { nama: '', blok: '', nomor: '' };
  });

  const [verifiedIdentity, setVerifiedIdentity] = useState<VoterIdentity | null>(null);
  const [voterStatus, setVoterStatus] = useState<VoterStatusResponse | null>(null);
  const [serverOffsetMs, setServerOffsetMs] = useState<number>(0);
  const [remainingSeconds, setRemainingSeconds] = useState<number>(0);
  const [selectedCandidateId, setSelectedCandidateId] = useState<string>('');
  const [isEditingChoice, setIsEditingChoice] = useState<boolean>(false);

  const [checkingStatus, setCheckingStatus] = useState<boolean>(false);
  const [submittingVote, setSubmittingVote] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);
  const ballotSectionRef = useRef<HTMLElement | null>(null);

  const syncVoterStatus = async (idToCheck: VoterIdentity, silent = false) => {
    if (!idToCheck.nama.trim() || !idToCheck.blok.trim() || !idToCheck.nomor.trim()) {
      if (!silent) {
        setFeedback({ type: 'error', text: 'Mohon isi Nama Pemilih, Blok Rumah, dan Nomor Rumah secara lengkap.' });
      }
      return;
    }
    if (!silent) setCheckingStatus(true);
    try {
      const resp = await fetch('/api/voter/status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(idToCheck),
      });
      const data = (await resp.json()) as VoterStatusResponse & { ok?: boolean; message?: string };
      if (!resp.ok || data.ok === false) {
        if (!silent) {
          setFeedback({ type: 'error', text: data.message || 'Gagal memeriksa status pemilih.' });
        }
        return;
      }

      const offset = data.server_now_ms - Date.now();
      setServerOffsetMs(offset);
      setVoterStatus(data);
      setVerifiedIdentity(idToCheck);
      localStorage.setItem(STORAGE_KEY_VOTER, JSON.stringify(idToCheck));

      if (data.has_voted && data.vote) {
        setSelectedCandidateId(data.vote.kandidat_id);
        setRemainingSeconds(data.remaining_seconds);
        setIsEditingChoice(false);
        if (!silent) {
          setFeedback(
            data.is_locked
              ? {
                  type: 'info',
                  text: `Identitas ${data.vote.nama_pemilih} (${data.vote.blok_rumah}/${data.vote.nomor_rumah}) sudah tercatat memilih dan dikunci permanen.`,
                }
              : {
                  type: 'success',
                  text: `Suara Anda untuk ${data.vote.kandidat_nama} telah tersimpan. Anda masih memiliki waktu 5 menit untuk mengubah pilihan jika berubah pikiran.`,
                }
          );
        }
      } else {
        setRemainingSeconds(0);
        setIsEditingChoice(true);
        if (!silent) {
          setFeedback({
            type: 'info',
            text: `Identitas terverifikasi. Silakan pilih salah satu kandidat di bawah lalu tekan Simpan Pilihan.`,
          });
        }
      }
    } catch {
      if (!silent) {
        setFeedback({ type: 'error', text: 'Koneksi bermasalah saat memeriksa status pemilih.' });
      }
    } finally {
      if (!silent) setCheckingStatus(false);
    }
  };

  // Restore active voter session on mount so countdown survives page refresh
  useEffect(() => {
    if (identity.nama && identity.blok && identity.nomor) {
      void syncVoterStatus(identity, true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Real-time countdown driven by server locked_at_ms + serverOffsetMs
  useEffect(() => {
    if (!voterStatus?.has_voted || !voterStatus.vote) return;
    const lockedAtMs = voterStatus.vote.locked_at_ms;

    const tick = () => {
      const estimatedServerNow = Date.now() + serverOffsetMs;
      const rem = Math.max(0, Math.ceil((lockedAtMs - estimatedServerNow) / 1000));
      setRemainingSeconds(rem);
      if (rem === 0 && !voterStatus.is_locked) {
        setVoterStatus((prev) => (prev ? { ...prev, is_locked: true, remaining_seconds: 0 } : prev));
        setIsEditingChoice(false);
      }
    };

    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [voterStatus?.has_voted, voterStatus?.vote?.locked_at_ms, voterStatus?.is_locked, serverOffsetMs]);

  const isLocked = useMemo(() => {
    if (!voterStatus?.has_voted) return false;
    return voterStatus.is_locked || remainingSeconds <= 0;
  }, [voterStatus, remainingSeconds]);

  const canSelectCandidate = useMemo(() => {
    if (election.settings.status_pemilihan !== 'aktif') return false;
    if (!voterStatus?.has_voted) return true;
    return !isLocked && isEditingChoice;
  }, [election.settings.status_pemilihan, voterStatus?.has_voted, isLocked, isEditingChoice]);

  const handleSubmitVote = async () => {
    const activeId = identity;
    if (!activeId.nama.trim() || !activeId.blok.trim() || !activeId.nomor.trim()) {
      setFeedback({
        type: 'error',
        text: 'Lengkapi Nama Pemilih, Blok Rumah, dan Nomor Rumah terlebih dahulu sebelum menyimpan pilihan.',
      });
      ballotSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    if (!selectedCandidateId) {
      setFeedback({ type: 'error', text: 'Silakan pilih salah satu calon Ketua RT terlebih dahulu.' });
      return;
    }

    setSubmittingVote(true);
    setFeedback(null);
    try {
      const resp = await fetch('/api/vote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nama: activeId.nama.trim(),
          blok: activeId.blok.trim(),
          nomor: activeId.nomor.trim(),
          kandidat_id: selectedCandidateId,
        }),
      });
      const data = await resp.json();

      if (!resp.ok || !data.ok) {
        setFeedback({
          type: 'error',
          text: data.message || 'Gagal menyimpan pilihan Anda.',
        });
        if (data.code === 'ALREADY_LOCKED' && data.vote) {
          setVoterStatus({
            has_voted: true,
            is_locked: true,
            remaining_seconds: 0,
            server_now_ms: data.server_now_ms || Date.now(),
            vote: data.vote,
          });
          setVerifiedIdentity(activeId);
          setRemainingSeconds(0);
          setIsEditingChoice(false);
        }
        return;
      }

      const offset = (data.server_now_ms || Date.now()) - Date.now();
      setServerOffsetMs(offset);
      setVerifiedIdentity(activeId);
      localStorage.setItem(STORAGE_KEY_VOTER, JSON.stringify(activeId));
      setVoterStatus({
        has_voted: true,
        is_locked: false,
        remaining_seconds: data.remaining_seconds,
        server_now_ms: data.server_now_ms,
        vote: data.vote,
      });
      setRemainingSeconds(data.remaining_seconds);
      setIsEditingChoice(false);

      setFeedback({
        type: 'success',
        text: data.updated
          ? `Pilihan berhasil diperbarui ke ${data.vote.kandidat_nama}. Sisa waktu ubah pilihan terus berjalan.`
          : `Suara Anda untuk ${data.vote.kandidat_nama} telah tersimpan! Anda masih memiliki waktu 5 menit (300 detik) untuk mengubah pilihan jika berubah pikiran.`,
      });
      onVoteSuccess();
    } catch {
      setFeedback({ type: 'error', text: 'Terjadi gangguan jaringan saat mengirim suara.' });
    } finally {
      setSubmittingVote(false);
    }
  };

  const handleResetVoterForm = () => {
    localStorage.removeItem(STORAGE_KEY_VOTER);
    setIdentity({ nama: '', blok: '', nomor: '' });
    setVerifiedIdentity(null);
    setVoterStatus(null);
    setRemainingSeconds(0);
    setSelectedCandidateId('');
    setIsEditingChoice(false);
    setFeedback(null);
  };

  const renderCandidateCard = (candidate: Candidate) => {
    const isSelected = selectedCandidateId === candidate.id;
    const isSavedVote = voterStatus?.vote?.kandidat_id === candidate.id;

    return (
      <article
        key={candidate.id}
        className={`flex flex-col bg-white rounded-2xl border transition-all duration-200 overflow-hidden ${
          isSelected
            ? 'border-[#0F766E] ring-2 ring-[#0F766E]/20'
            : 'border-[#E2E6E2] hover:border-[#B9C4BD]'
        }`}
      >
        <div className="aspect-square w-full overflow-hidden bg-[#EEF2EF] relative">
          <CandidateImage
            src={candidate.foto_url}
            alt={`Foto ${candidate.nama}`}
            className="w-full h-full object-cover object-top"
          />
          <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/65 via-black/25 to-transparent pointer-events-none" />
          <div className="absolute bottom-3 left-4 right-4 flex items-end justify-between text-white">
            <span className="font-mono text-sm font-semibold tracking-tight tabular-nums">
              Calon No. {String(candidate.nomor_urut).padStart(2, '0')}
            </span>
            {isSavedVote && (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium bg-[#0F766E] text-white px-2.5 py-1 rounded-md">
                <Check className="w-3.5 h-3.5" />
                Pilihan Tercatat
              </span>
            )}
          </div>
        </div>

        <div className="p-6 flex flex-col flex-1">
          <p className="text-xs text-[#52605A] mb-1.5">
            <span>No. Urut {String(candidate.nomor_urut).padStart(2, '0')}</span>
            {candidate.usia && (
              <>
                <span aria-hidden="true"> · </span>
                <span>{candidate.usia}</span>
              </>
            )}
            {candidate.pekerjaan && (
              <>
                <span aria-hidden="true"> · </span>
                <span>{candidate.pekerjaan}</span>
              </>
            )}
          </p>

          <h3 className="text-xl font-bold text-[#17231E] tracking-tight mb-2">{candidate.nama}</h3>

          {candidate.program_unggulan && (
            <p className="text-xs font-semibold text-[#0F766E] mb-3">
              Program Unggulan: {candidate.program_unggulan}
            </p>
          )}

          <div className="text-sm text-[#394741] leading-relaxed mb-4">
            <p className="font-semibold text-[#17231E] text-xs mb-1">Visi</p>
            <p>{candidate.visi}</p>
          </div>

          {candidate.misi.length > 0 && (
            <div className="text-sm text-[#52605A] mb-6 flex-1">
              <p className="font-semibold text-[#17231E] text-xs mb-1.5">Misi Utama</p>
              <ul className="space-y-1.5 list-disc pl-4">
                {candidate.misi.map((item, idx) => (
                  <li key={idx} className="leading-snug">
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <button
            type="button"
            disabled={!canSelectCandidate}
            onClick={() => setSelectedCandidateId(candidate.id)}
            className={`mt-auto w-full min-h-[44px] py-2.5 px-4 rounded-xl font-medium text-sm transition-colors whitespace-nowrap shrink-0 flex items-center justify-center gap-2 ${
              isSelected
                ? 'bg-[#0F766E] text-white'
                : canSelectCandidate
                ? 'bg-[#EEF2EF] text-[#17231E] hover:bg-[#DFE6E1]'
                : 'bg-[#F1F3F1] text-[#8B9791] cursor-not-allowed'
            }`}
          >
            {isSelected ? (
              <>
                <Check className="w-4 h-4" />
                Kandidat Dipilih
              </>
            ) : (
              'Pilih Calon Ini'
            )}
          </button>
        </div>
      </article>
    );
  };

  return (
    <div className="space-y-10">
      {/* Hero Split Section */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 bg-white border border-[#E2E6E2] rounded-2xl p-7 sm:p-10 flex flex-col justify-between">
          <div>
            <p className="text-sm font-medium text-[#0F766E] mb-3">
              {election.settings.rt_rw} <span aria-hidden="true">·</span> Periode {election.settings.periode}
            </p>
            <h1 className="text-[clamp(2rem,3.6vw,3.1rem)] font-extrabold tracking-tight text-[#17231E] leading-[1.12] text-balance mb-4">
              {election.settings.judul}
            </h1>
            <p className="text-base text-[#52605A] leading-relaxed max-w-2xl mb-6">
              {election.settings.subjudul}. Sampaikan hak pilih Anda secara langsung menggunakan identitas rumah tangga. Setiap identitas hanya berhak atas satu suara dengan jendela ubah pilihan selama 5 menit setelah pencoblosan.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-4 border-t border-[#ECEFED]">
            <button
              type="button"
              onClick={() => ballotSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
              className="min-h-[44px] px-6 py-2.5 rounded-xl bg-[#0F766E] text-white text-sm font-semibold hover:bg-[#0D655E] transition-colors whitespace-nowrap shrink-0"
            >
              Isi Identitas & Pilih
            </button>
            <button
              type="button"
              onClick={onGoToResults}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#EEF2EF] text-[#17231E] text-sm font-semibold hover:bg-[#E1E7E3] transition-colors whitespace-nowrap shrink-0"
            >
              Lihat Hasil Polling
            </button>
          </div>
        </div>

        <div className="lg:col-span-5 relative rounded-2xl overflow-hidden border border-[#E2E6E2] min-h-[260px] bg-[#EEF2EF]">
          <img
            src="/src/assets/images/rt_community_gathering_1796546161626.jpg"
            alt="Suasana musyawarah dan balai warga lingkungan RT"
            className="w-full h-full lg:h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-transparent" />
          <div className="absolute bottom-5 left-5 right-5 text-white">
            <p className="text-xs font-medium text-white/80 mb-1">Lokasi & Kanal Pemilihan</p>
            <p className="text-base font-semibold leading-snug">{election.settings.lokasi_tps}</p>
          </div>
        </div>
      </section>

      {/* Strip Ringkas Informasi Pemilihan (4-column KPI strip below hero) */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E2E6E2] rounded-xl p-4 sm:p-5">
          <p className="text-xs text-[#52605A] mb-1">Status Pemilihan</p>
          <p className="text-lg font-bold text-[#17231E]">
            {election.settings.status_pemilihan === 'aktif' ? 'Dibuka (Aktif)' : 'Ditutup'}
          </p>
        </div>
        <div className="bg-white border border-[#E2E6E2] rounded-xl p-4 sm:p-5">
          <p className="text-xs text-[#52605A] mb-1">Jumlah Kandidat</p>
          <p className="text-lg font-bold text-[#17231E] font-mono tabular-nums">
            {election.candidates.length} Calon
          </p>
        </div>
        <div className="bg-white border border-[#E2E6E2] rounded-xl p-4 sm:p-5">
          <p className="text-xs text-[#52605A] mb-1">Total Suara Masuk</p>
          <p className="text-lg font-bold text-[#17231E] font-mono tabular-nums">
            {election.total_suara} Suara
          </p>
        </div>
        <div className="bg-white border border-[#E2E6E2] rounded-xl p-4 sm:p-5">
          <p className="text-xs text-[#52605A] mb-1">Masa Ubah Pilihan</p>
          <p className="text-lg font-bold text-[#17231E] font-mono tabular-nums">
            {Math.round((election.settings.durasi_edit_detik || 300) / 60)} Menit
          </p>
        </div>
      </section>

      {/* Step 1: Identitas Warga Pemilih & Status Countdown */}
      <section ref={ballotSectionRef} className="bg-white border border-[#E2E6E2] rounded-2xl p-6 sm:p-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-[#ECEFED]">
          <div>
            <h2 className="text-xl sm:text-2xl font-bold text-[#17231E] tracking-tight">
              01. Identitas Warga Pemilih
            </h2>
            <p className="text-sm text-[#52605A] mt-1">
              Aturan 1 Pemilih = 1 Suara. Identitas dicocokkan berdasarkan Nama Pemilih, Blok, dan Nomor Rumah.
            </p>
          </div>
          {verifiedIdentity && (
            <button
              type="button"
              onClick={handleResetVoterForm}
              className="self-start sm:self-auto text-xs font-medium text-[#52605A] hover:text-[#17231E] underline underline-offset-4 whitespace-nowrap shrink-0"
            >
              Ganti Identitas Pemilih
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
          <div className="md:col-span-5">
            <label htmlFor="voter-nama" className="block text-xs font-semibold text-[#17231E] mb-1.5">
              Nama Lengkap Pemilih
            </label>
            <input
              id="voter-nama"
              type="text"
              placeholder="Contoh: Budi Santoso"
              value={identity.nama}
              disabled={Boolean(voterStatus?.has_voted)}
              onChange={(e) => setIdentity((prev) => ({ ...prev, nama: e.target.value }))}
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-[#D4DBD6] bg-white text-sm text-[#17231E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/25 focus:border-[#0F766E] disabled:bg-[#F3F5F3] disabled:text-[#52605A]"
            />
          </div>

          <div className="md:col-span-2">
            <label htmlFor="voter-blok" className="block text-xs font-semibold text-[#17231E] mb-1.5">
              Blok Rumah
            </label>
            <input
              id="voter-blok"
              type="text"
              placeholder="Contoh: B2"
              value={identity.blok}
              disabled={Boolean(voterStatus?.has_voted)}
              onChange={(e) => setIdentity((prev) => ({ ...prev, blok: e.target.value }))}
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-[#D4DBD6] bg-white text-sm text-[#17231E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/25 focus:border-[#0F766E] disabled:bg-[#F3F5F3] disabled:text-[#52605A]"
            />
          </div>

          <div className="md:col-span-2">
            <label htmlFor="voter-nomor" className="block text-xs font-semibold text-[#17231E] mb-1.5">
              Nomor Rumah
            </label>
            <input
              id="voter-nomor"
              type="text"
              placeholder="Contoh: 14"
              value={identity.nomor}
              disabled={Boolean(voterStatus?.has_voted)}
              onChange={(e) => setIdentity((prev) => ({ ...prev, nomor: e.target.value }))}
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-[#D4DBD6] bg-white text-sm text-[#17231E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/25 focus:border-[#0F766E] disabled:bg-[#F3F5F3] disabled:text-[#52605A]"
            />
          </div>

          <div className="md:col-span-3">
            <button
              type="button"
              disabled={checkingStatus}
              onClick={() => void syncVoterStatus(identity, false)}
              className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#17231E] text-white text-sm font-semibold hover:bg-[#24362F] transition-colors whitespace-nowrap shrink-0 flex items-center justify-center gap-2 disabled:opacity-60"
            >
              <RefreshCw className={`w-4 h-4 ${checkingStatus ? 'animate-spin' : ''}`} />
              {checkingStatus ? 'Memeriksa...' : 'Cek Status Pemilih'}
            </button>
          </div>
        </div>

        {/* Active 5-minute Countdown Window or Locked Banner */}
        {voterStatus?.has_voted && voterStatus.vote && (
          <div
            className={`rounded-xl border p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 ${
              isLocked
                ? 'bg-[#F4F5F4] border-[#D4DBD6]'
                : 'bg-[#FFFBEB] border-[#FDE68A]'
            }`}
          >
            <div className="flex items-start gap-3.5">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                  isLocked ? 'bg-[#E2E6E2] text-[#17231E]' : 'bg-[#FEF3C7] text-[#B45309]'
                }`}
              >
                {isLocked ? <Lock className="w-5 h-5" /> : <Clock className="w-5 h-5" />}
              </div>
              <div>
                <p className="text-sm font-bold text-[#17231E]">
                  {isLocked
                    ? 'Pilihan Sudah Dikunci Permanen'
                    : 'Masa Ubah Pilihan Masih Aktif (Jendela 5 Menit)'}
                </p>
                <p className="text-sm text-[#394741] mt-0.5">
                  Pemilih <span className="font-semibold">{voterStatus.vote.nama_pemilih}</span> (Blok{' '}
                  {voterStatus.vote.blok_rumah} No. {voterStatus.vote.nomor_rumah}) memilih{' '}
                  <span className="font-semibold">{voterStatus.vote.kandidat_nama}</span>.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-4 shrink-0">
              <div className="text-left md:text-right">
                <p className="text-xs text-[#52605A]">Sisa Waktu Edit</p>
                <p
                  className={`font-mono text-2xl font-bold tabular-nums ${
                    isLocked ? 'text-[#52605A]' : 'text-[#B45309]'
                  }`}
                >
                  {formatCountdown(remainingSeconds)}
                </p>
              </div>

              {!isLocked && !isEditingChoice && (
                <button
                  type="button"
                  onClick={() => {
                    setIsEditingChoice(true);
                    setFeedback({
                      type: 'info',
                      text: 'Silakan pilih kandidat baru di bawah lalu tekan Simpan Perubahan Pilihan.',
                    });
                  }}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-[#D97706] text-white text-sm font-semibold hover:bg-[#B45309] transition-colors whitespace-nowrap shrink-0"
                >
                  Ubah Pilihan
                </button>
              )}
            </div>
          </div>
        )}

        {feedback && (
          <div
            role="status"
            className={`rounded-xl border px-4 py-3 text-sm flex items-start gap-2.5 ${
              feedback.type === 'success'
                ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
                : feedback.type === 'error'
                ? 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]'
                : 'bg-[#EEF2EF] border-[#D4DBD6] text-[#17231E]'
            }`}
          >
            <ShieldCheck className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{feedback.text}</span>
          </div>
        )}
      </section>

      {/* Step 2: Daftar Kandidat & Surat Suara */}
      <section className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h2 className="text-xl sm:text-2xl font-bold text-[#17231E] tracking-tight">
              02. Daftar Calon Ketua RT
            </h2>
            <p className="text-sm text-[#52605A] mt-1">
              Tinjau visi, misi, dan program unggulan setiap calon sebelum menentukan pilihan Anda.
            </p>
          </div>
        </div>

        {election.candidates.length === 0 ? (
          <div className="bg-white border border-[#E2E6E2] rounded-2xl p-10 text-center">
            <p className="text-base font-semibold text-[#17231E] mb-1">Belum ada kandidat terdaftar</p>
            <p className="text-sm text-[#52605A]">
              Panitia atau Admin dapat menambahkan calon Ketua RT melalui Panel Admin.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {election.candidates.map(renderCandidateCard)}
          </div>
        )}

        {/* Submit Ballot Bar */}
        {election.candidates.length > 0 && election.settings.status_pemilihan === 'aktif' && (
          <div className="bg-white border border-[#E2E6E2] rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <p className="text-xs text-[#52605A] mb-0.5">Kandidat yang Anda pilih</p>
              <p className="text-base font-bold text-[#17231E]">
                {selectedCandidateId
                  ? election.candidates.find((c) => c.id === selectedCandidateId)?.nama || 'Kandidat dipilih'
                  : 'Belum ada kandidat dipilih'}
              </p>
            </div>

            <button
              type="button"
              disabled={submittingVote || isLocked || (voterStatus?.has_voted && !isEditingChoice)}
              onClick={() => void handleSubmitVote()}
              className="min-h-[44px] px-7 py-3 rounded-xl bg-[#0F766E] text-white text-sm font-semibold hover:bg-[#0D655E] transition-colors whitespace-nowrap shrink-0 disabled:bg-[#B8C4BE] disabled:cursor-not-allowed"
            >
              {submittingVote
                ? 'Menyimpan Suara...'
                : isLocked
                ? 'Pilihan Terkunci Permanen'
                : voterStatus?.has_voted
                ? 'Simpan Perubahan Pilihan'
                : 'Simpan Pilihan'}
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
