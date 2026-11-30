import { StyleSheet, View } from 'react-native';

import { ActionButton } from '@/components/action-button';
import { Card } from '@/components/card';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import {
  downloadOrShareTemplate,
  getTemplateSpec,
  type BulkTemplateKind,
} from '@/utils/bulk-template-generator';

interface TemplateDownloadBarProps {
  kind: BulkTemplateKind;
  onLoadSample: (csvText: string) => void;
  onFeedback: (result: { tone: 'success' | 'error'; message: string }) => void;
}

/**
 * Komponen bar unduhan template CSV (LL-03, SRS-03).
 * Menyediakan unduhan/share template sesuai jenis modul bulk insert.
 */
export function TemplateDownloadBar({
  kind,
  onLoadSample,
  onFeedback,
}: TemplateDownloadBarProps) {
  const theme = useTheme();
  const spec = getTemplateSpec(kind);

  const handleDownload = async () => {
    const res = await downloadOrShareTemplate(kind);
    if (res.ok) {
      onFeedback({ tone: 'success', message: res.message });
    } else {
      onFeedback({ tone: 'error', message: res.reason });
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
          {spec.headers.join(', ')}
        </ThemedText>
      </View>

      <View style={styles.actions}>
        <ActionButton
          label="Unduh Template CSV"
          tone="secondary"
          onPress={() => void handleDownload()}
          style={styles.flexBtn}
        />
        <ActionButton
          label="Muat Contoh CSV"
          tone="primary"
          onPress={() => onLoadSample(spec.sampleCsv)}
          style={styles.flexBtn}
        />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: Spacing.two,
  },
  header: {
    gap: Spacing.one,
  },
  headerBox: {
    padding: Spacing.two,
    borderRadius: 8,
    borderWidth: 1,
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  flexBtn: {
    flex: 1,
    minWidth: 140,
  },
});
