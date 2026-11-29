import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet } from 'react-native';

import { ActionButton } from '@/components/action-button';
import { BottomSheetModal } from '@/components/bottom-sheet-modal';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { LabMember, Laboratory } from '@/types/domain';

interface MemberTransferModalProps {
  visible: boolean;
  member: LabMember | null;
  labs: Laboratory[];
  onClose: () => void;
  onConfirm: (memberId: string, toLabId: string) => Promise<void>;
}

/**
 * Modal pemilihan laboratorium tujuan untuk memindahkan praktikan/asprak (LL-06, SRS-07).
 * Tidak mengubah jadwal sesi praktikum.
 */
export function MemberTransferModal({
  visible,
  member,
  labs,
  onClose,
  onConfirm,
}: MemberTransferModalProps) {
  const theme = useTheme();
  const [selectedLabId, setSelectedLabId] = useState<string>('');
  const [busy, setBusy] = useState(false);

  if (!member) return null;

  const candidateLabs = labs.filter((l) => l.id !== member.laboratoryId);
  const currentLab = labs.find((l) => l.id === member.laboratoryId);

  const handleConfirm = async () => {
    if (!selectedLabId) return;
    setBusy(true);
    await onConfirm(member.id, selectedLabId);
    setBusy(false);
    setSelectedLabId('');
  };

  return (
    <BottomSheetModal
      visible={visible}
      title={`Pindahkan ${member.name}`}
      description={`Peran: ${member.role.toUpperCase()} · Asal: ${currentLab?.name ?? member.laboratoryId}. Jadwal praktikum tidak akan diubah.`}
      onClose={() => {
        setSelectedLabId('');
        onClose();
      }}>
      <ScrollView style={styles.list} contentContainerStyle={styles.listContent}>
        {candidateLabs.length === 0 ? (
          <ThemedText type="bodySm" themeColor="onSurfaceSecondary">
            Tidak ada laboratorium lain yang tersedia sebagai tujuan.
          </ThemedText>
        ) : (
          candidateLabs.map((lab) => {
            const active = selectedLabId === lab.id;
            return (
              <Pressable
                key={lab.id}
                accessibilityRole="button"
                onPress={() => setSelectedLabId(lab.id)}
                style={[
                  styles.labOption,
                  {
                    backgroundColor: active ? theme.accent : theme.surfaceAlt,
                    borderColor: active ? theme.accentPressed : theme.border,
                  },
                ]}>
                <ThemedText
                  type="labelLg"
                  style={{ color: active ? theme.accentText : theme.onSurface }}>
                  {lab.code} — {lab.name}
                </ThemedText>
                <ThemedText
                  type="bodySm"
                  style={{ color: active ? theme.accentText : theme.onSurfaceSecondary }}>
                  {lab.building}
                </ThemedText>
              </Pressable>
            );
          })
        )}
      </ScrollView>

      <ActionButton
        label={busy ? 'Memindahkan...' : 'Konfirmasi Perpindahan'}
        disabled={!selectedLabId || busy}
        onPress={() => void handleConfirm()}
      />
      <ActionButton
        label="Batal"
        tone="secondary"
        onPress={() => {
          setSelectedLabId('');
          onClose();
        }}
      />
    </BottomSheetModal>
  );
}

const styles = StyleSheet.create({
  list: {
    maxHeight: 240,
  },
  listContent: {
    gap: Spacing.two,
  },
  labOption: {
    padding: Spacing.md,
    borderRadius: Radius.md,
    borderWidth: 1,
    gap: 2,
  },
});
