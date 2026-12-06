import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import type { AdminAuditVote, CandidateTally, ElectionSettings } from '../types/election';

function formatDateTimeId(ms: number): string {
  if (!ms) return '-';
  return new Intl.DateTimeFormat('id-ID', {
    dateStyle: 'medium',
    timeStyle: 'medium',
  }).format(new Date(ms));
}

export function exportElectionXls(
  settings: ElectionSettings,
  tally: CandidateTally[],
  totalSuara: number,
  votes: AdminAuditVote[]
): void {
  const wb = XLSX.utils.book_new();

  // Sheet 1: Rekapitulasi Perolehan Suara
  const summaryRows: (string | number)[][] = [
    ['LAPORAN HASIL PEMILIHAN KETUA RT'],
    ['Judul Pemilihan', settings.judul],
    ['Wilayah', settings.rt_rw],
    ['Periode', settings.periode],
    ['Tanggal Cetak', formatDateTimeId(Date.now())],
    ['Total Suara Masuk', totalSuara],
    [],
    ['No. Urut', 'Nama Kandidat', 'Jumlah Suara', 'Persentase (%)'],
    ...tally.map((item) => [
      item.nomor_urut,
      item.nama,
      item.jumlah_suara,
      `${item.persentase}%`,
    ]),
  ];
  const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
  wsSummary['!cols'] = [{ wch: 16 }, { wch: 36 }, { wch: 18 }, { wch: 18 }];
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Rekapitulasi');

  // Sheet 2: Daftar Pemilih (Audit Log)
  const voterRows: (string | number)[][] = [
    ['No', 'ID Suara', 'Nama Pemilih', 'Blok', 'Nomor Rumah', 'Kandidat Dipilih', 'Waktu Memilih', 'Status'],
    ...votes.map((v, idx) => [
      idx + 1,
      v.vote_id,
      v.nama_pemilih,
      v.blok_rumah,
      v.nomor_rumah,
      v.kandidat_nama,
      formatDateTimeId(v.voted_at_ms),
      v.is_locked ? 'Terkunci Permanen' : 'Masa Ubah 5 Menit',
    ]),
  ];
  const wsVoters = XLSX.utils.aoa_to_sheet(voterRows);
  wsVoters['!cols'] = [
    { wch: 6 },
    { wch: 14 },
    { wch: 26 },
    { wch: 10 },
    { wch: 14 },
    { wch: 28 },
    { wch: 24 },
    { wch: 20 },
  ];
  XLSX.utils.book_append_sheet(wb, wsVoters, 'Daftar Pemilih');

  // Generate genuine BIFF8 Excel 97-2003 .xls binary
  const biff8Data = XLSX.write(wb, { bookType: 'biff8', type: 'array' }) as Uint8Array;
  const blob = new Blob([new Uint8Array(biff8Data)], { type: 'application/vnd.ms-excel' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const safeSlug = settings.rt_rw.replace(/[^a-zA-Z0-9]+/g, '_').toLowerCase();
  link.href = url;
  link.download = `laporan_pemilihan_${safeSlug || 'rt'}.xls`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportElectionPdf(
  settings: ElectionSettings,
  tally: CandidateTally[],
  totalSuara: number,
  votes: AdminAuditVote[]
): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(23, 35, 30);
  doc.text('BERITA ACARA & REKAPITULASI HASIL PEMILIHAN', 14, 18);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(82, 96, 90);
  doc.text(`${settings.judul} · ${settings.subjudul}`, 14, 24);
  doc.text(`Wilayah: ${settings.rt_rw}   |   Periode: ${settings.periode}   |   Total Suara: ${totalSuara}`, 14, 30);
  doc.text(`Dicetak pada: ${formatDateTimeId(Date.now())}`, 14, 35);

  doc.setDrawColor(210, 216, 212);
  doc.line(14, 38, 196, 38);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(23, 35, 30);
  doc.text('1. Rekapitulasi Perolehan Suara Kandidat', 14, 46);

  autoTable(doc, {
    startY: 49,
    head: [['No. Urut', 'Nama Kandidat', 'Jumlah Suara', 'Persentase']],
    body: tally.map((item) => [
      String(item.nomor_urut).padStart(2, '0'),
      item.nama,
      String(item.jumlah_suara),
      `${item.persentase}%`,
    ]),
    theme: 'grid',
    headStyles: { fillColor: [15, 118, 110], textColor: 255, fontStyle: 'bold' },
    styles: { fontSize: 9.5, cellPadding: 3 },
    columnStyles: {
      0: { halign: 'center', cellWidth: 22 },
      2: { halign: 'right', cellWidth: 32 },
      3: { halign: 'right', cellWidth: 28 },
    },
  });

  const afterFirstTableY = (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 90;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(23, 35, 30);
  doc.text('2. Daftar Pemilih Tercatat (Audit Log)', 14, afterFirstTableY + 10);

  autoTable(doc, {
    startY: afterFirstTableY + 13,
    head: [['No', 'Nama Pemilih', 'Blok / No.', 'Pilihan Kandidat', 'Waktu Memilih', 'Status']],
    body:
      votes.length > 0
        ? votes.map((v, idx) => [
            String(idx + 1),
            v.nama_pemilih,
            `${v.blok_rumah} / ${v.nomor_rumah}`,
            v.kandidat_nama,
            formatDateTimeId(v.voted_at_ms),
            v.is_locked ? 'Terkunci' : 'Masa Edit',
          ])
        : [['-', 'Belum ada suara tercatat', '-', '-', '-', '-']],
    theme: 'grid',
    headStyles: { fillColor: [23, 35, 30], textColor: 255, fontStyle: 'bold' },
    styles: { fontSize: 8.5, cellPadding: 2.5 },
    columnStyles: {
      0: { halign: 'center', cellWidth: 10 },
      2: { cellWidth: 24 },
      5: { cellWidth: 24 },
    },
  });

  const safeSlug = settings.rt_rw.replace(/[^a-zA-Z0-9]+/g, '_').toLowerCase();
  doc.save(`laporan_pemilihan_${safeSlug || 'rt'}.pdf`);
}
