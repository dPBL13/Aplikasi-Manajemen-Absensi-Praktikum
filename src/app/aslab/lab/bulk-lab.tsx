import { router } from 'expo-router';
import { useState } from 'react';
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
import { FormField } from '@/components/form-field';
import { ScreenScroll } from '@/components/screen-scroll';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import {
  DEFAULT_FINE_AMOUNT_IDR,
  DEFAULT_GRACE_PERIOD_MINUTES,
  aslabLabService,
  validateLabPolicyInput,
  type BulkLabRowInput,
} from '@/services/aslab-lab';
import { LAB_RADIUS_DEFAULT, firstError, validateLaboratoryInput } from '@/services/laboratory';
import { parseCsvRecords } from '@/utils/bulk-template-generator';

const LAB_COLUMNS: StagingColumnDef[] = [
  { key: 'name', label: 'Nama Lab', placeholder: 'Laboratorium Pemrograman A', required: true },
  { key: 'code', label: 'Kode Lab', placeholder: 'LAB-PROG-A', required: true },
  { key: 'building', label: 'Gedung / Lantai', placeholder: 'Gedung E Lantai 2', required: true },
  { key: 'latitude', label: 'Latitude', placeholder: '-7.0498', required: true, keyboardType: 'numeric' },
  { key: 'longitude', label: 'Longitude', placeholder: '110.4391', required: true, keyboardType: 'numeric' },
  { key: 'radius', label: 'Radius (m)', placeholder: '50', required: true, keyboardType: 'numeric' },
  {
    key: 'gracePeriodMinutes',
    label: 'Grace Period (menit)',
    placeholder: String(DEFAULT_GRACE_PERIOD_MINUTES),
    keyboardType: 'numeric',
  },
  {
    key: 'fineAmount',
    label: 'Denda (Rp)',
    placeholder: String(DEFAULT_FINE_AMOUNT_IDR),
    keyboardType: 'numeric',
  },
  { key: 'capacity', label: 'Kapasitas', placeholder: '40', keyboardType: 'numeric' },
];

function parseNumericField(raw: string | undefined): number {
  return Number((raw ?? '').trim().replace(',', '.'));
}

function toLabRowInput(values: Record<string, string>, fallbackCourse: string): BulkLabRowInput {
  const graceRaw = (values.gracePeriodMinutes ?? '').trim();
  const fineRaw = (values.fineAmount ?? '').trim();
  const capRaw = (values.capacity ?? '').trim();

  return {
    name: values.name ?? '',
    code: values.code ?? '',
    building: values.building ?? '',
    latitude: parseNumericField(values.latitude),
    longitude: parseNumericField(values.longitude),
    radius: (values.radius ?? '').trim() ? parseNumericField(values.radius) : LAB_RADIUS_DEFAULT,
    courseName: fallbackCourse.trim() || undefined,
    gracePeriodMinutes: graceRaw ? Math.round(parseNumericField(graceRaw)) : DEFAULT_GRACE_PERIOD_MINUTES,
    fineAmount: fineRaw ? parseNumericField(fineRaw) : DEFAULT_FINE_AMOUNT_IDR,
    capacity: capRaw ? Math.round(parseNumericField(capRaw)) : undefined,
  };
}

function validateLabStagingRow(values: Record<string, string>): string | null {
  const input = toLabRowInput(values, 'Temp');
  const labErrors = validateLaboratoryInput(input);
  const firstLabErr = firstError(labErrors);
  if (firstLabErr) return firstLabErr;

  return validateLabPolicyInput({
    courseName: input.courseName,
    gracePeriodMinutes: input.gracePeriodMinutes ?? DEFAULT_GRACE_PERIOD_MINUTES,
    fineAmount: input.fineAmount ?? DEFAULT_FINE_AMOUNT_IDR,
  });
}

function makeLocalId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

/**
 * Halaman Bulk / Single Insert Laboratorium per Mata Kuliah (LL-04, SRS-04, SRS-06).
 */
export default function BulkLabScreen() {
  const theme = useTheme();
  const [courseName, setCourseName] = useState('');
  const [csvText, setCsvText] = useState('');
  const [rows, setRows] = useState<StagingRowItem[]>([]);
  const [feedback, setFeedback] = useState<FeedbackMessage | null>(null);
  const [busy, setBusy] = useState(false);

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
        code: rec.code ?? '',
        building: rec.building ?? '',
        latitude: rec.latitude ?? '',
        longitude: rec.longitude ?? '',
        radius: rec.radius ?? String(LAB_RADIUS_DEFAULT),
        gracePeriodMinutes: rec.gracePeriodMinutes ?? String(DEFAULT_GRACE_PERIOD_MINUTES),
        fineAmount: rec.fineAmount ?? String(DEFAULT_FINE_AMOUNT_IDR),
        capacity: rec.capacity ?? '',
      };
      return {
        localId: makeLocalId('lab-row'),
        decision: validateLabStagingRow(values) === null ? 'accept' : 'deny',
        values,
      };
    });

    setRows((prev) => [...prev, ...staged]);
    setFeedback({
      tone: 'success',
      message: `${staged.length} baris laboratorium dimuat ke staging list.`,
    });
  };

  const handleLoadSample = (sampleCsv: string) => {
    setCsvText(sampleCsv);
    stageFromCsv(sampleCsv);
  };

  const handleAddSingleRow = () => {
    const emptyRow: StagingRowItem = {
      localId: makeLocalId('lab-single'),
      decision: 'accept',
      values: {
        name: '',
        code: '',
        building: '',
        latitude: '-7.0498',
        longitude: '110.4391',
        radius: String(LAB_RADIUS_DEFAULT),
        gracePeriodMinutes: String(DEFAULT_GRACE_PERIOD_MINUTES),
        fineAmount: String(DEFAULT_FINE_AMOUNT_IDR),
        capacity: '',
      },
    };
    setRows((prev) => [emptyRow, ...prev]);
    setFeedback({
      tone: 'success',
      message: '1 baris kosong ditambahkan. Tekan "Edit / Isi" pada baris untuk melengkapi data.',
    });
  };

  const handleCommit = async () => {
    if (!courseName.trim()) {
      setFeedback({
        tone: 'error',
        message: 'Nama mata kuliah wajib diisi sebelum menyimpan laboratorium.',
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
      const err = validateLabStagingRow(accepted[i].values);
      if (err) {
        setFeedback({
          tone: 'error',
          message: `Baris disetujui #${i + 1} belum valid: ${err}`,
        });
        return;
      }
    }

    setBusy(true);
    const payload = accepted.map((r) => toLabRowInput(r.values, courseName));
    const res = await aslabLabService.bulkCreateLaboratories(courseName, payload);
    setBusy(false);

    if (!res.ok) {
      setFeedback({ tone: 'error', message: res.reason });
      return;
    }

    setFeedback({
      tone: 'success',
      message: `${res.createdCount ?? payload.length} laboratorium untuk ${courseName.trim()} berhasil disimpan.`,
    });
    setRows((prev) => prev.filter((r) => r.decision !== 'accept'));
    setTimeout(() => router.back(), 500);
  };

  const acceptedCount = rows.filter((r) => r.decision === 'accept').length;

  return (
    <ScreenScroll>
      <View style={styles.heading}>
        <ThemedText type="headlineLg" themeColor="text">
          Bulk / Single Insert Laboratorium
        </ThemedText>
        <ThemedText type="bodyMd" themeColor="textSecondary">
          Buat banyak laboratorium sekaligus untuk satu mata kuliah, atau tambahkan satu per satu lewat staging list.
        </ThemedText>
      </View>

      {feedback ? <FeedbackBanner {...feedback} onDismiss={() => setFeedback(null)} /> : null}

      <TemplateDownloadBar
        kind="lab"
        onLoadSample={handleLoadSample}
        onFeedback={setFeedback}
      />

      <Card style={styles.card}>
        <ThemedText type="titleMd" themeColor="onSurface">
          1. Mata Kuliah & Sumber Data
        </ThemedText>
        <FormField
          label="Mata Kuliah Pengampu *"
          placeholder="Contoh: Praktikum Pemrograman Mobile"
          value={courseName}
          onChangeText={setCourseName}
          hint="Seluruh laboratorium yang dibuat pada batch ini akan terhubung ke mata kuliah ini."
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
            placeholder="Tempel isi file CSV sesuai header template di atas..."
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
        columns={LAB_COLUMNS}
        validateRow={validateLabStagingRow}
        onChangeRows={setRows}
      />

      {rows.length > 0 ? (
        <ActionButton
          label={busy ? 'Menyimpan...' : `Simpan ${acceptedCount} Laboratorium Disetujui`}
          disabled={busy || acceptedCount === 0}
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
