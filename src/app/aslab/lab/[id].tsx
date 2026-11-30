import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ActionButton } from '@/components/action-button';
import { BottomSheetModal } from '@/components/bottom-sheet-modal';
import { Card } from '@/components/card';
import { EmptyState } from '@/components/empty-state';
import { FeedbackBanner, type FeedbackMessage } from '@/components/feedback-banner';
import { FormField } from '@/components/form-field';
import { RadiusSlider } from '@/components/maps/radius-slider';
import { ScreenScroll } from '@/components/screen-scroll';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { requestCurrentCoordinate } from '@/hooks/use-user-location';
import {
  aslabLabService,
  getLabPolicySnapshot,
} from '@/services/aslab-lab';
import {
  firstError,
  laboratoryService,
  useLaboratory,
  validateLaboratoryInput,
} from '@/services/laboratory';
import type { FieldErrors } from '@/services/types';

/**
 * Halaman Edit Master Laboratorium & Kebijakan Presensi Aslab (LL-02, SRS-02).
 * Mengatur nama, lokasi, koordinat, radius presensi, grace period keterlambatan, dan nominal denda.
 */
export default function AslabEditLabScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const lab = useLaboratory(id);
  const [confirmDelete, setConfirmDelete] = useState(false);

  if (!lab) {
    return (
      <ScreenScroll>
        <EmptyState
          title="Laboratorium tidak ditemukan"
          hint="Data mungkin sudah dihapus atau belum selesai dimuat."
          actionLabel="Kembali"
          onAction={() => router.back()}
        />
      </ScreenScroll>
    );
  }

  return (
    <AslabEditLabForm
      lab={lab}
      confirmDelete={confirmDelete}
      setConfirmDelete={setConfirmDelete}
    />
  );
}

function AslabEditLabForm({
  lab,
  confirmDelete,
  setConfirmDelete,
}: {
  lab: NonNullable<ReturnType<typeof useLaboratory>>;
  confirmDelete: boolean;
  setConfirmDelete: (v: boolean) => void;
}) {
  const initialPolicy = getLabPolicySnapshot(lab);

  const [name, setName] = useState(lab.name);
  const [code, setCode] = useState(lab.code);
  const [building, setBuilding] = useState(lab.building);
  const [latitude, setLatitude] = useState(String(lab.latitude));
  const [longitude, setLongitude] = useState(String(lab.longitude));
  const [radius, setRadius] = useState(lab.radius);
  const [capacity, setCapacity] = useState(lab.capacity ? String(lab.capacity) : '');
  const [description, setDescription] = useState(lab.description ?? '');

  // Kebijakan Aslab (SRS-02)
  const [courseName, setCourseName] = useState(initialPolicy.courseName ?? '');
  const [graceMinutes, setGraceMinutes] = useState(String(initialPolicy.gracePeriodMinutes));
  const [fineAmount, setFineAmount] = useState(String(initialPolicy.fineAmount));

  const [errors, setErrors] = useState<FieldErrors>({});
  const [feedback, setFeedback] = useState<FeedbackMessage | null>(null);
  const [busy, setBusy] = useState(false);
  const [locating, setLocating] = useState(false);

  const handleUseCurrentLocation = async () => {
    setLocating(true);
    const res = await requestCurrentCoordinate();
    setLocating(false);
    if (!res.ok) {
      setFeedback({ tone: 'error', message: res.reason });
      return;
    }
    if (res.isMocked) {
      setFeedback({ tone: 'error', message: 'Lokasi palsu terdeteksi. Matikan Fake GPS.' });
      return;
    }
    setLatitude(res.coordinate.latitude.toFixed(6));
    setLongitude(res.coordinate.longitude.toFixed(6));
    setFeedback({ tone: 'success', message: 'Koordinat lokasi saat ini berhasil diisi.' });
  };

  const handleSave = async () => {
    const labInput = {
      name,
      code,
      building,
      latitude: Number(latitude.trim().replace(',', '.')),
      longitude: Number(longitude.trim().replace(',', '.')),
      radius,
      capacity: capacity.trim() === '' ? undefined : Number(capacity),
      description,
    };

    const nextErrors = validateLaboratoryInput(labInput);
    const errMsg = firstError(nextErrors);
    if (errMsg) {
      setErrors(nextErrors);
      setFeedback({ tone: 'error', message: errMsg });
      return;
    }

    setBusy(true);
    const result = await aslabLabService.updateLabWithPolicy(lab.id, labInput, {
      courseName,
      gracePeriodMinutes: Number(graceMinutes.trim()),
      fineAmount: Number(fineAmount.trim()),
    });
    setBusy(false);

    if (!result.ok) {
      setFeedback({ tone: 'error', message: result.reason });
      return;
    }

    setFeedback({ tone: 'success', message: 'Data & kebijakan laboratorium berhasil disimpan.' });
    setTimeout(() => router.back(), 450);
  };

  const handleDelete = async () => {
    const res = await laboratoryService.deleteLaboratory(lab.id);
    setConfirmDelete(false);
    if (!res.ok) {
      setFeedback({ tone: 'error', message: res.reason });
      return;
    }
    router.back();
  };

  return (
    <ScreenScroll>
      <View style={styles.heading}>
        <ThemedText type="headlineLg" themeColor="text">
          {lab.name}
        </ThemedText>
        <ThemedText type="monoSm" themeColor="textSecondary">
          {lab.code}
        </ThemedText>
      </View>

      {feedback ? <FeedbackBanner {...feedback} onDismiss={() => setFeedback(null)} /> : null}

      <Card style={styles.card}>
        <ThemedText type="titleMd" themeColor="onSurface">
          Identitas & Lokasi Laboratorium
        </ThemedText>
        <FormField label="Nama Laboratorium" value={name} onChangeText={setName} error={errors.name} />
        <FormField label="Kode Lab" value={code} onChangeText={setCode} error={errors.code} />
        <FormField label="Gedung / Lantai" value={building} onChangeText={setBuilding} error={errors.building} />
        <FormField
          label="Mata Kuliah Pengampu"
          placeholder="Contoh: Praktikum Pemrograman Mobile"
          value={courseName}
          onChangeText={setCourseName}
        />

        <ActionButton
          label={locating ? 'Mengambil GPS...' : 'Gunakan Lokasi Saya Saat Ini'}
          tone="secondary"
          disabled={locating}
          onPress={() => void handleUseCurrentLocation()}
        />

        <FormField label="Latitude" value={latitude} onChangeText={setLatitude} error={errors.latitude} />
        <FormField label="Longitude" value={longitude} onChangeText={setLongitude} error={errors.longitude} />
        <RadiusSlider value={radius} onChange={setRadius} />
        <FormField label="Kapasitas (opsional)" value={capacity} onChangeText={setCapacity} error={errors.capacity} />
        <FormField label="Deskripsi (opsional)" value={description} onChangeText={setDescription} />
      </Card>

      <Card style={styles.card}>
        <ThemedText type="titleMd" themeColor="onSurface">
          Kebijakan Keterlambatan & Denda (SRS-02)
        </ThemedText>
        <FormField
          label="Batas Toleransi / Grace Period (menit)"
          placeholder="15"
          value={graceMinutes}
          onChangeText={setGraceMinutes}
          hint="Presensi melewati batas ini tercatat terlambat (0–120 menit)."
        />
        <FormField
          label="Nominal Denda Keterlambatan (Rp)"
          placeholder="10000"
          value={fineAmount}
          onChangeText={setFineAmount}
          hint="Tagihan denda tetap per kejadian keterlambatan."
        />

        <ActionButton
          label={busy ? 'Menyimpan...' : 'Simpan Perubahan'}
          disabled={busy}
          onPress={() => void handleSave()}
        />
        <ActionButton label="Batal" tone="secondary" onPress={() => router.back()} />
      </Card>

      <ActionButton label="Hapus Laboratorium" tone="danger" onPress={() => setConfirmDelete(true)} />

      <BottomSheetModal
        visible={confirmDelete}
        title="Hapus laboratorium?"
        description="Laboratorium yang masih dipakai sesi belum selesai tidak dapat dihapus."
        onClose={() => setConfirmDelete(false)}>
        <ActionButton label="Ya, hapus" tone="danger" onPress={() => void handleDelete()} />
        <ActionButton label="Batal" tone="secondary" onPress={() => setConfirmDelete(false)} />
      </BottomSheetModal>
    </ScreenScroll>
  );
}

const styles = StyleSheet.create({
  heading: { gap: Spacing.one },
  card: { gap: Spacing.two },
});
