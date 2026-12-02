import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ActionButton } from '@/components/action-button';
import { Card } from '@/components/card';
import { EmptyState } from '@/components/empty-state';
import { ThemedText } from '@/components/themed-text';
import { MaxContentWidth, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { getLabPolicySnapshot } from '@/services/aslab-lab';
import { useLaboratories } from '@/services/laboratory';
import type { Laboratory } from '@/types/domain';

/**
 * Daftar Laboratorium & Akses Modul Bulk/Transfer Aslab (LL-02, LL-04, LL-05, LL-06).
 */
export default function AslabLabListScreen() {
  const labs = useLaboratories();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) return labs;
    return labs.filter((lab) =>
      [lab.name, lab.code, lab.building, lab.courseName ?? ''].join(' ').toLowerCase().includes(normalized),
    );
  }, [labs, query]);

  return (
    <FlatList
      style={[styles.container, { backgroundColor: theme.background }]}
      data={filtered}
      keyExtractor={(item) => item.id}
      contentContainerStyle={[styles.content, { paddingBottom: Spacing.three + insets.bottom }]}
      keyboardShouldPersistTaps="handled"
      ListHeaderComponent={
        <View style={styles.header}>
          <View style={styles.heading}>
            <ThemedText type="headlineLg" themeColor="text">
              Manajemen Laboratorium
            </ThemedText>
            <ThemedText type="bodyMd" themeColor="textSecondary">
              Kelola master lab, radius geofence, toleransi terlambat, bulk insert, dan transfer anggota.
            </ThemedText>
          </View>

          <View style={styles.actionGrid}>
            <ActionButton
              label="Bulk Insert Lab"
              onPress={() => router.push('/aslab/lab/bulk-lab')}
              style={styles.gridBtn}
            />
            <ActionButton
              label="Bulk Praktikan"
              tone="secondary"
              onPress={() => router.push('/aslab/lab/bulk-praktikan')}
              style={styles.gridBtn}
            />
            <ActionButton
              label="Bulk Asprak"
              tone="secondary"
              onPress={() => router.push('/aslab/lab/bulk-asprak')}
              style={styles.gridBtn}
            />
            <ActionButton
              label="Transfer Anggota"
              tone="secondary"
              onPress={() => router.push('/aslab/lab/transfer')}
              style={styles.gridBtn}
            />
          </View>

          <ActionButton label="Lihat Semua di Peta" tone="secondary" onPress={() => router.push('/maps')} />

          <View
            style={[styles.searchBox, { backgroundColor: theme.highlight, borderColor: theme.border }]}>
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Cari nama, kode, gedung, atau mata kuliah"
              placeholderTextColor={theme.textSecondary}
              selectionColor={theme.accent}
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="search"
              style={[styles.searchInput, { color: theme.text }]}
            />
          </View>

          <ThemedText type="bodySm" themeColor="textSecondary">
            {filtered.length} dari {labs.length} laboratorium
          </ThemedText>
        </View>
      }
      renderItem={({ item }) => <AslabLabCard lab={item} />}
      ListEmptyComponent={
        <EmptyState
          title="Laboratorium tidak ditemukan"
          hint="Gunakan tombol Bulk Insert Lab di atas untuk menambahkan laboratorium."
          actionLabel="Bulk Insert Lab"
          onAction={() => router.push('/aslab/lab/bulk-lab')}
        />
      }
    />
  );
}

function AslabLabCard({ lab }: { lab: Laboratory }) {
  const theme = useTheme();
  const policy = getLabPolicySnapshot(lab);

  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push({ pathname: '/aslab/lab/[id]', params: { id: lab.id } })}
      style={({ pressed }) => pressed && styles.pressed}>
      <Card style={styles.card}>
        <View style={styles.cardHeader}>
          <ThemedText type="titleMd" themeColor="onSurface" style={styles.cardTitle}>
            {lab.name}
          </ThemedText>
          <ThemedText type="monoSm" themeColor="onSurfaceSecondary">
            {lab.code}
          </ThemedText>
        </View>
        <ThemedText type="bodySm" themeColor="onSurfaceSecondary">
          {lab.building}
          {policy.courseName ? ` · ${policy.courseName}` : ''}
        </ThemedText>
        <View style={[styles.metaBar, { backgroundColor: theme.surfaceAlt }]}>
          <ThemedText type="monoSm" themeColor="onSurfaceAlt">
            Radius {lab.radius}m · Grace {policy.gracePeriodMinutes}m · Denda Rp
            {policy.fineAmount.toLocaleString('id-ID')}
          </ThemedText>
        </View>
      </Card>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: {
    padding: Spacing.three,
    gap: Spacing.md,
    maxWidth: MaxContentWidth,
    width: '100%',
    alignSelf: 'center',
  },
  header: {
    gap: Spacing.md,
  },
  heading: {
    gap: Spacing.one,
  },
  actionGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  gridBtn: {
    flexBasis: '48%',
    flexGrow: 1,
    minHeight: 44,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: Radius.md,
    borderWidth: 1,
    paddingHorizontal: Spacing.md,
  },
  searchInput: {
    flex: 1,
    minHeight: 44,
    fontSize: 14,
  },
  card: {
    gap: Spacing.one,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: Spacing.two,
  },
  cardTitle: {
    flex: 1,
  },
  metaBar: {
    paddingVertical: Spacing.one,
    paddingHorizontal: Spacing.two,
    borderRadius: Radius.sm,
    marginTop: Spacing.one,
  },
  pressed: {
    opacity: 0.8,
  },
});
