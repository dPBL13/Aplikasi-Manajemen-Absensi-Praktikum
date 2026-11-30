import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { ActionButton } from '@/components/action-button';
import { Card } from '@/components/card';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/**
 * INTERACTIVE SCROLLVIEW STAGING LIST (LL-04, LL-05, SRS-06).
 *
 * Menampilkan tiap baris data bulk insert di dalam ScrollView interaktif:
 * - Accept / Deny per baris
 * - Edit / Isi kolom yang masih kosong secara langsung
 * - Indikator validasi per baris sebelum disimpan ke Firestore
 */

export interface StagingColumnDef {
  key: string;
  label: string;
  placeholder?: string;
  required?: boolean;
  keyboardType?: 'default' | 'numeric';
}

export interface StagingRowItem {
  localId: string;
  decision: 'accept' | 'deny';
  values: Record<string, string>;
}

interface BulkStagingListProps {
  rows: StagingRowItem[];
  columns: StagingColumnDef[];
  validateRow: (values: Record<string, string>) => string | null;
  onChangeRows: (next: StagingRowItem[]) => void;
}

export function BulkStagingList({
  rows,
  columns,
  validateRow,
  onChangeRows,
}: BulkStagingListProps) {
  const theme = useTheme();
  const [editingId, setEditingId] = useState<string | null>(null);

  const toggleDecision = (localId: string, decision: 'accept' | 'deny') => {
    onChangeRows(rows.map((r) => (r.localId === localId ? { ...r, decision } : r)));
  };

  const updateCell = (localId: string, key: string, value: string) => {
    onChangeRows(
      rows.map((r) =>
        r.localId === localId ? { ...r, values: { ...r.values, [key]: value } } : r,
      ),
    );
  };

  const removeRow = (localId: string) => {
    onChangeRows(rows.filter((r) => r.localId !== localId));
  };

  const acceptAllValid = () => {
    onChangeRows(
      rows.map((r) => ({
        ...r,
        decision: validateRow(r.values) === null ? 'accept' : 'deny',
      })),
    );
  };

  if (rows.length === 0) {
    return null;
  }

  const acceptedCount = rows.filter((r) => r.decision === 'accept').length;

  return (
    <Card style={styles.container}>
      <View style={styles.topBar}>
        <View style={styles.topText}>
          <ThemedText type="titleMd" themeColor="onSurface">
            Staging Data ({rows.length} baris)
          </ThemedText>
          <ThemedText type="bodySm" themeColor="onSurfaceSecondary">
            Disetujui: {acceptedCount} · Ditolak: {rows.length - acceptedCount}
          </ThemedText>
        </View>
        <ActionButton label="Accept Valid" tone="secondary" onPress={acceptAllValid} />
      </View>

      <ScrollView
        nestedScrollEnabled
        style={styles.scrollArea}
        contentContainerStyle={styles.scrollContent}>
        {rows.map((row, index) => {
          const errorMsg = validateRow(row.values);
          const isEditing = editingId === row.localId;
          const isAccepted = row.decision === 'accept';
          const missingRequiredCount = columns.filter(
            (c) => c.required && !(row.values[c.key] ?? '').trim(),
          ).length;

          return (
            <View
              key={row.localId}
              style={[
                styles.rowCard,
                {
                  backgroundColor: theme.surfaceAlt,
                  borderColor: errorMsg ? theme.dangerBorder : theme.border,
                },
              ]}>
              <View style={styles.rowHeader}>
                <ThemedText type="labelLg" themeColor="onSurfaceAlt">
                  Baris #{index + 1}
                </ThemedText>
                <View style={styles.badgeRow}>
                  <View
                    style={[
                      styles.pill,
                      {
                        backgroundColor: isAccepted
                          ? theme.successBackground
                          : theme.dangerBackground,
                      },
                    ]}>
                    <ThemedText
                      type="labelSm"
                      style={{ color: isAccepted ? theme.success : theme.danger }}>
                      {isAccepted ? 'Diterima' : 'Ditolak'}
                    </ThemedText>
                  </View>
                  {missingRequiredCount > 0 ? (
                    <View style={[styles.pill, { backgroundColor: theme.dangerBackground }]}>
                      <ThemedText type="labelSm" style={{ color: theme.danger }}>
                        {missingRequiredCount} kosong
                      </ThemedText>
                    </View>
                  ) : null}
                </View>
              </View>

              <View style={styles.summaryGrid}>
                {columns.map((col) => {
                  const val = (row.values[col.key] ?? '').trim();
                  return (
                    <View key={col.key} style={styles.summaryItem}>
                      <ThemedText type="labelSm" themeColor="onSurfaceSecondary">
                        {col.label}
                        {col.required ? ' *' : ''}
                      </ThemedText>
                      <ThemedText
                        type="monoSm"
                        style={{
                          color: !val && col.required ? theme.danger : theme.onSurfaceAlt,
                        }}>
                        {val || '(kosong)'}
                      </ThemedText>
                    </View>
                  );
                })}
              </View>

              {errorMsg ? (
                <View
                  style={[
                    styles.errorBox,
                    { backgroundColor: theme.dangerBackground, borderColor: theme.dangerBorder },
                  ]}>
                  <ThemedText type="bodySm" style={{ color: theme.danger }}>
                    {errorMsg}
                  </ThemedText>
                </View>
              ) : null}

              {isEditing ? (
                <View style={styles.editForm}>
                  {columns.map((col) => (
                    <View key={col.key} style={styles.fieldGroup}>
                      <ThemedText type="labelSm" themeColor="onSurfaceAlt">
                        {col.label}
                        {col.required ? ' *' : ''}
                      </ThemedText>
                      <TextInput
                        value={row.values[col.key] ?? ''}
                        onChangeText={(text) => updateCell(row.localId, col.key, text)}
                        placeholder={col.placeholder ?? `Isi ${col.label}`}
                        placeholderTextColor={theme.onSurfaceSecondary}
                        keyboardType={col.keyboardType === 'numeric' ? 'numeric' : 'default'}
                        style={[
                          styles.input,
                          {
                            backgroundColor: theme.backgroundElement,
                            borderColor: theme.border,
                            color: theme.onSurface,
                          },
                        ]}
                      />
                    </View>
                  ))}
                </View>
              ) : null}

              <View style={styles.rowActions}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => toggleDecision(row.localId, 'accept')}
                  style={[
                    styles.miniBtn,
                    {
                      backgroundColor: isAccepted ? theme.accent : theme.backgroundElement,
                      borderColor: theme.border,
                    },
                  ]}>
                  <ThemedText
                    type="labelSm"
                    style={{ color: isAccepted ? theme.accentText : theme.onSurface }}>
                    Accept
                  </ThemedText>
                </Pressable>

                <Pressable
                  accessibilityRole="button"
                  onPress={() => toggleDecision(row.localId, 'deny')}
                  style={[
                    styles.miniBtn,
                    {
                      backgroundColor: !isAccepted ? theme.dangerBackground : theme.backgroundElement,
                      borderColor: !isAccepted ? theme.dangerBorder : theme.border,
                    },
                  ]}>
                  <ThemedText
                    type="labelSm"
                    style={{ color: !isAccepted ? theme.danger : theme.onSurface }}>
                    Deny
                  </ThemedText>
                </Pressable>

                <Pressable
                  accessibilityRole="button"
                  onPress={() => setEditingId(isEditing ? null : row.localId)}
                  style={[
                    styles.miniBtn,
                    {
                      backgroundColor: theme.backgroundElement,
                      borderColor: theme.border,
                    },
                  ]}>
                  <ThemedText type="labelSm" themeColor="onSurface">
                    {isEditing ? 'Selesai Edit' : 'Edit / Isi'}
                  </ThemedText>
                </Pressable>

                <Pressable
                  accessibilityRole="button"
                  onPress={() => removeRow(row.localId)}
                  style={[
                    styles.miniBtn,
                    {
                      backgroundColor: theme.dangerBackground,
                      borderColor: theme.dangerBorder,
                    },
                  ]}>
                  <ThemedText type="labelSm" style={{ color: theme.danger }}>
                    Hapus
                  </ThemedText>
                </Pressable>
              </View>
            </View>
          );
        })}
      </ScrollView>
    </Card>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: Spacing.two,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
    flexWrap: 'wrap',
  },
  topText: {
    gap: Spacing.one,
  },
  scrollArea: {
    maxHeight: 420,
  },
  scrollContent: {
    gap: Spacing.two,
  },
  rowCard: {
    padding: Spacing.md,
    borderRadius: Radius.md,
    borderWidth: 1,
    gap: Spacing.two,
  },
  rowHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: Spacing.two,
  },
  badgeRow: {
    flexDirection: 'row',
    gap: Spacing.one,
  },
  pill: {
    paddingHorizontal: Spacing.two,
    paddingVertical: 2,
    borderRadius: Radius.full,
  },
  summaryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  summaryItem: {
    minWidth: '45%',
    gap: 2,
  },
  errorBox: {
    padding: Spacing.two,
    borderRadius: Radius.sm,
    borderWidth: 1,
  },
  editForm: {
    gap: Spacing.two,
    paddingTop: Spacing.one,
  },
  fieldGroup: {
    gap: 4,
  },
  input: {
    borderWidth: 1,
    borderRadius: Radius.sm,
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.one,
    fontSize: 13,
  },
  rowActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.one,
  },
  miniBtn: {
    paddingHorizontal: Spacing.two,
    paddingVertical: 6,
    borderRadius: Radius.sm,
    borderWidth: 1,
  },
});
