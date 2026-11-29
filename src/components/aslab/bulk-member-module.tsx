import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { ActionButton } from '@/components/action-button';
import {
  BulkStagingList,
  type StagingColumnDef,
  type StagingRowItem,
} from '@/components/aslab/bulk-staging-list';
import { TemplateDownloadBar } from '@/components/aslab/template-download-bar';
import { Card } from '@/components/card';
import { FeedbackBanner, type FeedbackMessage } from '@/components/feedback-banner';
import { ScreenScroll } from '@/components/screen-scroll';
import { SelectField } from '@/components/select-field';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import {
  labRosterService,
  validateMemberRow,
  type BulkMemberRowInput,
} from '@/services/lab-roster';
import { useLaboratories } from '@/services/laboratory';
import type { LabMemberRole } from '@/types/domain';
import { parseCsvRecords } from '@/utils/bulk-template-generator';

const MEMBER_COLUMNS: StagingColumnDef[] = [
  { key: 'name', label: 'Nama Lengkap', placeholder: 'Dewi Anggraini', required: true },
  { key: 'nim', label: 'NIM', placeholder: '24060122120051', required: true },
  { key: 'email', label: 'Email (opsional)', placeholder: 'nama@students.undip.ac.id' },
  { key: 'courseName', label: 'Mata Kuliah (opsional)', placeholder: 'Praktikum Pemrograman Mobile' },
];

function toMemberRowInput(values: Record<string, string>): BulkMemberRowInput {
  return {
    name: values.name ?? '',
    nim: values.nim ?? '',
    email: values.email ?? '',
    courseName: values.courseName ?? '',
  };
}

function validateMemberStagingRow(values: Record<string, string>): string | null {
  return validateMemberRow(toMemberRowInput(values));
}

function makeLocalId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

interface BulkMemberModuleProps {
  role: LabMemberRole;
}

/**
 * Modul Bulk / Single Insert Praktikan & Asprak (LL-05, SRS-05, SRS-06).
 * Dipakai oleh dua rute terpisah (`bulk-praktikan` dan `bulk-asprak`).
 */
export function BulkMemberModule({ role }: BulkMemberModuleProps) {
  const theme = useTheme();
  const labs = useLaboratories();

  const roleLabel = role === 'praktikan' ? 'Praktikan' : 'Asprak';
  const [selectedLabId, setSelectedLabId] = useState<string>(labs[0]?.id ?? '');
  const [csvText, setCsvText] = useState('');
  const [rows, setRows] = useState<StagingRowItem[]>([]);
  const [feedback, setFeedback] = useState<FeedbackMessage | null>(null);
  const [busy, setBusy] = useState(false);

  const labOptions = useMemo(
    () =>
      labs.map((lab) => ({
        label: `${lab.code} — ${lab.name}`,
        value: lab.id,
      })),
    [labs],
  );

  const effectiveLabId = selectedLabId || labs[0]?.id || '';

  const stageFromCsv = (rawCsv: string) => {
    const records = parseCsvRecords(rawCsv);
    if (records.length === 0) {
      setFeedback({
        tone: 'error',
        message: 'Data CSV kosong atau header tidak ditemukan. Muat contoh CSV atau tempel data valid.',
      });
      return;
    }

    const staged: StagingRowItem[] = records.map((rec) => {
      const values: Record<string, string> = {
        name: rec.name ?? '',
        nim: rec.nim ?? '',
        email: rec.email ?? '',
        courseName: rec.courseName ?? '',
      };
      return {
        localId: makeLocalId(`${role}-row`),
        decision: validateMemberStagingRow(values) === null ? 'accept' : 'deny',
        values,
      };
    });

    setRows((prev) => [...prev, ...staged]);
    setFeedback({
      tone: 'success',
      message: `${staged.length} baris ${roleLabel} dimuat ke staging list.`,
    });
  };

  const handleLoadSample = (sampleCsv: string) => {
    setCsvText(sampleCsv);
    stageFromCsv(sampleCsv);
  };

  const handleAddSingleRow = () => {
    const emptyRow: StagingRowItem = {
      localId: makeLocalId(`${role}-single`),
      decision: 'accept',
      values: {
        name: '',
        nim: '',
        email: '',
        courseName: '',
      },
    };
    setRows((prev) => [emptyRow, ...prev]);
    setFeedback({
      tone: 'success',
      message: `1 baris ${roleLabel} ditambahkan. Tekan "Edit / Isi" untuk melengkapi kolom.`,
    });
  };

  const handleCommit = async () => {
    if (!effectiveLabId) {
      setFeedback({
        tone: 'error',
        message: 'Pilih laboratorium tujuan terlebih dahulu.',
      });
      return;
    }

    const accepted = rows.filter((r) => r.decision === 'accept');
    if (accepted.length === 0) {
      setFeedback({
        tone: 'error',
        message: 'Pilih minimal 1 baris dengan status Accept untuk disimpan.',
      });
      return;
    }

    for (let i = 0; i < accepted.length; i += 1) {
      const err = validateMemberStagingRow(accepted[i].values);
      if (err) {
        setFeedback({
          tone: 'error',
          message: `Baris disetujui #${i + 1} belum valid: ${err}`,
        });
        return;
      }
    }

    setBusy(true);
    const payload = accepted.map((r) => toMemberRowInput(r.values));
    const res = await labRosterService.bulkInsertMembers(effectiveLabId, role, payload);
    setBusy(false);

    if (!res.ok) {
      setFeedback({ tone: 'error', message: res.reason });
      return;
    }

    setFeedback({
      tone: 'success',
      message: `${res.insertedCount ?? payload.length} ${roleLabel} berhasil dimasukkan ke laboratorium tujuan.`,
    });
    setRows((prev) => prev.filter((r) => r.decision !== 'accept'));
    setTimeout(() => router.back(), 500);
  };

  const acceptedCount = rows.filter((r) => r.decision === 'accept').length;

  return (
    <ScreenScroll>
      <View style={styles.heading}>
        <ThemedText type="headlineLg" themeColor="text">
          Bulk / Single Insert {roleLabel}
        </ThemedText>
        <ThemedText type="bodyMd" themeColor="textSecondary">
          Masukkan data {roleLabel.toLowerCase()} ke laboratorium tertentu melalui CSV atau tambah satu per satu.
        </ThemedText>
      </View>

      {feedback ? <FeedbackBanner {...feedback} onDismiss={() => setFeedback(null)} /> : null}

      <TemplateDownloadBar
        kind={role}
        onLoadSample={handleLoadSample}
        onFeedback={setFeedback}
      />

      <Card style={styles.card}>
        <ThemedText type="titleMd" themeColor="onSurface">
          1. Laboratorium Tujuan & Sumber Data
        </ThemedText>
        <SelectField
          label="Laboratorium Tujuan *"
          value={effectiveLabId}
          placeholder="Pilih laboratorium tujuan"
          options={labOptions}
          onSelect={setSelectedLabId}
          hint="Seluruh baris yang disetujui akan didaftarkan ke laboratorium ini."
        />

        <View style={styles.csvGroup}>
          <ThemedText type="labelSm" themeColor="onSurface">
            Tempel Data CSV (opsional jika menggunakan Single Insert)
          </ThemedText>
          <TextInput
            value={csvText}
            onChangeText={setCsvText}
            multiline
            numberOfLines={5}
            textAlignVertical="top"
            placeholder={`Tempel isi file CSV ${roleLabel.toLowerCase()} sesuai header template...`}
            placeholderTextColor={theme.onSurfaceSecondary}
            autoCapitalize="none"
            autoCorrect={false}
            style={[
              styles.csvInput,
              {
                backgroundColor: theme.surfaceAlt,
                borderColor: theme.border,
                color: theme.onSurface,
              },
            ]}
          />
        </View>

        <View style={styles.rowBtns}>
          <ActionButton
            label="Parse CSV ke Staging"
            tone="secondary"
            onPress={() => stageFromCsv(csvText)}
            style={styles.flexBtn}
          />
          <ActionButton
            label="+ Single Insert Baris"
            tone="primary"
            onPress={handleAddSingleRow}
            style={styles.flexBtn}
          />
        </View>
      </Card>

      <BulkStagingList
        rows={rows}
        columns={MEMBER_COLUMNS}
        validateRow={validateMemberStagingRow}
        onChangeRows={setRows}
      />

      {rows.length > 0 ? (
        <ActionButton
          label={busy ? 'Menyimpan...' : `Simpan ${acceptedCount} ${roleLabel} Disetujui`}
          disabled={busy || acceptedCount === 0 || !effectiveLabId}
          onPress={() => void handleCommit()}
        />
      ) : null}
    </ScreenScroll>
  );
}

const styles = StyleSheet.create({
  heading: {
    gap: Spacing.one,
  },
  card: {
    gap: Spacing.two,
  },
  csvGroup: {
    gap: Spacing.one,
  },
  csvInput: {
    minHeight: 110,
    borderWidth: 1,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.two,
    fontSize: 13,
  },
  rowBtns: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  flexBtn: {
    flex: 1,
    minWidth: 140,
  },
});
