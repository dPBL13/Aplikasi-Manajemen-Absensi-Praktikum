import type {
  FineFinanceEntry,
  FineFinancePeriod,
  FineInvoice,
  FineSummary,
  FineSummaryProvider,
  Laboratory,
} from '@/types/domain';
import {
  billingService,
  getCachedInvoicesSnapshot,
  subscribeFineInvoices,
} from './billing';
import type {
  FineFinanceFilter,
  FineSummaryProvider as Sprint4FineSummaryProvider,
  FineSummaryResult,
} from './contracts/sprint4-contracts';
import { laboratoryService } from './laboratory';

/**
 * FINE SUMMARY PROVIDER (YG-02, SRS-09, SRS-12).
 *
 * Menyediakan ringkasan keuangan denda keterlambatan untuk Dashboard Aslab
 * dengan filter Hari, Minggu, dan Bulan (serta Semua).
 */

const PERIOD_MAX_AGE_DAYS: Record<FineFinancePeriod, number> = {
  day: 1,
  week: 7,
  month: 30,
};

const FILTER_TO_PERIOD: Record<FineFinanceFilter, FineFinancePeriod | 'all'> = {
  hari: 'day',
  minggu: 'week',
  bulan: 'month',
  semua: 'all',
};

function resolveLaboratoryName(invoice: FineInvoice, labs: Laboratory[]): string {
  if (invoice.laboratoryName?.trim()) return invoice.laboratoryName;
  if (invoice.laboratoryId) {
    const matched = labs.find((l) => l.id === invoice.laboratoryId);
    if (matched) return matched.code || matched.name;
  }
  return invoice.classGroup || 'Lab Praktikum';
}

function isWithinDays(dateIso: string, maxAgeDays: number, nowMs: number): boolean {
  const timeMs = Date.parse(dateIso);
  if (!Number.isFinite(timeMs)) return false;
  const cutoffMs = nowMs - maxAgeDays * 24 * 3600 * 1000;
  return timeMs >= cutoffMs && timeMs <= nowMs + 60_000;
}

/**
 * Fungsi murni agregasi riwayat keuangan denda (mudah diuji tanpa Firestore).
 */
export function summarizeFinesByPeriod(
  invoices: FineInvoice[],
  period: FineFinancePeriod,
  labs: Laboratory[] = [],
  referenceDate: Date = new Date(),
): FineSummary {
  const nowMs = referenceDate.getTime();
  const maxAgeDays = PERIOD_MAX_AGE_DAYS[period];

  const filtered = invoices.filter((inv) => {
    const effectiveIso = inv.status === 'paid' && inv.paidAt ? inv.paidAt : inv.createdAt;
    return isWithinDays(effectiveIso, maxAgeDays, nowMs);
  });

  let totalCollected = 0;
  let totalPending = 0;

  const entries: FineFinanceEntry[] = filtered.map((inv) => {
    const isPaid = inv.status === 'paid';
    if (isPaid) {
      totalCollected += inv.amount;
    } else {
      totalPending += inv.amount;
    }

    return {
      id: inv.id,
      studentName: inv.praktikanName,
      nim: inv.nim,
      courseName: inv.courseName,
      laboratoryName: resolveLaboratoryName(inv, labs),
      amount: inv.amount,
      status: isPaid ? 'paid' : 'pending',
      dateIso: isPaid && inv.paidAt ? inv.paidAt : inv.createdAt,
    };
  });

  return {
    period,
    totalCollected,
    totalPending,
    transactionCount: entries.length,
    entries,
  };
}

/**
 * Fungsi murni agregasi untuk kontrak `sprint4-contracts.ts` (filter Bahasa Indonesia).
 */
export function summarizeFinesForFilter(
  invoices: FineInvoice[],
  filter: FineFinanceFilter,
  referenceDate: Date = new Date(),
): FineSummaryResult {
  const mappedPeriod = FILTER_TO_PERIOD[filter];
  const nowMs = referenceDate.getTime();

  const filtered =
    mappedPeriod === 'all'
      ? [...invoices]
      : invoices.filter((inv) => {
          const effectiveIso = inv.status === 'paid' && inv.paidAt ? inv.paidAt : inv.createdAt;
          return isWithinDays(effectiveIso, PERIOD_MAX_AGE_DAYS[mappedPeriod], nowMs);
        });

  let totalPaidAmount = 0;
  let totalPendingAmount = 0;
  let paidCount = 0;
  let unpaidOrPendingCount = 0;

  for (const inv of filtered) {
    if (inv.status === 'paid') {
      totalPaidAmount += inv.amount;
      paidCount += 1;
    } else {
      totalPendingAmount += inv.amount;
      unpaidOrPendingCount += 1;
    }
  }

  return {
    totalPaidAmount,
    totalPendingAmount,
    totalInvoicesCount: filtered.length,
    paidCount,
    unpaidOrPendingCount,
    invoices: filtered,
  };
}

/**
 * Implementasi `FineSummaryProvider` sesuai kontrak `src/types/domain.ts`
 * (kompatibel langsung dengan `FineFinanceCard` milik modul Aslab).
 */
export const fineSummaryProvider: FineSummaryProvider = {
  async getLabFineHistory(period: FineFinancePeriod): Promise<FineSummary> {
    const invoices = await billingService.getAllInvoices();
    const labs = laboratoryService.getLaboratories();
    return summarizeFinesByPeriod(invoices, period, labs);
  },
};

/**
 * Implementasi `FineSummaryProvider` sinkron sesuai `src/services/contracts/sprint4-contracts.ts`.
 */
export const fineSummaryContractProvider: Sprint4FineSummaryProvider = {
  getLabFineHistory(filter: FineFinanceFilter, referenceDate?: Date): FineSummaryResult {
    return summarizeFinesForFilter(getCachedInvoicesSnapshot(), filter, referenceDate);
  },
  subscribe(listener: () => void): () => void {
    return subscribeFineInvoices(listener);
  },
};
