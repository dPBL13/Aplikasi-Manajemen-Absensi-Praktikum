import { useMemo } from 'react';

import { useAppData } from '@/services';
import { sessionBelongsToLab } from '@/services/lab-activity-selectors';
import { useLabMembers } from '@/services/lab-roster';
import { useLaboratories } from '@/services/laboratory';
import type { Laboratory, PracticumSession } from '@/types/domain';

/**
 * ASLAB DASHBOARD SELECTOR & SERVICE (LL-07, SRS-08).
 *
 * Mengagregasi data laboratorium, anggota lab, serta sesi/jadwal praktikum
 * dari Firebase/AppData untuk Dashboard Keberlangsungan Laboratorium Aslab.
 */

export type LabActivityState = 'berlangsung' | 'terjadwal' | 'kosong';

export interface LabStatusOverview {
  lab: Laboratory;
  state: LabActivityState;
  praktikanCount: number;
  asprakCount: number;
  activeSession?: PracticumSession;
  upcomingCount: number;
  completedCount: number;
}

export interface AslabDashboardSnapshot {
  totalLabs: number;
  totalPraktikan: number;
  totalAsprak: number;
  activeLabsCount: number;
  labStatuses: LabStatusOverview[];
  activeSessions: PracticumSession[];
  upcomingSessions: PracticumSession[];
  recentCompletedSessions: PracticumSession[];
}

export function buildAslabDashboard(
  labs: Laboratory[],
  sessions: PracticumSession[],
  praktikanMembersCountByLab: Map<string, number>,
  asprakMembersCountByLab: Map<string, number>,
): AslabDashboardSnapshot {
  const labStatuses: LabStatusOverview[] = labs.map((lab) => {
    const labSessions = sessions.filter((s) => sessionBelongsToLab(s, lab));
    const activeSession = labSessions.find((s) => s.status === 'berlangsung');
    const upcomingCount = labSessions.filter((s) => s.status === 'belum-dibuka').length;
    const completedCount = labSessions.filter((s) => s.status === 'selesai').length;

    const state: LabActivityState = activeSession
      ? 'berlangsung'
      : upcomingCount > 0
        ? 'terjadwal'
        : 'kosong';

    return {
      lab,
      state,
      praktikanCount: praktikanMembersCountByLab.get(lab.id) ?? 0,
      asprakCount: asprakMembersCountByLab.get(lab.id) ?? 0,
      activeSession,
      upcomingCount,
      completedCount,
    };
  });

  const activeSessions = sessions.filter((s) => s.status === 'berlangsung');
  const upcomingSessions = sessions.filter((s) => s.status === 'belum-dibuka');
  const recentCompletedSessions = sessions.filter((s) => s.status === 'selesai').slice(0, 6);

  let totalPraktikan = 0;
  let totalAsprak = 0;
  praktikanMembersCountByLab.forEach((v) => {
    totalPraktikan += v;
  });
  asprakMembersCountByLab.forEach((v) => {
    totalAsprak += v;
  });

  return {
    totalLabs: labs.length,
    totalPraktikan,
    totalAsprak,
    activeLabsCount: activeSessions.length,
    labStatuses,
    activeSessions,
    upcomingSessions,
    recentCompletedSessions,
  };
}

export function useAslabDashboard(): AslabDashboardSnapshot {
  const labs = useLaboratories();
  const { sessions } = useAppData();
  const members = useLabMembers();

  return useMemo(() => {
    const praktikanMap = new Map<string, number>();
    const asprakMap = new Map<string, number>();

    for (const m of members) {
      if (m.role === 'praktikan') {
        praktikanMap.set(m.laboratoryId, (praktikanMap.get(m.laboratoryId) ?? 0) + 1);
      } else {
        asprakMap.set(m.laboratoryId, (asprakMap.get(m.laboratoryId) ?? 0) + 1);
      }
    }

    return buildAslabDashboard(labs, sessions, praktikanMap, asprakMap);
  }, [labs, sessions, members]);
}
