import * as WebBrowser from 'expo-web-browser';
import React, { useState } from 'react';
import { Modal, Platform, StyleSheet, View } from 'react-native';

import { ActionButton } from '@/components/action-button';
import { Card } from '@/components/card';
import { FeedbackBanner, type FeedbackMessage } from '@/components/feedback-banner';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { CreatePaymentCheckoutResponse } from '@/services/payment-client';
import type { FineInvoice } from '@/types/domain';
import { FineStatusBadge, formatRupiah } from './payment-status-badge';

let NativeWebView: React.ComponentType<any> | null = null;
if (Platform.OS !== 'web') {
  try {
    // Opsional: gunakan react-native-webview bila tersedia di development build;
    // bila tidak tersedia, fallback otomatis ke expo-web-browser.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('react-native-webview');
    NativeWebView = mod?.WebView ?? null;
  } catch {
    NativeWebView = null;
  }
}

interface PaymentWebViewModalProps {
  visible: boolean;
  invoice: FineInvoice;
  checkoutData: CreatePaymentCheckoutResponse | null;
  onClose: () => void;
  onRefreshStatus: () => Promise<void>;
}

/**
 * Modal checkout pembayaran online Xendit (YG-05, SRS-14).
 * Membuka `invoiceUrl` hosted Xendit (via WebView bila terpasang, atau in-app browser
 * `expo-web-browser`). Status tagihan dibaca dari Firestore dan hanya diperbarui
 * oleh webhook backend terverifikasi.
 */
export function PaymentWebViewModal({
  visible,
  invoice,
  checkoutData,
  onClose,
  onRefreshStatus,
}: PaymentWebViewModalProps) {
  const theme = useTheme();
  const [openingBrowser, setOpeningBrowser] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackMessage | null>(null);

  const checkoutUrl = checkoutData?.invoiceUrl || invoice.invoiceUrl || '';

  const handleOpenExternalBrowser = async () => {
    if (!checkoutUrl) return;
    setOpeningBrowser(true);
    setFeedback(null);
    try {
      await WebBrowser.openBrowserAsync(checkoutUrl);
      await onRefreshStatus();
      onClose();
    } catch {
      setFeedback({
        tone: 'error',
        message: 'Gagal membuka halaman pembayaran Xendit. Coba periksa koneksi internet.',
      });
    } finally {
      setOpeningBrowser(false);
    }
  };

  const handleManualRefresh = async () => {
    setRefreshing(true);
    setFeedback(null);
    try {
      await onRefreshStatus();
      setFeedback({
        tone: 'success',
        message: 'Status pembayaran terbaru telah diperiksa dari server.',
      });
    } catch {
      setFeedback({
        tone: 'error',
        message: 'Gagal memeriksa status terbaru. Coba lagi sesaat lagi.',
      });
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent={NativeWebView === null}
      onRequestClose={onClose}>
      {NativeWebView && checkoutUrl ? (
        <ThemedView type="background" style={styles.fullscreenContainer}>
          <View
            style={[
              styles.webViewHeader,
              { backgroundColor: theme.backgroundSelected, borderBottomColor: theme.border },
            ]}>
            <View style={styles.headerMeta}>
              <ThemedText type="titleMd" themeColor="text">
                Pembayaran Online (Xendit)
              </ThemedText>
              <ThemedText type="monoSm" themeColor="textSecondary">
                {checkoutData?.orderId || invoice.lastOrderId || '-'} ·{' '}
                {formatRupiah(checkoutData?.amount ?? invoice.amount)}
              </ThemedText>
            </View>
            <ActionButton label="Tutup" tone="secondary" onPress={onClose} />
          </View>

          <NativeWebView source={{ uri: checkoutUrl }} style={styles.webview} />

          <View
            style={[
              styles.webViewFooter,
              { backgroundColor: theme.backgroundSelected, borderTopColor: theme.border },
            ]}>
            <ActionButton
              label={refreshing ? 'Memeriksa...' : 'Periksa Status Pembayaran'}
              tone="primary"
              disabled={refreshing}
              onPress={handleManualRefresh}
            />
          </View>
        </ThemedView>
      ) : (
        <View style={[styles.scrim, { backgroundColor: theme.overlay }]}>
          <Card style={styles.sheet}>
            <View style={styles.sheetHeader}>
              <ThemedText type="headlineMd" themeColor="onSurface">
                Checkout Pembayaran Xendit
              </ThemedText>
              <FineStatusBadge status={invoice.status} />
            </View>

            <View
              style={[
                styles.summaryBox,
                { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
              ]}>
              <ThemedText type="labelLg" themeColor="onSurfaceAlt">
                {invoice.courseName} ({invoice.classGroup})
              </ThemedText>
              <ThemedText type="monoSm" themeColor="onSurfaceSecondary">
                Order ID: {checkoutData?.orderId || invoice.lastOrderId || '-'}
              </ThemedText>
              <ThemedText type="headlineMd" themeColor="onSurfaceAlt">
                {formatRupiah(checkoutData?.amount ?? invoice.amount)}
              </ThemedText>
            </View>

            {feedback ? (
              <FeedbackBanner
                tone={feedback.tone}
                message={feedback.message}
                onDismiss={() => setFeedback(null)}
              />
            ) : null}

            <ThemedText type="bodySm" themeColor="onSurfaceSecondary">
              Pembayaran diproses melalui halaman checkout resmi Xendit. Status tagihan di aplikasi
              diperbarui otomatis dari Firestore setelah webhook terverifikasi diterima server.
            </ThemedText>

            <View style={styles.actions}>
              <ActionButton
                label={openingBrowser ? 'Membuka Xendit...' : 'Buka Halaman Bayar Xendit'}
                tone="primary"
                disabled={openingBrowser || !checkoutUrl || invoice.status === 'paid'}
                onPress={handleOpenExternalBrowser}
              />
              <ActionButton
                label={refreshing ? 'Memeriksa Status...' : 'Periksa Status Pembayaran'}
                tone="secondary"
                disabled={refreshing}
                onPress={handleManualRefresh}
              />
              <ActionButton label="Tutup" tone="secondary" onPress={onClose} />
            </View>
          </Card>
        </View>
      )}
    </Modal>
  );
}

const styles = StyleSheet.create({
  fullscreenContainer: {
    flex: 1,
  },
  webViewHeader: {
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.md,
    borderBottomWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  headerMeta: {
    flex: 1,
    gap: 2,
  },
  webview: {
    flex: 1,
  },
  webViewFooter: {
    padding: Spacing.three,
    borderTopWidth: 1,
  },
  scrim: {
    flex: 1,
    justifyContent: 'center',
    padding: Spacing.three,
  },
  sheet: {
    gap: Spacing.three,
    padding: Spacing.four,
  },
  sheetHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: Spacing.two,
    flexWrap: 'wrap',
  },
  summaryBox: {
    padding: Spacing.md,
    borderRadius: Radius.md,
    borderWidth: 1,
    gap: Spacing.one,
  },
  actions: {
    gap: Spacing.two,
  },
});
