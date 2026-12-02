import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ActionButton } from '@/components/action-button';
import { Card } from '@/components/card';
import { EmptyState } from '@/components/empty-state';
import { FeedbackBanner, type FeedbackMessage } from '@/components/feedback-banner';
import { MidtransWebViewModal } from '@/components/payment/midtrans-webview-modal';
import { FineStatusBadge, formatRupiah } from '@/components/payment/payment-status-badge';
import { ScreenScroll } from '@/components/screen-scroll';
import { ThemedText } from '@/components/themed-text';
import { ATTENDANCE_STATUS_LABEL } from '@/constants/labels';
import { Radius, Spacing } from '@/constants/theme';
import { useCurrentPraktikan } from '@/features/praktikan/use-current-praktikan';
import { useTheme } from '@/hooks/use-theme';
import {
  getFineInvoiceById,
  refreshBillingSnapshot,
  useFineInvoice,
} from '@/services/billing';
import {
  createMidtransSnapTransaction,
  isMidtransBackendConfigured,
  type CreateSnapTransactionResponse,
} from '@/services/midtrans-client';
import type { FineInvoice } from '@/types/domain';
import { formatDateTime } from '@/utils/format-date';

/**
 * Halaman Rincian Tagihan & Checkout Pembayaran Midtrans Sandbox (YG-05, SRS-14).
 * Rute: /praktikan/denda/pay/[invoiceId]
 */
export default function PraktikanPayInvoiceScreen() {
  const { invoiceId } = useLocalSearchParams<{ invoiceId: string }>();
  const theme = useTheme();
  const currentUser = useCurrentPraktikan();
  const liveInvoice = useFineInvoice(invoiceId, currentUser.nim || undefined);

  const [fetchedInvoice, setFetchedInvoice] = useState<FineInvoice | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackMessage | null>(null);
  const [checkoutData, setCheckoutData] = useState<CreateSnapTransactionResponse | null>(null);
  const [modalVisible, setModalVisible] = useState(false);
  const [dismissedBackendWarn, setDismissedBackendWarn] = useState(false);

  const invoice = liveInvoice ?? fetchedInvoice ?? undefined;
  const backendConfigured = isMidtransBackendConfigured();

  useEffect(() => {
    let active = true;
    async function load() {
      if (!invoiceId) {
        setLoading(false);
        return;
      }
      const res = await getFineInvoiceById(invoiceId);
      if (active) {
        setFetchedInvoice(res);
        setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [invoiceId]);

  const handleRefresh = async () => {
    await refreshBillingSnapshot(currentUser.nim || undefined);
    if (invoiceId) {
      const latest = await getFineInvoiceById(invoiceId);
      if (latest) setFetchedInvoice(latest);
    }
  };

  const handleStartCheckout = async (forceNew = false) => {
    if (!invoice) return;
    setBusy(true);
    setFeedback(null);

    const res = await createMidtransSnapTransaction(invoice.id, { forceNew });
    setBusy(false);

    if (!res.ok) {
      setFeedback({ tone: 'error', message: res.reason });
      return;
    }

    setCheckoutData(res);
    setModalVisible(true);
    await handleRefresh();
  };

  if (loading && !invoice) {
    return (
      <ScreenScroll>
        <Card>
          <ThemedText type="bodyMd" themeColor="onSurfaceSecondary">
            Memuat rincian tagihan denda...
          </ThemedText>
        </Card>
      </ScreenScroll>
    );
  }

  if (!invoice) {
    return (
      <ScreenScroll>
        <EmptyState
          title="Tagihan tidak ditemukan"
          hint="Pastikan Anda login dengan akun praktikan pemilik tagihan ini."
          actionLabel="Kembali ke Daftar Denda"
          onAction={() => router.replace('/praktikan/denda')}
        />
      </ScreenScroll>
    );
  }

  const isPaid = invoice.status === 'paid';
  const isPending = invoice.status === 'pending';

  return (
    <>
      <ScreenScroll>
        {feedback ? (
          <FeedbackBanner
            tone={feedback.tone}
            message={feedback.message}
            onDismiss={() => setFeedback(null)}
          />
        ) : null}

        {!backendConfigured && !isPaid && !dismissedBackendWarn ? (
          <FeedbackBanner
            tone="error"
            message="URL backend Midtrans (EXPO_PUBLIC_BACKEND_URL) belum diatur. Checkout membutuhkan server Node.js backend aktif."
            onDismiss={() => setDismissedBackendWarn(true)}
          />
        ) : null}

        <Card style={styles.card}>
          <View style={styles.headerRow}>
            <View style={styles.titleBlock}>
              <ThemedText type="labelSm" themeColor="onSurfaceSecondary">
                TAGIHAN DENDA KETERLAMBATAN
              </ThemedText>
              <ThemedText type="headlineMd" themeColor="onSurface">
                {invoice.courseName}
              </ThemedText>
              <ThemedText type="bodySm" themeColor="onSurfaceSecondary">
                {invoice.classGroup} · {invoice.sessionDateLabel}
              </ThemedText>
            </View>
            <FineStatusBadge status={invoice.status} />
          </View>

          <View
            style={[
              styles.amountBox,
              { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
            ]}>
            <ThemedText type="labelSm" themeColor="onSurfaceSecondary">
              TOTAL TAGIHAN
            </ThemedText>
            <ThemedText type="displayMobile" themeColor="onSurfaceAlt">
              {formatRupiah(invoice.amount)}
            </ThemedText>
            <ThemedText type="monoSm" themeColor="onSurfaceSecondary">
              ID Tagihan: {invoice.id}
            </ThemedText>
          </View>

          <View style={styles.detailList}>
            <DetailRow label="Praktikan" value={`${invoice.praktikanName} (${invoice.nim})`} />
            <DetailRow label="Waktu Presensi" value={`${invoice.checkInAt} WIB`} mono />
            <DetailRow
              label="Keterlambatan"
              value={`+${invoice.lateMinutes} menit (toleransi ${invoice.gracePeriodMinutes} menit)`}
            />
            <DetailRow
              label="Status Kehadiran"
              value={ATTENDANCE_STATUS_LABEL[invoice.attendanceStatus] ?? invoice.attendanceStatus}
            />
            <DetailRow label="Tanggal Tagihan" value={formatDateTime(invoice.createdAt)} />
            {invoice.lastOrderId ? (
              <DetailRow label="Order ID Terakhir" value={invoice.lastOrderId} mono />
            ) : null}
            {invoice.paidAt ? (
              <DetailRow label="Dibayar Pada" value={formatDateTime(invoice.paidAt)} />
            ) : null}
          </View>

          <View
            style={[
              styles.noticeBox,
              {
                backgroundColor: isPaid ? theme.successBackground : theme.surfaceAlt,
                borderColor: isPaid ? theme.success : theme.border,
              },
            ]}>
            <ThemedText
              type="bodySm"
              style={{ color: isPaid ? theme.success : theme.onSurfaceSecondary }}>
              Catatan Integritas: Pembayaran denda melunasi kewajiban administrasi tetapi tidak
              mengubah catatan status kehadiran Anda pada sesi terkait.
            </ThemedText>
          </View>
        </Card>

        <Card style={styles.actionCard}>
          {isPaid ? (
            <ActionButton
              label="Lihat Riwayat Pembayaran"
              tone="primary"
              onPress={() => router.push('/praktikan/denda/history')}
            />
          ) : (
            <>
              <ActionButton
                label={
                  busy
                    ? 'Menghubungkan ke Midtrans...'
                    : isPending
                      ? 'Lanjutkan Pembayaran Midtrans'
                      : 'Bayar via Midtrans Sandbox'
                }
                tone="primary"
                disabled={busy}
                onPress={() => handleStartCheckout(false)}
              />

              {isPending ? (
                <ActionButton
                  label="Buat Transaksi Baru (Order ID Baru)"
                  tone="secondary"
                  disabled={busy}
                  onPress={() => handleStartCheckout(true)}
                />
              ) : null}

              <ActionButton
                label="Periksa Status Terbaru"
                tone="secondary"
                disabled={busy}
                onPress={async () => {
                  setBusy(true);
                  await handleRefresh();
                  setBusy(false);
                  setFeedback({
                    tone: 'success',
                    message: 'Status tagihan berhasil diperbarui dari Firestore.',
                  });
                }}
              />
            </>
          )}

          <ActionButton
            label="Kembali ke Daftar Tagihan"
            tone="secondary"
            onPress={() => router.push('/praktikan/denda')}
          />
        </Card>
      </ScreenScroll>

      <MidtransWebViewModal
        visible={modalVisible}
        invoice={invoice}
        checkoutData={checkoutData}
        onClose={() => setModalVisible(false)}
        onRefreshStatus={handleRefresh}
      />
    </>
  );
}

function DetailRow({
  label,
  value,
  mono,
}: {
  label: string;
  value: string;
  mono?: boolean;
}) {
  return (
    <View style={styles.detailRow}>
      <ThemedText type="bodySm" themeColor="onSurfaceSecondary">
        {label}
      </ThemedText>
      <ThemedText
        type={mono ? 'monoSm' : 'bodySm'}
        themeColor="onSurface"
        style={styles.detailValue}>
        {value}
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: Spacing.three,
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
  amountBox: {
    padding: Spacing.three,
    borderRadius: Radius.md,
    borderWidth: 1,
    gap: Spacing.one,
  },
  detailList: {
    gap: Spacing.two,
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: Spacing.two,
  },
  detailValue: {
    flexShrink: 1,
    textAlign: 'right',
  },
  noticeBox: {
    padding: Spacing.md,
    borderRadius: Radius.md,
    borderWidth: 1,
  },
  actionCard: {
    gap: Spacing.two,
  },
});
