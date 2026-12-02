import { Platform, Share } from 'react-native';

/**
 * GENERATOR & PARSER TEMPLATE BULK INSERT (LL-03, SRS-03).
 *
 * Menyediakan 3 template CSV terpisah untuk:
 * 1. Laboratorium (`lab`)
 * 2. Praktikan (`praktikan`)
 * 3. Asprak (`asprak`)
 */

export type BulkTemplateKind = 'lab' | 'praktikan' | 'asprak';

export interface BulkTemplateSpec {
  kind: BulkTemplateKind;
  title: string;
  filename: string;
  headers: string[];
  sampleCsv: string;
  description: string;
}

export const BULK_TEMPLATES: Record<BulkTemplateKind, BulkTemplateSpec> = {
  lab: {
    kind: 'lab',
    title: 'Template Bulk Insert Laboratorium',
    filename: 'template-bulk-laboratorium.csv',
    headers: [
      'name',
      'code',
      'building',
      'latitude',
      'longitude',
      'radius',
      'gracePeriodMinutes',
      'fineAmount',
      'capacity',
    ],
    sampleCsv: [
      'name,code,building,latitude,longitude,radius,gracePeriodMinutes,fineAmount,capacity',
      'Laboratorium Pemrograman A,LAB-PROG-A,Gedung E Lantai 2,-7.0498,110.4391,50,15,10000,40',
      'Laboratorium Pemrograman B,LAB-PROG-B,Gedung E Lantai 3,-7.0499,110.4393,60,10,15000,35',
    ].join('\n'),
    description: 'Kolom wajib: name, code, building, latitude, longitude, radius (15-200).',
  },
  praktikan: {
    kind: 'praktikan',
    title: 'Template Bulk Insert Praktikan',
    filename: 'template-bulk-praktikan.csv',
    headers: ['name', 'nim', 'email', 'courseName'],
    sampleCsv: [
      'name,nim,email,courseName',
      'Dewi Anggraini,24060122120051,dewi@students.undip.ac.id,Praktikum Pemrograman Mobile',
      'Rizky Maulana,24060122120052,rizky@students.undip.ac.id,Praktikum Pemrograman Mobile',
    ].join('\n'),
    description: 'Kolom wajib: name, nim. Kolom opsional: email, courseName.',
  },
  asprak: {
    kind: 'asprak',
    title: 'Template Bulk Insert Asprak',
    filename: 'template-bulk-asprak.csv',
    headers: ['name', 'nim', 'email', 'courseName'],
    sampleCsv: [
      'name,nim,email,courseName',
      'Fajar Nugroho,24060121120081,fajar@students.undip.ac.id,Praktikum Pemrograman Mobile',
      'Putri Maharani,24060121120082,putri@students.undip.ac.id,Praktikum Pemrograman Mobile',
    ].join('\n'),
    description: 'Kolom wajib: name, nim. Kolom opsional: email, courseName.',
  },
};

export function getTemplateSpec(kind: BulkTemplateKind): BulkTemplateSpec {
  return BULK_TEMPLATES[kind];
}

export function generateTemplateCsv(kind: BulkTemplateKind): string {
  return BULK_TEMPLATES[kind].sampleCsv;
}

/** Mem-parse satu baris CSV dengan dukungan tanda kutip ganda. */
export function splitCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

/** Mengubah teks CSV menjadi array of record berdasarkan header baris pertama. */
export function parseCsvRecords(csvText: string): Record<string, string>[] {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length === 0) return [];

  const headers = splitCsvLine(lines[0]).map((h) => h.trim());
  const rows: Record<string, string>[] = [];

  for (let i = 1; i < lines.length; i += 1) {
    const cols = splitCsvLine(lines[i]);
    const record: Record<string, string> = {};
    headers.forEach((header, index) => {
      record[header] = (cols[index] ?? '').trim();
    });
    rows.push(record);
  }

  return rows;
}

/** Mengunduh file .csv di web atau mengekspor file .csv asli lewat Sharing sheet di mobile. */
export async function downloadOrShareTemplate(
  kind: BulkTemplateKind,
): Promise<{ ok: true; message: string } | { ok: false; reason: string }> {
  const spec = getTemplateSpec(kind);

  try {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      const blob = new Blob([spec.sampleCsv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = spec.filename;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      URL.revokeObjectURL(url);
      return { ok: true, message: `File ${spec.filename} berhasil diunduh.` };
    }

    try {
      const { File, Paths } = await import('expo-file-system');
      const Sharing = await import('expo-sharing');
      const file = new File(Paths.cache, spec.filename);
      file.create({ overwrite: true });
      file.write(spec.sampleCsv);

      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(file.uri, {
          mimeType: 'text/csv',
          dialogTitle: spec.title,
          UTI: 'public.comma-separated-values-text',
        });
      } else {
        await Share.share({
          title: spec.filename,
          url: file.uri,
        });
      }

      return {
        ok: true,
        message: `File ${spec.filename} siap disimpan atau dibuka.`,
      };
    } catch {
      // Fallback jika native module expo-file-system / expo-sharing belum ada di dev-build saat ini
      await Share.share({
        title: spec.filename,
        message: spec.sampleCsv,
      });
      return {
        ok: true,
        message: `Template ${spec.filename} dibagikan (rebuild dev-build untuk ekspor file .csv langsung).`,
      };
    }
  } catch {
    return {
      ok: false,
      reason: 'Gagal mengekspor file template CSV.',
    };
  }
}

export type PickCsvResult =
  | { ok: true; filename: string; content: string }
  | { ok: false; canceled?: boolean; reason?: string };

/** Memilih file .csv dari perangkat/browser dan membaca isinya sebagai teks. */
export async function pickCsvFile(): Promise<PickCsvResult> {
  try {
    const DocumentPicker = await import('expo-document-picker');
    const res = await DocumentPicker.getDocumentAsync({
      type: ['text/csv', 'text/comma-separated-values', 'application/csv', 'text/plain', '*/*'],
      copyToCacheDirectory: true,
      multiple: false,
    });

    if (res.canceled || !res.assets || res.assets.length === 0) {
      return { ok: false, canceled: true };
    }

    const asset = res.assets[0];
    let content = '';
    if (Platform.OS === 'web' && asset.file) {
      content = await asset.file.text();
    } else {
      const { File } = await import('expo-file-system');
      const pickedFile = new File(asset.uri);
      content = await pickedFile.text();
    }

    if (!content.trim()) {
      return { ok: false, reason: `File ${asset.name} kosong.` };
    }

    return { ok: true, filename: asset.name, content };
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg.includes('Cannot find native module')) {
      return {
        ok: false,
        reason:
          'Modul native Upload File belum ada di APK dev-build ini. Silakan rebuild APK (npx expo run:android) atau tempel CSV di kotak teks.',
      };
    }
    return { ok: false, reason: 'Gagal membaca file CSV yang dipilih.' };
  }
}
