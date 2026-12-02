import type {
  AttendanceStatus,
  FineInvoice,
  Laboratory,
  PracticumSession,
  SessionParticipant,
} from '@/types/domain';
import type { MutationResult } from '../types';

/**
 * KONTRAK ANTAR-DOMAIN SPRINT 4 (Fase 1 Contract Freeze).
 * Seluruh interaksi lintas-domain (Lila, Hafidh, Yoga) melewati interface ini.
 */

export interface LabPolicy {
  laboratoryId?: string;
  laboratoryName?: string;
  gracePeriodMinutes: number;
  fineAmount: number;
}

export interface LabPolicyProvider {
  getSessionPolicy(session: Pick<PracticumSession, 'laboratoryId' | 'room' | 'gracePeriodMinutes' | 'fineAmount'>): LabPolicy;
  getLabPolicy(laboratoryId?: string): LabPolicy;
}

export interface LatenessEvaluationInput {
  session: Pick<PracticumSession, 'id' | 'dateLabel' | 'startTime' | 'openedAt' | 'openedAtIso' | 'gracePeriodMinutes'>;
  checkInTime?: Date;
  gracePeriodMinutes: number;
}

export interface LatenessEvaluationResult {
  status: Extract<AttendanceStatus, 'tepat-waktu' | 'terlambat'>;
  isLate: boolean;
  lateMinutes: number;
  gracePeriodMinutes: number;
  deadlineTimeLabel: string;
  remainingSeconds: number;
}

export interface LatenessEvaluator {
  evaluateCheckInLateness(input: LatenessEvaluationInput): LatenessEvaluationResult;
}

export interface CreateFineInvoiceInput {
  praktikanUid?: string;
  praktikanId: string;
  praktikanName: string;
  nim: string;
  sessionId: string;
  classId: string;
  laboratoryId?: string;
  courseName: string;
  classGroup: string;
  sessionDateLabel: string;
  attendanceId: string;
  checkInAt: string;
  lateMinutes: number;
  gracePeriodMinutes: number;
  amount: number;
  attendanceStatus?: AttendanceStatus;
}

export interface CreateFineInvoiceResult {
  ok: boolean;
  invoiceId: string;
  created: boolean;
  invoice?: FineInvoice;
  reason?: string;
}

export interface BillingService {
  createFineInvoice(input: CreateFineInvoiceInput): Promise<CreateFineInvoiceResult>;
  getInvoicesByNim(nim: string): Promise<FineInvoice[]>;
  getAllInvoices(): Promise<FineInvoice[]>;
}

export type FineFinanceFilter = 'hari' | 'minggu' | 'bulan' | 'semua';

export interface FineSummaryResult {
  totalPaidAmount: number;
  totalPendingAmount: number;
  totalInvoicesCount: number;
  paidCount: number;
  unpaidOrPendingCount: number;
  invoices: FineInvoice[];
}

export interface FineSummaryProvider {
  getLabFineHistory(filter: FineFinanceFilter, referenceDate?: Date): FineSummaryResult;
  subscribe(listener: () => void): () => void;
}

export interface SessionRealtimeService {
  openSession(sessionId: string): Promise<MutationResult>;
  closeSession(sessionId: string, note?: string): Promise<MutationResult>;
  subscribeSession(sessionId: string, onUpdate: (session: PracticumSession | undefined) => void): () => void;
  getParticipantStatus(participant: SessionParticipant | undefined): AttendanceStatus;
}

export type { Laboratory };
