import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ActionButton } from '@/components/action-button';
import { Card } from '@/components/card';
import { ThemedText } from '@/components/themed-text';
import { useTheme } from '@/hooks/use-theme';
import {
  downloadOrShareTemplate,
  getTemplateSpec,
  pickCsvFile,
  type BulkTemplateKind,
} from '@/utils/bulk-template-generator';

interface TemplateDownloadBarProps {
  kind: BulkTemplateKind;
  onLoadSample: (csvText: string) => void;
  onUploadCsv?: (csvText: string, filename: string) => void;
  onFeedback: (result: { tone: 'success' | 'error'; message: string }) => void;
}

/**
 * Komponen bar unduhan & upload template CSV (LL-03, SRS-03).
 * Menyediakan unduhan file .csv asli, upload file .csv dari perangkat, dan muat contoh.
 */
export function TemplateDownloadBar({
  kind,
  onLoadSample,
  onUploadCsv,
  onFeedback,
}: TemplateDownloadBarProps) {
  const theme = useTheme();
  const spec = getTemplateSpec(kind);
  const [busy, setBusy] = useState(false);

  const handleDownload = async () => {
    setBusy(true);
    const res = await downloadOrShareTemplate(kind);
    setBusy(false);
    if (res.ok) {
      onFeedback({ tone: 'success', message: res.message });
    } else {
      onFeedback({ tone: 'error', message: res.reason });
    }
  };

  const handleUpload = async () => {
    setBusy(true);
    const res = await pickCsvFile();
    setBusy(false);
    if (!res.ok) {
      if (!res.canceled && res.reason) {
        onFeedback({ tone: 'error', message: res.reason });
      }
      return;
    }
    if (onUploadCsv) {
      onUploadCsv(res.content, res.filename);
    } else {
      onLoadSample(res.content);
    }
  };

  return (
    <Card style={styles.card}>
      <View style={styles.header}>
        <ThemedText type="titleMd" themeColor="onSurface">
          {spec.title}
        </ThemedText>
        <ThemedText type="monoSm" themeColor="onSurfaceSecondary">
          {spec.filename}
        </ThemedText>
        <ThemedText type="bodySm" themeColor="onSurfaceSecondary">
          {spec.description}
        </ThemedText>
      </View>

      <View style={[styles.headerBox, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}>
        <ThemedText type="monoSm" themeColor="onSurfaceAlt">
          Kolom: {spec.headers.join(', ')}
        </ThemedText>
      </View>

      <View style={styles.actionsContainer}>
        <View style={styles.actionsRow}>
          <ActionButton
            label="Unduh File .CSV"
            tone="secondary"
            disabled={busy}
            onPress={() => void handleDownload()}
            style={styles.rowBtn}
          />
          <ActionButton
            label="Upload File .CSV"
            tone="primary"
            disabled={busy}
            onPress={() => void handleUpload()}
            style={styles.rowBtn}
          />
        </View>
        <ActionButton
          label="Muat Contoh"
          tone="secondary"
          disabled={busy}
          onPress={() => onLoadSample(spec.sampleCsv)}
          style={styles.fullBtn}
        />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: 12,
    marginBottom: 16,
  },
  header: {
    gap: 6,
  },
  headerBox: {
    padding: 12,
    borderRadius: 8,
    borderWidth: 1,
  },
  actionsContainer: {
    gap: 12,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 12,
  },
  rowBtn: {
    flex: 1,
    minHeight: 48,
    paddingVertical: 12,
  },
  fullBtn: {
    width: '100%',
    minHeight: 48,
    paddingVertical: 12,
  },
});
