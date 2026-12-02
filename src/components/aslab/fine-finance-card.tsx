import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Card } from '@/components/card';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { subscribeFineInvoices } from '@/services/billing';
import { fineSummaryProvider } from '@/services/fine-summary';
import type { FineFinancePeriod, FineSummary } from '@/types/domain';

const PERIODS: { key: FineFinancePeriod; label: string }[] = [
  { key: 'day', label: 'Hari' },
  { key: 'week', label: 'Minggu' },
  { key: 'month', label: 'Bulan' },
];

function formatRupiah(amount: number): string {
  return `Rp${amount.toLocaleString('id-ID')}`;
}

/**
 * Widget Riwayat Keuangan Denda Dashboard Aslab (LL-08, SRS-09).
 * Terintegrasi langsung ke koleksi Firestore `fines` melalui `fineSummaryProvider`.
 */
export function FineFinanceCard() {
  const theme = useTheme();
  const [period, setPeriod] = useState<FineFinancePeriod>('week');
  const [summary, setSummary] = useState<FineSummary | null>(null);

  useEffect(() => {
    let active = true;
    const refresh = () => {
      void fineSummaryProvider.getLabFineHistory(period).then((res) => {
        if (active) setSummary(res);
      });
    };
    refresh();
    const unsub = subscribeFineInvoices(refresh);
    return () => {
      active = false;
      unsub();
    };
  }, [period]);

  return (
    <Card style={styles.card}>
      <View style={styles.header}>
        <View style={styles.titleBlock}>
          <ThemedText type="titleMd" themeColor="onSurface">
            Riwayat Keuangan Denda
          </ThemedText>
          <ThemedText type="bodySm" themeColor="onSurfaceSecondary">
            Ringkasan pemasukan denda keterlambatan praktikum.
          </ThemedText>
        </View>

        <View style={styles.filterRow}>
          {PERIODS.map((p) => {
            const active = period === p.key;
            return (
              <Pressable
                key={p.key}
                accessibilityRole="button"
                onPress={() => setPeriod(p.key)}
                style={[
                  styles.filterChip,
                  {
                    backgroundColor: active ? theme.accent : theme.surfaceAlt,
                    borderColor: active ? theme.accentPressed : theme.border,
                  },
                ]}>
                <ThemedText
                  type="labelSm"
                  style={{ color: active ? theme.accentText : theme.onSurfaceAlt }}>
                  {p.label}
                </ThemedText>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={styles.metricsRow}>
        <View style={[styles.metricBox, { backgroundColor: theme.successBackground }]}>
          <ThemedText type="labelSm" style={{ color: theme.success }}>
            Terkumpul
          </ThemedText>
          <ThemedText type="titleMd" style={{ color: theme.success }}>
            {formatRupiah(summary?.totalCollected ?? 0)}
          </ThemedText>
        </View>

        <View style={[styles.metricBox, { backgroundColor: theme.surfaceAlt }]}>
          <ThemedText type="labelSm" themeColor="onSurfaceSecondary">
            Menunggu Bayar
          </ThemedText>
          <ThemedText type="titleMd" themeColor="onSurfaceAlt">
            {formatRupiah(summary?.totalPending ?? 0)}
          </ThemedText>
        </View>
      </View>

      {summary && summary.entries.length > 0 ? (
        <View style={styles.entryList}>
          {summary.entries.map((entry) => {
            const paid = entry.status === 'paid';
            return (
              <View
                key={entry.id}
                style={[
                  styles.entryRow,
                  { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
                ]}>
                <View style={styles.entryLeft}>
                  <ThemedText type="labelLg" themeColor="onSurfaceAlt">
                    {entry.studentName}
                  </ThemedText>
                  <ThemedText type="monoSm" themeColor="onSurfaceSecondary">
                    {entry.nim} · {entry.laboratoryName}
                  </ThemedText>
                </View>

                <View style={styles.entryRight}>
                  <ThemedText type="labelLg" themeColor="onSurfaceAlt">
                    {formatRupiah(entry.amount)}
                  </ThemedText>
                  <View
                    style={[
                      styles.statusPill,
                      {
                        backgroundColor: paid
                          ? theme.successBackground
                          : theme.dangerBackground,
                      },
                    ]}>
                    <ThemedText
                      type="labelSm"
                      style={{ color: paid ? theme.success : theme.danger }}>
                      {paid ? 'Lunas' : 'Tertunda'}
                    </ThemedText>
                  </View>
                </View>
              </View>
            );
          })}
        </View>
      ) : (
        <ThemedText type="bodySm" themeColor="onSurfaceSecondary">
          Belum ada transaksi denda pada periode ini.
        </ThemedText>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: Spacing.three,
  },
  header: {
    gap: Spacing.two,
  },
  titleBlock: {
    gap: 2,
  },
  filterRow: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  filterChip: {
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
    borderRadius: Radius.full,
    borderWidth: 1,
  },
  metricsRow: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  metricBox: {
    flex: 1,
    padding: Spacing.md,
    borderRadius: Radius.md,
    gap: 2,
  },
  entryList: {
    gap: Spacing.two,
  },
  entryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: Spacing.md,
    borderRadius: Radius.md,
    borderWidth: 1,
    gap: Spacing.two,
  },
  entryLeft: {
    flex: 1,
    gap: 2,
  },
  entryRight: {
    alignItems: 'flex-end',
    gap: 4,
  },
  statusPill: {
    paddingHorizontal: Spacing.two,
    paddingVertical: 2,
    borderRadius: Radius.full,
  },
});
