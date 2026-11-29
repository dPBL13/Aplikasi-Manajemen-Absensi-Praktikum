import type {
  FineFinanceEntry,
  FineFinancePeriod,
  FineSummary,
  FineSummaryProvider,
} from '@/types/domain';

/**
 * STUB LOKAL FINESUMMARYPROVIDER (LL-08, SRS-09, §2.2 Jobdesc).
 *
 * Digunakan oleh Dashboard Aslab selama modul tagihan/Midtrans (Yoga / YG)
 * diselesaikan paralel. Tinggal swap implementasi ke `src/services/fine-summary.ts`
 * ketika modul YG siap.
 */

function hoursAgoIso(hours: number): string {
  return new Date(Date.now() - hours * 3600 * 1000).toISOString();
}

function daysAgoIso(days: number): string {
  return new Date(Date.now() - days * 24 * 3600 * 1000).toISOString();
}

export const SEED_FINE_FINANCE_ENTRIES: FineFinanceEntry[] = [
  {
    id: 'fin-1',
    studentName: 'Andi Pratama',
    nim: '24060122120001',
    courseName: 'Praktikum Pemrograman Mobile',
    laboratoryName: 'LAB-RPL',
    amount: 10000,
    status: 'paid',
    dateIso: hoursAgoIso(3),
  },
  {
    id: 'fin-2',
    studentName: 'Budi Santoso',
    nim: '24060122130010',
    courseName: 'Praktikum Jaringan Komputer',
    laboratoryName: 'LAB-JARKOM',
    amount: 15000,
    status: 'pending',
    dateIso: hoursAgoIso(6),
  },
  {
    id: 'fin-3',
    studentName: 'Siti Rahmawati',
    nim: '24060122120002',
    courseName: 'Praktikum Pemrograman Mobile',
    laboratoryName: 'LAB-RPL',
    amount: 10000,
    status: 'paid',
    dateIso: daysAgoIso(3),
  },
  {
    id: 'fin-4',
    studentName: 'Dimas Wijaya',
    nim: '24060122140015',
    courseName: 'Praktikum Basis Data',
    laboratoryName: 'LAB-BASDAT',
    amount: 10000,
    status: 'paid',
    dateIso: daysAgoIso(5),
  },
  {
    id: 'fin-5',
    studentName: 'Nadia Kusuma',
    nim: '24060122140021',
    courseName: 'Praktikum Sistem Cerdas',
    laboratoryName: 'LAB-AI',
    amount: 20000,
    status: 'paid',
    dateIso: daysAgoIso(18),
  },
  {
    id: 'fin-6',
    studentName: 'Rafi Akbar',
    nim: '24060122120033',
    courseName: 'Praktikum Jaringan Komputer',
    laboratoryName: 'LAB-JARKOM',
    amount: 10000,
    status: 'pending',
    dateIso: daysAgoIso(24),
  },
];

export function filterFineEntriesByPeriod(
  entries: FineFinanceEntry[],
  period: FineFinancePeriod,
  nowMs: number = Date.now(),
): FineSummary {
  const maxAgeDays = period === 'day' ? 1 : period === 'week' ? 7 : 30;
  const cutoffMs = nowMs - maxAgeDays * 24 * 3600 * 1000;

  const filtered = entries.filter((e) => {
    const t = Date.parse(e.dateIso);
    return Number.isFinite(t) && t >= cutoffMs;
  });

  let totalCollected = 0;
  let totalPending = 0;
  for (const item of filtered) {
    if (item.status === 'paid') totalCollected += item.amount;
    else totalPending += item.amount;
  }

  return {
    period,
    totalCollected,
    totalPending,
    transactionCount: filtered.length,
    entries: filtered,
  };
}

export const fineSummaryStub: FineSummaryProvider = {
  async getLabFineHistory(period: FineFinancePeriod): Promise<FineSummary> {
    return filterFineEntriesByPeriod(SEED_FINE_FINANCE_ENTRIES, period);
  },
};
