import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ActionButton } from '@/components/action-button';
import { Card } from '@/components/card';
import { EmptyState } from '@/components/empty-state';
import { PaymentHistoryCard } from '@/components/payment/payment-history-card';
import { formatRupiah } from '@/components/payment/payment-status-badge';
import { ScreenScroll } from '@/components/screen-scroll';
import { StatTile } from '@/components/stat-tile';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useCurrentPraktikan } from '@/features/praktikan/use-current-praktikan';
import { useTheme } from '@/hooks/use-theme';
import { refreshBillingSnapshot, usePaymentTransactions } from '@/services/billing';
import type { PaymentTransactionStatus } from '@/types/domain';

type TxFilter = 'semua' | PaymentTransactionStatus;

const FILTERS: { key: TxFilter; label: string }[] = [
  { key: 'semua', label: 'Semua' },
  { key: 'success', label: 'Berhasil' },
  { key: 'pending', label: 'Menunggu' },
  { key: 'failed', label: 'Gagal' },
];

/**
 * Halaman Riwayat Pembayaran Persisten Praktikan (YG-06, SRS-16).
 * Data diambil langsung dari koleksi `payment_transactions` Firestore.
 * Rute: /praktikan/denda/history
 */
export default function PraktikanPaymentHistoryScreen() {
  const theme = useTheme();
  const currentUser = useCurrentPraktikan();
  const transactions = usePaymentTransactions(currentUser.nim || undefined);
  const [filter, setFilter] = useState<TxFilter>('semua');
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    void refreshBillingSnapshot(currentUser.nim || undefined);
  }, [currentUser.nim]);

  const stats = useMemo(() => {
    let successTotal = 0;
    let successCount = 0;
    let pendingCount = 0;

    for (const tx of transactions) {
      if (tx.status === 'success') {
        successTotal += tx.amount;
        successCount += 1;
      } else if (tx.status === 'pending') {
        pendingCount += 1;
      }
    }
    return { successTotal, successCount, pendingCount };
  }, [transactions]);

  const filtered = useMemo(() => {
    if (filter === 'semua') return transactions;
    return transactions.filter((tx) => tx.status === filter);
  }, [transactions, filter]);

  const handleRefresh = async () => {
    setRefreshing(true);
    await refreshBillingSnapshot(currentUser.nim || undefined);
    setRefreshing(false);
  };

  return (
    <ScreenScroll>
      <View style={styles.heading}>
        <ThemedText type="headlineLg" themeColor="text">
          Riwayat Pembayaran Denda
        </ThemedText>
        <ThemedText type="bodyMd" themeColor="textSecondary">
          Catatan transaksi pembayaran denda yang tersimpan persisten di Cloud Firestore.
        </ThemedText>
      </View>

      <Card style={styles.summaryCard}>
        <View style={styles.statsRow}>
          <StatTile compact label="Total Terbayar" value={formatRupiah(stats.successTotal)} />
          <StatTile compact label="Berhasil" value={String(stats.successCount)} />
          <StatTile compact label="Menunggu" value={String(stats.pendingCount)} />
        </View>
        <View style={styles.actionsRow}>
          <ActionButton
            label="Lihat Tagihan Denda"
            tone="secondary"
            onPress={() => router.push('/praktikan/denda')}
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
          title="Belum ada riwayat transaksi"
          hint={
            filter === 'semua'
              ? 'Riwayat transaksi akan muncul setelah Anda melakukan pembayaran denda.'
              : 'Tidak ada transaksi dengan status tersebut.'
          }
          actionLabel={filter !== 'semua' ? 'Tampilkan Semua' : undefined}
          onAction={filter !== 'semua' ? () => setFilter('semua') : undefined}
        />
      ) : (
        filtered.map((tx) => (
          <PaymentHistoryCard
            key={tx.id}
            transaction={tx}
            onRetryPayment={(targetInvoiceId) =>
              router.push({
                pathname: '/praktikan/denda/pay/[invoiceId]',
                params: { invoiceId: targetInvoiceId },
              })
            }
          />
        ))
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
  actionsRow: {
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
});
