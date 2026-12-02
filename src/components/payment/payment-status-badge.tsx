import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import {
  FINE_INVOICE_STATUS_LABEL,
  PAYMENT_TRANSACTION_STATUS_LABEL,
} from '@/constants/labels';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { FineInvoiceStatus, PaymentTransactionStatus } from '@/types/domain';

export function formatRupiah(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return `Rp${safe.toLocaleString('id-ID')}`;
}

export function FineStatusBadge({ status }: { status: FineInvoiceStatus }) {
  const theme = useTheme();
  const label = FINE_INVOICE_STATUS_LABEL[status] ?? status;

  let backgroundColor: string = theme.surfaceAlt;
  let textColor: string = theme.onSurfaceAlt;
  let borderColor: string | undefined = theme.border;

  if (status === 'paid') {
    backgroundColor = theme.successBackground;
    textColor = theme.success;
    borderColor = theme.success;
  } else if (status === 'failed' || status === 'expired') {
    backgroundColor = theme.dangerBackground;
    textColor = theme.danger;
    borderColor = theme.dangerBorder;
  } else if (status === 'pending') {
    backgroundColor = theme.accent;
    textColor = theme.accentText;
    borderColor = undefined;
  }

  return (
    <View
      style={[
        styles.badge,
        {
          backgroundColor,
          borderWidth: borderColor ? 1 : 0,
          borderColor,
        },
      ]}>
      <ThemedText type="labelSm" style={{ color: textColor }}>
        {label}
      </ThemedText>
    </View>
  );
}

export function TransactionStatusBadge({ status }: { status: PaymentTransactionStatus }) {
  const theme = useTheme();
  const label = PAYMENT_TRANSACTION_STATUS_LABEL[status] ?? status;

  const isSuccess = status === 'success';
  const isFailed = status === 'failed';

  return (
    <View
      style={[
        styles.badge,
        isSuccess
          ? { backgroundColor: theme.successBackground, borderWidth: 1, borderColor: theme.success }
          : isFailed
            ? { backgroundColor: theme.dangerBackground, borderWidth: 1, borderColor: theme.dangerBorder }
            : { backgroundColor: theme.accent },
      ]}>
      <ThemedText
        type="labelSm"
        style={{
          color: isSuccess ? theme.success : isFailed ? theme.danger : theme.accentText,
        }}>
        {label}
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    paddingVertical: Spacing.one,
    paddingHorizontal: Spacing.two,
    borderRadius: Radius.full,
    alignSelf: 'flex-start',
  },
});
