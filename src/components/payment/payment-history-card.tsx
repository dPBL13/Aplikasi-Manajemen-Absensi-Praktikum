import { StyleSheet, View } from 'react-native';

import { ActionButton } from '@/components/action-button';
import { Card } from '@/components/card';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { PaymentTransaction } from '@/types/domain';
import { formatDateTime } from '@/utils/format-date';
import { formatRupiah, TransactionStatusBadge } from './payment-status-badge';

interface PaymentHistoryCardProps {
  transaction: PaymentTransaction;
  onRetryPayment?: (invoiceId: string) => void;
}

/**
 * Kartu Riwayat Transaksi Pembayaran Denda Praktikan (YG-06, SRS-16).
 */
export function PaymentHistoryCard({
  transaction,
  onRetryPayment,
}: PaymentHistoryCardProps) {
  const theme = useTheme();

  const transactionTimestamp =
    transaction.settlementTime ||
    transaction.transactionTime ||
    transaction.updatedAt ||
    transaction.createdAt;

  return (
    <Card style={styles.card}>
      <View style={styles.headerRow}>
        <View style={styles.titleBlock}>
          <ThemedText type="titleMd" themeColor="onSurface">
            {transaction.courseName || 'Praktikum'} ({transaction.classGroup || '-'})
          </ThemedText>
          <ThemedText type="bodySm" themeColor="onSurfaceSecondary">
            Sesi: {transaction.sessionDateLabel || transaction.sessionId}
          </ThemedText>
        </View>
        <TransactionStatusBadge status={transaction.status} />
      </View>

      <View style={[styles.detailBox, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}>
        <InfoLine label="Nominal Denda" value={formatRupiah(transaction.amount)} bold />
        <InfoLine
          label="Tanggal Tagihan"
          value={formatDateTime(transaction.invoiceCreatedAt)}
        />
        <InfoLine
          label="Waktu Transaksi"
          value={formatDateTime(transactionTimestamp)}
        />
        <InfoLine label="Order ID" value={transaction.orderId} mono />
        {transaction.paymentType ? (
          <InfoLine label="Metode Bayar" value={transaction.paymentType.toUpperCase()} mono />
        ) : null}
      </View>

      {transaction.status === 'failed' && transaction.failureReason ? (
        <View
          style={[
            styles.alertBox,
            { backgroundColor: theme.dangerBackground, borderColor: theme.dangerBorder },
          ]}>
          <ThemedText type="bodySm" style={{ color: theme.danger }}>
            Keterangan: {transaction.failureReason}
          </ThemedText>
        </View>
      ) : null}

      {transaction.status !== 'success' && onRetryPayment ? (
        <ActionButton
          label={transaction.status === 'pending' ? 'Lanjutkan Pembayaran' : 'Bayar Ulang Tagihan'}
          tone="secondary"
          onPress={() => onRetryPayment(transaction.invoiceId)}
        />
      ) : null}
    </Card>
  );
}

function InfoLine({
  label,
  value,
  mono,
  bold,
}: {
  label: string;
  value: string;
  mono?: boolean;
  bold?: boolean;
}) {
  return (
    <View style={styles.infoRow}>
      <ThemedText type="bodySm" themeColor="onSurfaceSecondary">
        {label}
      </ThemedText>
      <ThemedText
        type={mono ? 'monoSm' : bold ? 'labelLg' : 'bodySm'}
        themeColor="onSurfaceAlt"
        style={styles.infoValue}>
        {value}
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: Spacing.md,
  },
  headerRow: {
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
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: Spacing.two,
  },
  infoValue: {
    flexShrink: 1,
    textAlign: 'right',
  },
  alertBox: {
    padding: Spacing.md,
    borderRadius: Radius.md,
    borderWidth: 1,
  },
});
