import { useCallback, useEffect, useState } from 'react';
import { AdminPanel } from './components/AdminPanel';
import { PublicResults } from './components/PublicResults';
import { SetupGuide } from './components/SetupGuide';
import { VoterPortal } from './components/VoterPortal';
import type { PublicElectionState } from './types/election';

type ActiveView = 'vote' | 'results' | 'guide' | 'admin';

export default function App() {
  const [view, setView] = useState<ActiveView>('vote');
  const [election, setElection] = useState<PublicElectionState | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string>('');

  const fetchElection = useCallback(async (isInitial = false) => {
    if (isInitial) setLoading(true);
    else setRefreshing(true);
    setLoadError('');
    try {
      const resp = await fetch('/api/election');
      const data = (await resp.json()) as PublicElectionState & { ok?: boolean; message?: string };
      if (!resp.ok || data.ok === false) {
        setLoadError(data.message || 'Gagal memuat data pemilihan.');
        return;
      }
      setElection(data);
    } catch {
      setLoadError('Tidak dapat terhubung ke server pemilihan.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void fetchElection(true);
  }, [fetchElection]);

  const navItems: { id: ActiveView; label: string }[] = [
    { id: 'vote', label: 'Bilik Suara' },
    { id: 'results', label: 'Hasil Polling' },
    { id: 'guide', label: 'Panduan Setup' },
    { id: 'admin', label: 'Panel Admin' },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F7F5] text-[#17231E]">
      {/* Strict 3-Zone Top Bar */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-sm border-b border-[#E2E6E2]">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single text element wordmark */}
          <button
            type="button"
            onClick={() => setView('vote')}
            className="text-lg font-extrabold tracking-tight text-[#17231E] whitespace-nowrap shrink-0 text-left"
          >
            Pemilihan Ketua RT
          </button>

          {/* Zone 2: Clean single-line navigation links */}
          <nav aria-label="Navigasi utama" className="hidden md:flex items-center gap-6 text-sm font-medium">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setView(item.id)}
                className={`py-1 whitespace-nowrap shrink-0 transition-colors border-b-2 ${
                  view === item.id
                    ? 'text-[#0F766E] border-[#0F766E] font-semibold'
                    : 'text-[#52605A] border-transparent hover:text-[#17231E]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          {/* Zone 3: Single primary action button */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={() => setView(view === 'vote' ? 'results' : 'vote')}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-[#0F766E] text-white text-xs sm:text-sm font-semibold hover:bg-[#0D655E] transition-colors whitespace-nowrap shrink-0"
            >
              {view === 'vote' ? 'Lihat Hasil' : 'Bilik Suara'}
            </button>
          </div>
        </div>

        {/* Compact mobile navigation row */}
        <nav
          aria-label="Navigasi mobile"
          className="md:hidden border-t border-[#ECEFED] px-4 py-2 flex items-center gap-4 overflow-x-auto bg-white"
        >
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setView(item.id)}
              className={`text-xs py-1 whitespace-nowrap shrink-0 ${
                view === item.id ? 'text-[#0F766E] font-bold' : 'text-[#52605A] font-medium'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>
      </header>

      {/* Main Viewport */}
      <main className="flex-1 max-w-[1200px] w-full mx-auto px-4 sm:px-6 py-8 sm:py-10">
        {loading ? (
          <div className="space-y-6">
            <div className="h-64 rounded-2xl bg-white border border-[#E2E6E2] animate-pulse" />
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className="h-80 rounded-2xl bg-white border border-[#E2E6E2] animate-pulse" />
              <div className="h-80 rounded-2xl bg-white border border-[#E2E6E2] animate-pulse" />
              <div className="h-80 rounded-2xl bg-white border border-[#E2E6E2] animate-pulse" />
            </div>
          </div>
        ) : loadError || !election ? (
          <div className="bg-white border border-[#E2E6E2] rounded-2xl p-8 text-center space-y-3">
            <p className="text-base font-bold text-[#17231E]">Gagal Memuat Portal Pemilihan</p>
            <p className="text-sm text-[#52605A]">{loadError || 'Data pemilihan tidak tersedia.'}</p>
            <button
              type="button"
              onClick={() => void fetchElection(true)}
              className="min-h-[42px] px-5 py-2 rounded-xl bg-[#0F766E] text-white text-sm font-semibold"
            >
              Coba Lagi
            </button>
          </div>
        ) : view === 'vote' ? (
          <VoterPortal
            election={election}
            onVoteSuccess={() => void fetchElection(false)}
            onGoToResults={() => setView('results')}
          />
        ) : view === 'results' ? (
          <PublicResults
            election={election}
            refreshing={refreshing}
            onRefresh={() => void fetchElection(false)}
            onGoToVote={() => setView('vote')}
          />
        ) : view === 'guide' ? (
          <SetupGuide />
        ) : (
          <AdminPanel onElectionUpdated={() => void fetchElection(false)} />
        )}
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-[#E2E6E2] bg-white mt-12">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-[#52605A]">
          <p>
            {election?.settings.judul || 'Pemilihan Ketua RT'} · {election?.settings.periode || '2026–2029'}
          </p>
          <div className="flex items-center gap-5">
            <button type="button" onClick={() => setView('results')} className="hover:text-[#17231E]">
              Hasil Polling Publik
            </button>
            <button type="button" onClick={() => setView('guide')} className="hover:text-[#17231E]">
              Panduan Google Sheets & Drive
            </button>
            <button type="button" onClick={() => setView('admin')} className="hover:text-[#17231E]">
              Panel Admin
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
