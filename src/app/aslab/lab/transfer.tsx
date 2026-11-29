import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { ActionButton } from '@/components/action-button';
import { MemberTransferModal } from '@/components/aslab/member-transfer-modal';
import { Card } from '@/components/card';
import { EmptyState } from '@/components/empty-state';
import { FeedbackBanner, type FeedbackMessage } from '@/components/feedback-banner';
import { ScreenScroll } from '@/components/screen-scroll';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import {
  labRosterService,
  useLabMembers,
  useLabTransfers,
} from '@/services/lab-roster';
import { useLaboratories } from '@/services/laboratory';
import type { LabMember, LabMemberRole } from '@/types/domain';

type RoleFilter = 'all' | LabMemberRole;

const ROLE_CHIPS: { key: RoleFilter; label: string }[] = [
  { key: 'all', label: 'Semua' },
  { key: 'praktikan', label: 'Praktikan' },
  { key: 'asprak', label: 'Asprak' },
];

/**
 * Halaman Perpindahan (Transfer) Praktikan & Asprak Antar-Lab (LL-06, SRS-07).
 * Memindahkan anggota antar laboratorium tanpa mengubah jadwal sesi praktikum.
 */
export default function LabTransferScreen() {
  const theme = useTheme();
  const labs = useLaboratories();
  const members = useLabMembers();
  const transfers = useLabTransfers();

  const [roleFilter, setRoleFilter] = useState<RoleFilter>('all');
  const [query, setQuery] = useState('');
  const [selectedMember, setSelectedMember] = useState<LabMember | null>(null);
  const [feedback, setFeedback] = useState<FeedbackMessage | null>(null);

  const labMap = useMemo(() => {
    const map = new Map<string, string>();
    labs.forEach((l) => map.set(l.id, `${l.code} — ${l.name}`));
    return map;
  }, [labs]);

  const filteredMembers = useMemo(() => {
    const q = query.trim().toLowerCase();
    return members.filter((m) => {
      if (roleFilter !== 'all' && m.role !== roleFilter) return false;
      if (!q) return true;
      const labLabel = labMap.get(m.laboratoryId) ?? m.laboratoryId;
      return [m.name, m.nim, m.courseName ?? '', labLabel]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [members, roleFilter, query, labMap]);

  const handleConfirmTransfer = async (memberId: string, toLabId: string) => {
    const res = await labRosterService.transferMember(memberId, toLabId);
    setSelectedMember(null);
    if (!res.ok) {
      setFeedback({ tone: 'error', message: res.reason });
      return;
    }
    const targetName = labMap.get(toLabId) ?? toLabId;
    setFeedback({
      tone: 'success',
      message: `Anggota berhasil dipindahkan ke ${targetName}. Jadwal praktikum tidak berubah.`,
    });
  };

  return (
    <ScreenScroll>
      <View style={styles.heading}>
        <ThemedText type="headlineLg" themeColor="text">
          Transfer Anggota Antar-Lab
        </ThemedText>
        <ThemedText type="bodyMd" themeColor="textSecondary">
          Pindahkan praktikan maupun asprak ke laboratorium lain tanpa mengubah jadwal praktikum.
        </ThemedText>
      </View>

      {feedback ? <FeedbackBanner {...feedback} onDismiss={() => setFeedback(null)} /> : null}

      <View style={styles.filterRow}>
        {ROLE_CHIPS.map((chip) => {
          const active = roleFilter === chip.key;
          return (
            <Pressable
              key={chip.key}
              accessibilityRole="button"
              onPress={() => setRoleFilter(chip.key)}
              style={[
                styles.chip,
                {
                  backgroundColor: active ? theme.accent : theme.highlight,
                  borderColor: active ? theme.accent : theme.border,
                },
              ]}>
              <ThemedText
                type="labelLg"
                style={{ color: active ? theme.accentText : theme.text }}>
                {chip.label}
              </ThemedText>
            </Pressable>
          );
        })}
      </View>

      <View
        style={[
          styles.searchBox,
          { backgroundColor: theme.highlight, borderColor: theme.border },
        ]}>
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Cari nama, NIM, mata kuliah, atau lab..."
          placeholderTextColor={theme.textSecondary}
          autoCapitalize="none"
          autoCorrect={false}
          style={[styles.searchInput, { color: theme.text }]}
        />
      </View>

      <ThemedText type="bodySm" themeColor="textSecondary">
        Menampilkan {filteredMembers.length} dari {members.length} anggota terdaftar
      </ThemedText>

      {filteredMembers.length === 0 ? (
        <EmptyState
          title="Anggota tidak ditemukan"
          hint="Ubah filter peran atau tambahkan praktikan/asprak melalui menu Bulk Insert."
        />
      ) : (
        filteredMembers.map((member) => {
          const labLabel = labMap.get(member.laboratoryId) ?? member.laboratoryId;
          return (
            <Card key={member.id} style={styles.memberCard}>
              <View style={styles.rowBetween}>
                <View style={styles.flex1}>
                  <ThemedText type="titleMd" themeColor="onSurface">
                    {member.name}
                  </ThemedText>
                  <ThemedText type="monoSm" themeColor="onSurfaceSecondary">
                    NIM: {member.nim}
                  </ThemedText>
                </View>
                <View style={[styles.rolePill, { backgroundColor: theme.surfaceAlt }]}>
                  <ThemedText type="labelSm" themeColor="onSurfaceAlt">
                    {member.role.toUpperCase()}
                  </ThemedText>
                </View>
              </View>

              <View
                style={[
                  styles.labInfo,
                  { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
                ]}>
                <ThemedText type="bodySm" themeColor="onSurfaceAlt">
                  Lab Saat Ini: {labLabel}
                </ThemedText>
                {member.courseName ? (
                  <ThemedText type="bodySm" themeColor="onSurfaceSecondary">
                    {member.courseName}
                  </ThemedText>
                ) : null}
              </View>

              <ActionButton
                label="Pindahkan ke Lab Lain"
                tone="secondary"
                onPress={() => setSelectedMember(member)}
              />
            </Card>
          );
        })
      )}

      {transfers.length > 0 ? (
        <View style={styles.historySection}>
          <ThemedText type="titleMd" themeColor="text">
            Riwayat Perpindahan Terbaru ({transfers.length})
          </ThemedText>
          {transfers.slice(0, 10).map((log) => (
            <Card key={log.id} style={styles.logCard}>
              <ThemedText type="labelLg" themeColor="onSurface">
                {log.memberName} ({log.role.toUpperCase()})
              </ThemedText>
              <ThemedText type="bodySm" themeColor="onSurfaceSecondary">
                {labMap.get(log.fromLabId) ?? log.fromLabId} →{' '}
                {labMap.get(log.toLabId) ?? log.toLabId}
              </ThemedText>
              <ThemedText type="monoSm" themeColor="onSurfaceSecondary">
                NIM {log.nim} · {new Date(log.transferredAt).toLocaleString('id-ID')}
              </ThemedText>
            </Card>
          ))}
        </View>
      ) : null}

      <MemberTransferModal
        visible={selectedMember !== null}
        member={selectedMember}
        labs={labs}
        onClose={() => setSelectedMember(null)}
        onConfirm={handleConfirmTransfer}
      />
    </ScreenScroll>
  );
}

const styles = StyleSheet.create({
  heading: {
    gap: Spacing.one,
  },
  filterRow: {
    flexDirection: 'row',
    gap: Spacing.two,
    flexWrap: 'wrap',
  },
  chip: {
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.one,
    borderRadius: Radius.full,
    borderWidth: 1,
  },
  searchBox: {
    borderRadius: Radius.md,
    borderWidth: 1,
    paddingHorizontal: Spacing.md,
  },
  searchInput: {
    minHeight: 44,
    fontSize: 14,
  },
  memberCard: {
    gap: Spacing.two,
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: Spacing.two,
  },
  flex1: {
    flex: 1,
    gap: 2,
  },
  rolePill: {
    paddingHorizontal: Spacing.two,
    paddingVertical: 4,
    borderRadius: Radius.full,
  },
  labInfo: {
    padding: Spacing.md,
    borderRadius: Radius.md,
    borderWidth: 1,
    gap: 2,
  },
  historySection: {
    gap: Spacing.two,
    marginTop: Spacing.two,
  },
  logCard: {
    gap: 2,
  },
});
