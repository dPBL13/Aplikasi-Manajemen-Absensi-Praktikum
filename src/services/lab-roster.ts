import {
  collection,
  doc,
  onSnapshot,
  writeBatch,
} from '@react-native-firebase/firestore';
import { useSyncExternalStore } from 'react';

import { firebaseAuth, firestore } from './firebase/config';
import { laboratoryService } from './laboratory';
import type { MutationResult } from './types';
import type { LabMember, LabMemberRole, LabTransferLog } from '@/types/domain';

/**
 * LAB ROSTER & TRANSFER SERVICE (LL-05, LL-06, SRS-05, SRS-07).
 *
 * Mengelola keanggotaan praktikan & asprak pada setiap laboratorium (`lab_members`)
 * serta riwayat perpindahan antar-lab (`lab_transfers`) tanpa mengubah jadwal sesi.
 */

export interface BulkMemberRowInput {
  name: string;
  nim: string;
  email?: string;
  courseName?: string;
}

const SEED_MEMBERS: LabMember[] = [
  {
    id: 'mem-prak-1',
    laboratoryId: 'lab-rpl',
    role: 'praktikan',
    name: 'Andi Pratama',
    nim: '24060122120001',
    email: 'andi@students.undip.ac.id',
    courseName: 'Praktikum Pemrograman Mobile',
    joinedAt: '2026-10-01T08:00:00.000Z',
  },
  {
    id: 'mem-prak-2',
    laboratoryId: 'lab-rpl',
    role: 'praktikan',
    name: 'Siti Rahmawati',
    nim: '24060122120002',
    email: 'siti@students.undip.ac.id',
    courseName: 'Praktikum Pemrograman Mobile',
    joinedAt: '2026-10-01T08:05:00.000Z',
  },
  {
    id: 'mem-prak-3',
    laboratoryId: 'lab-jarkom',
    role: 'praktikan',
    name: 'Budi Santoso',
    nim: '24060122130010',
    email: 'budi@students.undip.ac.id',
    courseName: 'Praktikum Jaringan Komputer',
    joinedAt: '2026-10-02T09:00:00.000Z',
  },
  {
    id: 'mem-asprak-1',
    laboratoryId: 'lab-rpl',
    role: 'asprak',
    name: 'Hafidh Fikri',
    nim: '24060121120011',
    email: 'hafidh@students.undip.ac.id',
    courseName: 'Praktikum Pemrograman Mobile',
    joinedAt: '2026-09-25T07:30:00.000Z',
  },
  {
    id: 'mem-asprak-2',
    laboratoryId: 'lab-jarkom',
    role: 'asprak',
    name: 'Yoga Pratama',
    nim: '24060121130022',
    email: 'yoga@students.undip.ac.id',
    courseName: 'Praktikum Jaringan Komputer',
    joinedAt: '2026-09-25T07:45:00.000Z',
  },
];

let membersCache: LabMember[] = [...SEED_MEMBERS];
let transfersCache: LabTransferLog[] = [];
const listeners = new Set<() => void>();
let unsubMembers: (() => void) | null = null;
let unsubTransfers: (() => void) | null = null;

function emit() {
  listeners.forEach((l) => l());
}

function startSync() {
  if (unsubMembers) return;
  try {
    unsubMembers = onSnapshot(
      collection(firestore, 'lab_members'),
      (snap) => {
        if (!snap.empty) {
          membersCache = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<LabMember, 'id'>) }));
          emit();
        }
      },
      () => {
        // Tetap gunakan cache lokal jika Firestore belum diizinkan/offline
      },
    );
    unsubTransfers = onSnapshot(
      collection(firestore, 'lab_transfers'),
      (snap) => {
        transfersCache = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<LabTransferLog, 'id'>),
        }));
        emit();
      },
      () => {},
    );
  } catch {
    // Abaikan pada environment unit test / offline
  }
}

export function useLabMembers(roleFilter?: LabMemberRole): LabMember[] {
  const all = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      startSync();
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) {
          unsubMembers?.();
          unsubTransfers?.();
          unsubMembers = null;
          unsubTransfers = null;
        }
      };
    },
    () => membersCache,
    () => membersCache,
  );
  if (!roleFilter) return all;
  return all.filter((m) => m.role === roleFilter);
}

export function useLabTransfers(): LabTransferLog[] {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      startSync();
      return () => listeners.delete(listener);
    },
    () => transfersCache,
    () => transfersCache,
  );
}

export function validateMemberRow(row: BulkMemberRowInput): string | null {
  if (!row.name.trim()) return 'Nama anggota wajib diisi.';
  if (!row.nim.trim() || row.nim.trim().length < 5) return 'NIM wajib diisi (minimal 5 karakter).';
  return null;
}

export const labRosterService = {
  getMembers: () => membersCache,
  getTransfers: () => transfersCache,

  async bulkInsertMembers(
    laboratoryId: string,
    role: LabMemberRole,
    rows: BulkMemberRowInput[],
  ): Promise<MutationResult & { insertedCount?: number }> {
    const lab = laboratoryService.getLaboratoryById(laboratoryId);
    if (!lab) {
      return { ok: false, reason: 'Laboratorium tujuan tidak ditemukan.' };
    }
    if (rows.length === 0) {
      return { ok: false, reason: 'Tidak ada baris data yang disetujui untuk disimpan.' };
    }

    for (let i = 0; i < rows.length; i += 1) {
      const err = validateMemberRow(rows[i]);
      if (err) return { ok: false, reason: `Baris ${i + 1}: ${err}` };
    }

    const existingNims = new Set(
      membersCache
        .filter((m) => m.laboratoryId === laboratoryId && m.role === role)
        .map((m) => m.nim.trim().toLowerCase()),
    );

    const newMembers: LabMember[] = [];
    const now = new Date().toISOString();

    for (const row of rows) {
      const normalizedNim = row.nim.trim().toLowerCase();
      if (existingNims.has(normalizedNim)) {
        return {
          ok: false,
          reason: `NIM ${row.nim.trim()} sudah terdaftar sebagai ${role} di ${lab.code}.`,
        };
      }
      existingNims.add(normalizedNim);
      newMembers.push({
        id: `mem-${role}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        laboratoryId,
        role,
        name: row.name.trim(),
        nim: row.nim.trim(),
        email: row.email?.trim() || undefined,
        courseName: row.courseName?.trim() || lab.courseName,
        joinedAt: now,
      });
    }

    if (firebaseAuth.currentUser) {
      try {
        const batch = writeBatch(firestore);
        for (const member of newMembers) {
          const { id, ...payload } = member;
          batch.set(doc(firestore, 'lab_members', id), {
            ...payload,
            email: payload.email ?? null,
            courseName: payload.courseName ?? null,
          });
        }
        await batch.commit();
      } catch (error) {
        console.warn('[lab-roster] Batch Firestore gagal:', error);
        return {
          ok: false,
          reason: 'Gagal menyimpan data anggota ke database Firestore. Periksa koneksi atau izin akun.',
        };
      }
    }

    membersCache = [...membersCache, ...newMembers];
    emit();
    return { ok: true, insertedCount: newMembers.length };
  },

  /**
   * Memindahkan praktikan/asprak antar-lab TANPA memodifikasi jadwal praktikum (SRS-07).
   */
  async transferMember(memberId: string, toLabId: string): Promise<MutationResult> {
    const member = membersCache.find((m) => m.id === memberId);
    if (!member) return { ok: false, reason: 'Data anggota tidak ditemukan.' };

    const targetLab = laboratoryService.getLaboratoryById(toLabId);
    if (!targetLab) return { ok: false, reason: 'Laboratorium tujuan tidak ditemukan.' };

    if (member.laboratoryId === toLabId) {
      return { ok: false, reason: 'Anggota sudah berada di laboratorium tersebut.' };
    }

    const duplicateInTarget = membersCache.some(
      (m) =>
        m.id !== member.id &&
        m.laboratoryId === toLabId &&
        m.role === member.role &&
        m.nim.trim().toLowerCase() === member.nim.trim().toLowerCase(),
    );
    if (duplicateInTarget) {
      return {
        ok: false,
        reason: `NIM ${member.nim} sudah terdaftar di ${targetLab.code}.`,
      };
    }

    const logEntry: LabTransferLog = {
      id: `trf-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      memberId: member.id,
      memberName: member.name,
      nim: member.nim,
      role: member.role,
      fromLabId: member.laboratoryId,
      toLabId,
      transferredAt: new Date().toISOString(),
      transferredBy: firebaseAuth.currentUser?.uid ?? 'aslab-local',
    };

    if (firebaseAuth.currentUser) {
      try {
        const batch = writeBatch(firestore);
        batch.update(doc(firestore, 'lab_members', member.id), { laboratoryId: toLabId });
        const { id, ...logPayload } = logEntry;
        batch.set(doc(firestore, 'lab_transfers', id), logPayload);
        await batch.commit();
      } catch (error) {
        console.warn('[lab-roster] Gagal sinkronisasi transfer ke Firestore:', error);
      }
    }

    membersCache = membersCache.map((m) =>
      m.id === member.id ? { ...m, laboratoryId: toLabId } : m,
    );
    transfersCache = [logEntry, ...transfersCache];
    emit();

    return { ok: true };
  },
};
