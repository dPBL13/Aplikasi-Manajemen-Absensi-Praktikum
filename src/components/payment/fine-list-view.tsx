import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ActionButton } from '@/components/action-button';
import { Card } from '@/components/card';
import { EmptyState } from '@/components/empty-state';
import { ScreenScroll } from '@/components/screen-scroll';
import { StatTile } from '@/components/stat-tile';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useCurrentPraktikan } from '@/features/praktikan/use-current-praktikan';
import { useTheme } from '@/hooks/use-theme';
import { refreshBillingSnapshot, useFineInvoices } from '@/services/billing';
import { formatDateTime } from '@/utils/format-date';
import { FineStatusBadge, formatRupiah } from './payment-status-badge';

type InvoiceFilter = 'semua' | 'belum-lunas' | 'lunas';

const FILTERS: { key: InvoiceFilter; label: string }[] = [
  { key: 'semua', label: 'Semua' },
  { key: 'belum-lunas', label: 'Perlu Dibayar' },
  { key: 'lunas', label: 'Lunas' },
];

/**
 * Tampilan Daftar Tagihan Denda Praktikan (YG-05, SRS-12, SRS-14).
 */
export function FineListView() {
  const theme = useTheme();
  const currentUser = useCurrentPraktikan();
  const invoices = useFineInvoices(currentUser.nim || undefined);
  const [filter, setFilter] = useState<InvoiceFilter>('semua');
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    void refreshBillingSnapshot(currentUser.nim || undefined);
  }, [currentUser.nim]);

  const summary = useMemo(() => {
    let unpaidAmount = 0;
    let paidAmount = 0;
    let unpaidCount = 0;
    let paidCount = 0;

    for (const inv of invoices) {
      if (inv.status === 'paid') {
        paidAmount += inv.amount;
        paidCount += 1;
      } else {
        unpaidAmount += inv.amount;
        unpaidCount += 1;
      }
    }
    return { unpaidAmount, paidAmount, unpaidCount, paidCount };
  }, [invoices]);

  const filtered = useMemo(() => {
    if (filter === 'belum-lunas') return invoices.filter((i) => i.status !== 'paid');
    if (filter === 'lunas') return invoices.filter((i) => i.status === 'paid');
    return invoices;
  }, [invoices, filter]);

  const handleRefresh = async () => {
    setRefreshing(true);
    await refreshBillingSnapshot(currentUser.nim || undefined);
    setRefreshing(false);
  };

  return (
    <ScreenScroll>
      <View style={styles.heading}>
        <ThemedText type="headlineLg" themeColor="text">
          Tagihan Denda Praktikum
        </ThemedText>
        <ThemedText type="bodyMd" themeColor="textSecondary">
          Daftar tagihan denda keterlambatan Anda. Pembayaran diproses aman lewat Midtrans Sandbox.
        </ThemedText>
      </View>

      <Card style={styles.summaryCard}>
        <View style={styles.statsRow}>
          <StatTile compact label="Belum Lunas" value={formatRupiah(summary.unpaidAmount)} />
          <StatTile compact label="Sudah Lunas" value={formatRupiah(summary.paidAmount)} />
          <StatTile compact label="Tagihan Aktif" value={String(summary.unpaidCount)} />
        </View>

        <View style={styles.summaryActions}>
          <ActionButton
            label="Riwayat Pembayaran"
            tone="secondary"
            onPress={() => router.push('/praktikan/denda/history')}
            style={styles.flexBtn}
          />
          <ActionButton
            label={refreshing ? 'Memuat...' : 'Muat Ulang'}
            tone="secondary"
            disabled={refreshing}
            onPress={handleRefresh}
            style={styles.flexBtn}
          />
        </View>
      </Card>

      <View style={styles.filterRow}>
        {FILTERS.map((item) => {
          const active = filter === item.key;
          return (
            <Pressable
              key={item.key}
              accessibilityRole="button"
              onPress={() => setFilter(item.key)}
              style={[
                styles.filterChip,
                {
                  backgroundColor: active ? theme.accent : theme.highlight,
                  borderColor: active ? theme.accent : theme.border,
                },
              ]}>
              <ThemedText
                type="labelSm"
                style={{ color: active ? theme.accentText : theme.text }}>
                {item.label}
              </ThemedText>
            </Pressable>
          );
        })}
      </View>

      {filtered.length === 0 ? (
        <EmptyState
          title="Tidak ada tagihan denda"
          hint={
            filter === 'semua'
              ? 'Anda belum memiliki tagihan denda keterlambatan praktikum.'
              : 'Tidak ada tagihan pada filter ini.'
          }
          actionLabel={filter !== 'semua' ? 'Tampilkan Semua' : undefined}
          onAction={filter !== 'semua' ? () => setFilter('semua') : undefined}
        />
      ) : (
        filtered.map((invoice) => {
          const isPaid = invoice.status === 'paid';
          return (
            <Card key={invoice.id} style={styles.invoiceCard}>
              <View style={styles.rowBetween}>
                <View style={styles.titleBlock}>
                  <ThemedText type="titleMd" themeColor="onSurface">
                    {invoice.courseName} ({invoice.classGroup})
                  </ThemedText>
                  <ThemedText type="bodySm" themeColor="onSurfaceSecondary">
                    {invoice.sessionDateLabel} · Presensi {invoice.checkInAt} WIB
                  </ThemedText>
                </View>
                <FineStatusBadge status={invoice.status} />
              </View>

              <View
                style={[
                  styles.detailBox,
                  { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
                ]}>
                <View style={styles.rowBetween}>
                  <ThemedText type="bodySm" themeColor="onSurfaceSecondary">
                    Keterlambatan
                  </ThemedText>
                  <ThemedText type="monoSm" themeColor="onSurfaceAlt">
                    +{invoice.lateMinutes} menit (toleransi {invoice.gracePeriodMinutes}m)
                  </ThemedText>
                </View>
                <View style={styles.rowBetween}>
                  <ThemedText type="bodySm" themeColor="onSurfaceSecondary">
                    Tanggal Tagihan
                  </ThemedText>
                  <ThemedText type="bodySm" themeColor="onSurfaceAlt">
                    {formatDateTime(invoice.createdAt)}
                  </ThemedText>
                </View>
                <View style={styles.rowBetween}>
                  <ThemedText type="labelLg" themeColor="onSurfaceAlt">
                    Nominal Denda
                  </ThemedText>
                  <ThemedText type="titleMd" themeColor="onSurfaceAlt">
                    {formatRupiah(invoice.amount)}
                  </ThemedText>
                </View>
              </View>

              <ActionButton
                label={
                  isPaid
                    ? 'Lihat Rincian Tagihan'
                    : invoice.status === 'pending'
                      ? 'Lanjutkan Pembayaran'
                      : 'Bayar Sekarang'
                }
                tone={isPaid ? 'secondary' : 'primary'}
                onPress={() =>
                  router.push({
                    pathname: '/praktikan/denda/pay/[invoiceId]',
                    params: { invoiceId: invoice.id },
                  })
                }
              />
            </Card>
          );
        })
      )}
    </ScreenScroll>
  );
}

const styles = StyleSheet.create({
  heading: {
    gap: Spacing.one,
  },
  summaryCard: {
    gap: Spacing.md,
  },
  statsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  summaryActions: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  flexBtn: {
    flex: 1,
  },
  filterRow: {
    flexDirection: 'row',
    gap: Spacing.two,
    flexWrap: 'wrap',
  },
  filterChip: {
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.one + 2,
    borderRadius: Radius.full,
    borderWidth: 1,
  },
  invoiceCard: {
    gap: Spacing.md,
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: Spacing.two,
  },
  titleBlock: {
    flex: 1,
    gap: 2,
  },
  detailBox: {
    padding: Spacing.md,
    borderRadius: Radius.md,
    borderWidth: 1,
    gap: Spacing.one,
  },
});
