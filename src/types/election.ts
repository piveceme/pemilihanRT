export interface ElectionSettings {
  judul: string;
  subjudul: string;
  rt_rw: string;
  periode: string;
  status_pemilihan: 'aktif' | 'ditutup';
  durasi_edit_detik: number;
  lokasi_tps: string;
}

export interface Candidate {
  id: string;
  nomor_urut: number;
  nama: string;
  usia: string;
  pekerjaan: string;
  visi: string;
  misi: string[];
  program_unggulan: string;
  foto_url: string;
  drive_file_id?: string;
  created_at?: string;
}

export interface CandidateTally {
  kandidat_id: string;
  nomor_urut: number;
  nama: string;
  foto_url: string;
  jumlah_suara: number;
  persentase: number;
}

export interface PublicElectionState {
  settings: ElectionSettings;
  candidates: Candidate[];
  tally: CandidateTally[];
  total_suara: number;
  server_now_ms: number;
  storage_mode: 'google_sheets' | 'local';
}

export interface VoterIdentity {
  nama: string;
  blok: string;
  nomor: string;
}

export interface VoterVoteRecord {
  vote_id: string;
  nama_pemilih: string;
  blok_rumah: string;
  nomor_rumah: string;
  kandidat_id: string;
  kandidat_nama: string;
  voted_at_ms: number;
  updated_at_ms: number;
  locked_at_ms: number;
}

export interface VoterStatusResponse {
  has_voted: boolean;
  is_locked: boolean;
  remaining_seconds: number;
  server_now_ms: number;
  vote: VoterVoteRecord | null;
}

export interface AdminAuditVote extends VoterVoteRecord {
  voter_key: string;
  is_locked: boolean;
  remaining_seconds: number;
}

export interface AdminOverviewResponse {
  settings: ElectionSettings;
  candidates: Candidate[];
  tally: CandidateTally[];
  total_suara: number;
  votes: AdminAuditVote[];
  server_now_ms: number;
  storage_mode: 'google_sheets' | 'local';
  integration: {
    gas_webapp_url: string;
    has_shared_secret: boolean;
    using_env_url: boolean;
  };
}
