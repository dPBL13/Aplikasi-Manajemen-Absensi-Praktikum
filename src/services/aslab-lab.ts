import { doc, setDoc, updateDoc, writeBatch } from '@react-native-firebase/firestore';
import { useSyncExternalStore } from 'react';

import { firebaseAuth, firestore } from './firebase/config';
import {
  LAB_RADIUS_DEFAULT,
  laboratoryService,
  validateLaboratoryInput,
  type LaboratoryInput,
} from './laboratory';
import type { MutationResult } from './types';
import type { LabPolicy, LabPolicyProvider, Laboratory } from '@/types/domain';

/**
 * ASLAB LAB SERVICE & POLICY PROVIDER (LL-02, SRS-02, SRS-04).
 *
 * Menyediakan:
 * - Pengaturan kebijakan presensi per lab (radius, gracePeriodMinutes, fineAmount, courseName).
 * - Kontrak `LabPolicyProvider.getSessionPolicy()` untuk dikonsumsi modul Hafidh (HF).
 * - Batch insert laboratorium sekaligus berdasarkan satu mata kuliah (`bulkCreateLaboratories`).
 */

export const DEFAULT_GRACE_PERIOD_MINUTES = 15;
export const DEFAULT_FINE_AMOUNT_IDR = 10000;

export interface AslabLabPolicyInput {
  courseName?: string;
  gracePeriodMinutes: number;
  fineAmount: number;
}

export interface BulkLabRowInput extends LaboratoryInput {
  courseName?: string;
  gracePeriodMinutes?: number;
  fineAmount?: number;
}

type PolicyOverride = {
  courseName?: string;
  gracePeriodMinutes: number;
  fineAmount: number;
};

const policyOverrides = new Map<string, PolicyOverride>();
const policyListeners = new Set<() => void>();
let policyVersion = 0;

function emitPolicyChange() {
  policyVersion += 1;
  policyListeners.forEach((l) => l());
}

export function validateLabPolicyInput(input: AslabLabPolicyInput): string | null {
  if (!Number.isInteger(input.gracePeriodMinutes) || input.gracePeriodMinutes < 0 || input.gracePeriodMinutes > 120) {
    return 'Batas toleransi keterlambatan harus antara 0 dan 120 menit.';
  }
  if (!Number.isFinite(input.fineAmount) || input.fineAmount < 0 || input.fineAmount > 500000) {
    return 'Nominal denda harus antara Rp0 dan Rp500.000.';
  }
  return null;
}

export function getLabPolicySnapshot(lab: Laboratory): PolicyOverride {
  const override = policyOverrides.get(lab.id);
  return {
    courseName: override?.courseName ?? lab.courseName,
    gracePeriodMinutes:
      override?.gracePeriodMinutes ?? lab.gracePeriodMinutes ?? DEFAULT_GRACE_PERIOD_MINUTES,
    fineAmount: override?.fineAmount ?? lab.fineAmount ?? DEFAULT_FINE_AMOUNT_IDR,
  };
}

export function useLabPolicy(labId: string | undefined): PolicyOverride {
  useSyncExternalStore(
    (listener) => {
      policyListeners.add(listener);
      return () => policyListeners.delete(listener);
    },
    () => policyVersion,
    () => policyVersion,
  );

  const lab = labId ? laboratoryService.getLaboratoryById(labId) : undefined;
  if (!lab) {
    return {
      gracePeriodMinutes: DEFAULT_GRACE_PERIOD_MINUTES,
      fineAmount: DEFAULT_FINE_AMOUNT_IDR,
    };
  }
  return getLabPolicySnapshot(lab);
}

/** Kontrak LabPolicyProvider untuk Hafidh (HF-03 / HF-06). */
export const labPolicyProvider: LabPolicyProvider = {
  async getSessionPolicy(laboratoryId?: string, roomName?: string): Promise<LabPolicy> {
    const labs = laboratoryService.getLaboratories();
    const matched =
      (laboratoryId ? labs.find((l) => l.id === laboratoryId) : undefined) ??
      (roomName
        ? labs.find((l) => l.name.toLowerCase() === roomName.trim().toLowerCase() || l.code.toLowerCase() === roomName.trim().toLowerCase())
        : undefined);

    if (!matched) {
      return {
        laboratoryId: laboratoryId ?? 'default',
        gracePeriodMinutes: DEFAULT_GRACE_PERIOD_MINUTES,
        fineAmount: DEFAULT_FINE_AMOUNT_IDR,
        radius: LAB_RADIUS_DEFAULT,
      };
    }

    const policy = getLabPolicySnapshot(matched);
    return {
      laboratoryId: matched.id,
      gracePeriodMinutes: policy.gracePeriodMinutes,
      fineAmount: policy.fineAmount,
      radius: matched.radius,
    };
  },
};

export const aslabLabService = {
  async updateLabWithPolicy(
    id: string,
    labInput: LaboratoryInput,
    policyInput: AslabLabPolicyInput,
  ): Promise<MutationResult> {
    const policyErr = validateLabPolicyInput(policyInput);
    if (policyErr) return { ok: false, reason: policyErr };

    const baseResult = await laboratoryService.updateLaboratory(id, labInput);
    if (!baseResult.ok) return baseResult;

    const normalizedCourse = policyInput.courseName?.trim() || undefined;
    policyOverrides.set(id, {
      courseName: normalizedCourse,
      gracePeriodMinutes: policyInput.gracePeriodMinutes,
      fineAmount: policyInput.fineAmount,
    });
    emitPolicyChange();

    if (firebaseAuth.currentUser) {
      try {
        await updateDoc(doc(firestore, 'laboratories', id), {
          courseName: normalizedCourse ?? null,
          gracePeriodMinutes: policyInput.gracePeriodMinutes,
          fineAmount: policyInput.fineAmount,
        });
      } catch (error) {
        console.warn('[aslab-lab] Gagal menyimpan policy ke Firestore (tersimpan lokal):', error);
      }
    }

    return { ok: true };
  },

  async bulkCreateLaboratories(
    courseName: string,
    rows: BulkLabRowInput[],
  ): Promise<MutationResult & { createdCount?: number }> {
    const cleanCourse = courseName.trim();
    if (!cleanCourse) {
      return { ok: false, reason: 'Nama mata kuliah wajib diisi untuk bulk insert laboratorium.' };
    }
    if (rows.length === 0) {
      return { ok: false, reason: 'Tidak ada baris laboratorium yang disetujui untuk disimpan.' };
    }

    for (let i = 0; i < rows.length; i += 1) {
      const errs = validateLaboratoryInput(rows[i]);
      const first = Object.values(errs).find((m) => m.length > 0);
      if (first) {
        return { ok: false, reason: `Baris ${i + 1}: ${first}` };
      }
    }

    const now = new Date().toISOString();
    const uid = firebaseAuth.currentUser?.uid ?? 'aslab-local';
    let createdCount = 0;

    if (firebaseAuth.currentUser) {
      try {
        const batch = writeBatch(firestore);
        for (const row of rows) {
          const id = `lab-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
          const grace = row.gracePeriodMinutes ?? DEFAULT_GRACE_PERIOD_MINUTES;
          const fine = row.fineAmount ?? DEFAULT_FINE_AMOUNT_IDR;
          batch.set(doc(firestore, 'laboratories', id), {
            name: row.name.trim(),
            code: row.code.trim().toUpperCase(),
            building: row.building.trim(),
            latitude: row.latitude,
            longitude: row.longitude,
            radius: Math.round(row.radius),
            courseName: row.courseName?.trim() || cleanCourse,
            gracePeriodMinutes: grace,
            fineAmount: fine,
            capacity: row.capacity ?? null,
            description: row.description?.trim() || null,
            updatedAt: now,
            updatedBy: uid,
          });
          policyOverrides.set(id, {
            courseName: row.courseName?.trim() || cleanCourse,
            gracePeriodMinutes: grace,
            fineAmount: fine,
          });
          createdCount += 1;
        }
        await batch.commit();
        emitPolicyChange();
        return { ok: true, createdCount };
      } catch (error) {
        console.warn('[aslab-lab] Batch Firestore gagal, fallback ke service per-item:', error);
      }
    }

    // Fallback: create sequentially via laboratoryService
    createdCount = 0;
    for (const row of rows) {
      const res = await laboratoryService.createLaboratory(row);
      if (!res.ok) {
        return { ok: false, reason: res.reason };
      }
      if (res.id) {
        const grace = row.gracePeriodMinutes ?? DEFAULT_GRACE_PERIOD_MINUTES;
        const fine = row.fineAmount ?? DEFAULT_FINE_AMOUNT_IDR;
        policyOverrides.set(res.id, {
          courseName: row.courseName?.trim() || cleanCourse,
          gracePeriodMinutes: grace,
          fineAmount: fine,
        });
        if (firebaseAuth.currentUser) {
          void setDoc(
            doc(firestore, 'laboratories', res.id),
            {
              courseName: row.courseName?.trim() || cleanCourse,
              gracePeriodMinutes: grace,
              fineAmount: fine,
            },
            { merge: true },
          );
        }
      }
      createdCount += 1;
    }

    emitPolicyChange();
    return { ok: true, createdCount };
  },
};
