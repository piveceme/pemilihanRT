import { RefreshCw, Shield } from 'lucide-react';
import type { PublicElectionState } from '../types/election';
import { CandidateImage } from './CandidateImage';

interface PublicResultsProps {
  election: PublicElectionState;
  refreshing: boolean;
  onRefresh: () => void;
  onGoToVote: () => void;
}

export function PublicResults({
  election,
  refreshing,
  onRefresh,
  onGoToVote,
}: PublicResultsProps) {
  const sortedTally = [...election.tally].sort((a, b) => {
    if (b.jumlah_suara !== a.jumlah_suara) return b.jumlah_suara - a.jumlah_suara;
    return a.nomor_urut - b.nomor_urut;
  });

  const highestVotes = sortedTally.length > 0 ? sortedTally[0].jumlah_suara : 0;

  return (
    <div className="space-y-8">
      {/* Header Summary */}
      <section className="bg-white border border-[#E2E6E2] rounded-2xl p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div>
          <p className="text-sm font-medium text-[#0F766E] mb-1.5">
            Rekapitulasi Publik · {election.settings.rt_rw} · Periode {election.settings.periode}
          </p>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[#17231E] tracking-tight">
            Hasil Polling Sementara
          </h1>
          <p className="text-sm text-[#52605A] mt-1.5 max-w-2xl">
            Perolehan suara ditampilkan secara terbuka dan anonim. Identitas pemilih (nama, blok, dan nomor rumah) tidak ditampilkan di halaman publik.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            disabled={refreshing}
            onClick={onRefresh}
            className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#EEF2EF] text-[#17231E] text-sm font-semibold hover:bg-[#E1E7E3] transition-colors whitespace-nowrap shrink-0 flex items-center gap-2 disabled:opacity-60"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
            Segarkan Data
          </button>
          <button
            type="button"
            onClick={onGoToVote}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#0F766E] text-white text-sm font-semibold hover:bg-[#0D655E] transition-colors whitespace-nowrap shrink-0"
          >
            Ke Bilik Suara
          </button>
        </div>
      </section>

      {/* Anonymous Privacy Notice */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-[#E2E6E2] rounded-xl p-5">
          <p className="text-xs text-[#52605A] mb-1">Total Suara Sah Masuk</p>
          <p className="font-mono text-3xl font-bold text-[#17231E] tabular-nums">
            {election.total_suara}
          </p>
        </div>
        <div className="bg-white border border-[#E2E6E2] rounded-xl p-5">
          <p className="text-xs text-[#52605A] mb-1">Kandidat Peserta</p>
          <p className="font-mono text-3xl font-bold text-[#17231E] tabular-nums">
            {election.candidates.length}
          </p>
        </div>
        <div className="bg-white border border-[#E2E6E2] rounded-xl p-5 flex items-start gap-3">
          <Shield className="w-5 h-5 text-[#0F766E] shrink-0 mt-0.5" />
          <div>
            <p className="text-xs font-semibold text-[#17231E] mb-0.5">Privasi Pemilih Terjaga</p>
            <p className="text-xs text-[#52605A] leading-relaxed">
              Hanya jumlah & persentase suara yang dipublikasikan. Daftar pemilih hanya dapat diakses Panitia Admin.
            </p>
          </div>
        </div>
      </section>

      {/* Visual Tally Chart & Breakdown */}
      <section className="bg-white border border-[#E2E6E2] rounded-2xl p-6 sm:p-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-[#ECEFED]">
          <h2 className="text-lg font-bold text-[#17231E]">Grafik & Perolehan Suara per Calon</h2>
          <p className="text-xs text-[#52605A] font-mono tabular-nums">
            Diperbarui:{' '}
            {new Intl.DateTimeFormat('id-ID', { timeStyle: 'medium' }).format(
              new Date(election.server_now_ms || Date.now())
            )}
          </p>
        </div>

        {sortedTally.length === 0 ? (
          <p className="text-sm text-[#52605A] py-8 text-center">Belum ada kandidat terdaftar.</p>
        ) : (
          <div className="space-y-5">
            {sortedTally.map((item) => {
              const isLeading = highestVotes > 0 && item.jumlah_suara === highestVotes;
              return (
                <div
                  key={item.kandidat_id}
                  className="p-4 sm:p-5 rounded-xl border border-[#ECEFED] bg-[#FAFBFA] space-y-3"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-3.5">
                      <div className="w-12 h-12 rounded-xl overflow-hidden bg-[#EEF2EF] shrink-0 border border-[#E2E6E2]">
                        <CandidateImage
                          src={item.foto_url}
                          alt={item.nama}
                          className="w-full h-full object-cover object-top"
                        />
                      </div>
                      <div>
                        <p className="text-xs text-[#52605A]">
                          No. Urut {String(item.nomor_urut).padStart(2, '0')}
                          {isLeading && (
                            <>
                              <span aria-hidden="true"> · </span>
                              <span className="font-semibold text-[#B45309]">Perolehan Tertinggi</span>
                            </>
                          )}
                        </p>
                        <h3 className="text-base font-bold text-[#17231E]">{item.nama}</h3>
                      </div>
                    </div>

                    <div className="flex items-baseline gap-2 sm:text-right">
                      <span className="font-mono text-2xl font-bold text-[#17231E] tabular-nums">
                        {item.persentase.toFixed(1)}%
                      </span>
                      <span className="font-mono text-sm text-[#52605A] tabular-nums">
                        ({item.jumlah_suara} suara)
                      </span>
                    </div>
                  </div>

                  <div className="w-full h-3.5 rounded-full bg-[#E6EBE7] overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${
                        isLeading ? 'bg-[#0F766E]' : 'bg-[#647E75]'
                      }`}
                      style={{ width: `${Math.min(100, Math.max(item.jumlah_suara > 0 ? 3 : 0, item.persentase))}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
