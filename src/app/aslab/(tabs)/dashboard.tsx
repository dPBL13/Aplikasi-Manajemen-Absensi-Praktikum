import { StyleSheet, View } from 'react-native';

import { FineFinanceCard } from '@/components/aslab/fine-finance-card';
import { Card } from '@/components/card';
import { EmptyState } from '@/components/empty-state';
import { ScreenScroll } from '@/components/screen-scroll';
import { SessionStatusBadge } from '@/components/status-badge';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useAslabDashboard, type LabActivityState } from '@/services/aslab-dashboard';
import type { PracticumSession } from '@/types/domain';

const STATE_LABEL: Record<LabActivityState, string> = {
  berlangsung: 'Aktif Berlangsung',
  terjadwal: 'Terjadwal',
  kosong: 'Tidak Ada Sesi',
};

/**
 * Dashboard Keberlangsungan Laboratorium Aslab (LL-07, LL-08, SRS-08, SRS-09).
 */
export default function AslabDashboardScreen() {
  const theme = useTheme();
  const dashboard = useAslabDashboard();

  return (
    <ScreenScroll>
      <View style={styles.heading}>
        <ThemedText type="headlineLg" themeColor="text">
          Dashboard Keberlangsungan Lab
        </ThemedText>
        <ThemedText type="bodyMd" themeColor="textSecondary">
          Pantau jumlah lab, praktikan, jadwal aktif/mendatang, dan pemasukan denda.
        </ThemedText>
      </View>

      <View style={styles.kpiGrid}>
        <KpiCard label="Total Lab" value={String(dashboard.totalLabs)} />
        <KpiCard label="Praktikan" value={String(dashboard.totalPraktikan)} />
        <KpiCard label="Asprak" value={String(dashboard.totalAsprak)} />
        <KpiCard label="Lab Aktif" value={String(dashboard.activeLabsCount)} />
      </View>

      {/* Widget Riwayat Keuangan Denda (LL-08, SRS-09) */}
      <FineFinanceCard />

      {/* Status Kegiatan Per Laboratorium */}
      <View style={styles.section}>
        <ThemedText type="titleMd" themeColor="text">
          Status Kegiatan per Laboratorium
        </ThemedText>
        {dashboard.labStatuses.length === 0 ? (
          <EmptyState
            title="Belum ada laboratorium"
            hint="Tambahkan laboratorium melalui tab Lab atau Bulk Insert Lab."
          />
        ) : (
          dashboard.labStatuses.map((item) => {
            const isActive = item.state === 'berlangsung';
            return (
              <Card key={item.lab.id} style={styles.labCard}>
                <View style={styles.rowBetween}>
                  <View style={styles.flex1}>
                    <ThemedText type="titleMd" themeColor="onSurface">
                      {item.lab.name}
                    </ThemedText>
                    <ThemedText type="monoSm" themeColor="onSurfaceSecondary">
                      {item.lab.code} · {item.lab.building}
                    </ThemedText>
                  </View>
                  <View
                    style={[
                      styles.pill,
                      {
                        backgroundColor: isActive
                          ? theme.successBackground
                          : theme.surfaceAlt,
                      },
                    ]}>
                    <ThemedText
                      type="labelSm"
                      style={{
                        color: isActive ? theme.success : theme.onSurfaceAlt,
                      }}>
                      {STATE_LABEL[item.state]}
                    </ThemedText>
                  </View>
                </View>

                <ThemedText type="bodySm" themeColor="onSurfaceSecondary">
                  Praktikan: {item.praktikanCount} · Asprak: {item.asprakCount} · Terjadwal:{' '}
                  {item.upcomingCount} · Selesai: {item.completedCount}
                </ThemedText>

                {item.activeSession ? (
                  <View
                    style={[
                      styles.activeInfo,
                      { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
                    ]}>
                    <ThemedText type="labelLg" themeColor="onSurfaceAlt">
                      Sedang Berlangsung: {item.activeSession.courseName} (
                      {item.activeSession.classGroup})
                    </ThemedText>
                    <ThemedText type="monoSm" themeColor="onSurfaceSecondary">
                      {item.activeSession.startTime}–{item.activeSession.endTime} · Asprak:{' '}
                      {item.activeSession.asprakName}
                    </ThemedText>
                  </View>
                ) : null}
              </Card>
            );
          })
        )}
      </View>

      {/* Jadwal Sedang Berlangsung & Akan Datang */}
      <SessionSection
        title="Jadwal Sedang Berlangsung"
        sessions={dashboard.activeSessions}
        emptyText="Belum ada sesi yang sedang berlangsung saat ini."
      />

      <SessionSection
        title="Jadwal Akan Datang"
        sessions={dashboard.upcomingSessions}
        emptyText="Tidak ada jadwal mendatang."
      />

      <SessionSection
        title="Riwayat Kegiatan Lab"
        sessions={dashboard.recentCompletedSessions}
        emptyText="Belum ada riwayat sesi yang selesai."
      />
    </ScreenScroll>
  );
}

function KpiCard({ label, value }: { label: string; value: string }) {
  return (
    <Card style={styles.kpiCard}>
      <ThemedText type="headlineLg" themeColor="onSurface">
        {value}
      </ThemedText>
      <ThemedText type="labelSm" themeColor="onSurfaceSecondary">
        {label}
      </ThemedText>
    </Card>
  );
}

function SessionSection({
  title,
  sessions,
  emptyText,
}: {
  title: string;
  sessions: PracticumSession[];
  emptyText: string;
}) {
  return (
    <View style={styles.section}>
      <ThemedText type="titleMd" themeColor="text">
        {title} ({sessions.length})
      </ThemedText>
      {sessions.length === 0 ? (
        <Card>
          <ThemedText type="bodySm" themeColor="onSurfaceSecondary">
            {emptyText}
          </ThemedText>
        </Card>
      ) : (
        sessions.map((ses) => (
          <Card key={ses.id} style={styles.sessionCard}>
            <View style={styles.rowBetween}>
              <View style={styles.flex1}>
                <ThemedText type="titleMd" themeColor="onSurface">
                  {ses.courseName} ({ses.classGroup})
                </ThemedText>
                <ThemedText type="bodySm" themeColor="onSurfaceSecondary">
                  {ses.room} · {ses.dayLabel}, {ses.dateLabel}
                </ThemedText>
                <ThemedText type="monoSm" themeColor="onSurfaceSecondary">
                  {ses.startTime}–{ses.endTime} · {ses.asprakName}
                </ThemedText>
              </View>
              <SessionStatusBadge status={ses.status} />
            </View>
          </Card>
        ))
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  heading: {
    gap: Spacing.one,
  },
  kpiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  kpiCard: {
    minWidth: '46%',
    flex: 1,
    gap: 2,
  },
  section: {
    gap: Spacing.two,
  },
  labCard: {
    gap: Spacing.two,
  },
  sessionCard: {
    gap: Spacing.one,
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: Spacing.two,
  },
  flex1: {
    flex: 1,
    gap: 2,
  },
  pill: {
    paddingHorizontal: Spacing.two,
    paddingVertical: 4,
    borderRadius: Radius.full,
  },
  activeInfo: {
    padding: Spacing.md,
    borderRadius: Radius.md,
    borderWidth: 1,
    gap: 2,
  },
});
