import { describe, expect, it, jest } from '@jest/globals';

import {
  DEFAULT_FINE_AMOUNT_IDR,
  DEFAULT_GRACE_PERIOD_MINUTES,
  aslabLabService,
  labPolicyProvider,
  validateLabPolicyInput,
} from '@/services/aslab-lab';
import { labRosterService, validateMemberRow } from '@/services/lab-roster';
import { laboratoryService } from '@/services/laboratory';
import {
  BULK_TEMPLATES,
  generateTemplateCsv,
  parseCsvRecords,
  splitCsvLine,
} from '@/utils/bulk-template-generator';

jest.mock('expo-document-picker', () => ({
  getDocumentAsync: jest.fn(),
}));

jest.mock('expo-file-system', () => ({
  File: jest.fn(),
  Paths: { cache: 'file:///cache' },
}));

jest.mock('expo-sharing', () => ({
  isAvailableAsync: jest.fn(async () => false),
  shareAsync: jest.fn(),
}));

jest.mock('@react-native-firebase/auth', () => ({
  onAuthStateChanged: jest.fn(() => () => {}),
}));

jest.mock('@react-native-firebase/firestore', () => ({
  collection: jest.fn(),
  doc: jest.fn(),
  onSnapshot: jest.fn(() => () => {}),
  setDoc: jest.fn(),
  updateDoc: jest.fn(),
  writeBatch: jest.fn(() => ({
    set: jest.fn(),
    update: jest.fn(),
    commit: jest.fn(),
  })),
}));

jest.mock('@/services/firebase/config', () => ({
  firebaseAuth: { currentUser: null },
  firestore: {},
}));

jest.mock('@/services/laboratory', () => {
  const actual = jest.requireActual('@/services/laboratory') as Record<string, unknown>;
  const { seedLaboratories } = jest.requireActual('@/data/seed-labs') as typeof import('@/data/seed-labs');
  const { createMockLaboratoryService } = jest.requireActual(
    '@/services/mock/laboratory-mock',
  ) as typeof import('@/services/mock/laboratory-mock');

  const mockLabService = createMockLaboratoryService({
    seed: seedLaboratories,
    getSessions: () => [],
    now: () => new Date('2026-11-29T10:00:00.000Z'),
    actor: 'test-aslab',
  });

  return {
    ...actual,
    laboratoryService: mockLabService,
  };
});

describe('bulk-template-generator (LL-03, SRS-03)', () => {
  it('menyediakan 3 template terpisah untuk lab, praktikan, dan asprak', () => {
    expect(Object.keys(BULK_TEMPLATES).sort()).toEqual(['asprak', 'lab', 'praktikan']);
    expect(BULK_TEMPLATES.lab.filename).toBe('template-bulk-laboratorium.csv');
    expect(BULK_TEMPLATES.praktikan.filename).toBe('template-bulk-praktikan.csv');
    expect(BULK_TEMPLATES.asprak.filename).toBe('template-bulk-asprak.csv');
  });

  it('splitCsvLine menangani tanda kutip ganda dan koma di dalam nilai', () => {
    const cols = splitCsvLine('"Lab A, Lantai 2",LAB-A,"Gedung ""E""",50');
    expect(cols).toEqual(['Lab A, Lantai 2', 'LAB-A', 'Gedung "E"', '50']);
  });

  it('parseCsvRecords mem-parse contoh CSV lab, praktikan, dan asprak dengan benar', () => {
    const labRows = parseCsvRecords(generateTemplateCsv('lab'));
    expect(labRows.length).toBeGreaterThanOrEqual(2);
    expect(labRows[0].code).toBe('LAB-PROG-A');

    const prakRows = parseCsvRecords(generateTemplateCsv('praktikan'));
    expect(prakRows.length).toBeGreaterThanOrEqual(2);
    expect(prakRows[0].nim).toBe('24060122120051');

    const asprakRows = parseCsvRecords(generateTemplateCsv('asprak'));
    expect(asprakRows.length).toBeGreaterThanOrEqual(2);
    expect(asprakRows[0].name).toBe('Fajar Nugroho');
  });
});

describe('aslab-lab & LabPolicyProvider (LL-02, LL-04, SRS-02, SRS-04)', () => {
  it('validateLabPolicyInput menolak nilai di luar rentang', () => {
    expect(validateLabPolicyInput({ gracePeriodMinutes: 15, fineAmount: 10000 })).toBeNull();
    expect(validateLabPolicyInput({ gracePeriodMinutes: -1, fineAmount: 10000 })).not.toBeNull();
    expect(validateLabPolicyInput({ gracePeriodMinutes: 121, fineAmount: 10000 })).not.toBeNull();
    expect(validateLabPolicyInput({ gracePeriodMinutes: 15, fineAmount: -100 })).not.toBeNull();
  });

  it('labPolicyProvider mengembalikan default jika lab tidak ditemukan', async () => {
    const policy = await labPolicyProvider.getSessionPolicy('lab-tidak-ada');
    expect(policy.gracePeriodMinutes).toBe(DEFAULT_GRACE_PERIOD_MINUTES);
    expect(policy.fineAmount).toBe(DEFAULT_FINE_AMOUNT_IDR);
  });

  it('bulkCreateLaboratories menolak mata kuliah kosong atau baris kosong', async () => {
    const emptyCourse = await aslabLabService.bulkCreateLaboratories('  ', []);
    expect(emptyCourse.ok).toBe(false);

    const emptyRows = await aslabLabService.bulkCreateLaboratories('Pemrograman Mobile', []);
    expect(emptyRows.ok).toBe(false);
  });

  it('bulkCreateLaboratories berhasil membuat banyak laboratorium untuk 1 mata kuliah', async () => {
    const beforeCount = laboratoryService.getLaboratories().length;
    const res = await aslabLabService.bulkCreateLaboratories('Praktikum Basis Data', [
      {
        name: 'Lab Basis Data 1',
        code: 'LAB-BD-1',
        building: 'Gedung E Lantai 2',
        latitude: -7.0498,
        longitude: 110.4391,
        radius: 50,
        gracePeriodMinutes: 10,
        fineAmount: 15000,
      },
      {
        name: 'Lab Basis Data 2',
        code: 'LAB-BD-2',
        building: 'Gedung E Lantai 3',
        latitude: -7.0499,
        longitude: 110.4392,
        radius: 60,
        gracePeriodMinutes: 10,
        fineAmount: 15000,
      },
    ]);

    expect(res.ok).toBe(true);
    expect(res.createdCount).toBe(2);
    expect(laboratoryService.getLaboratories().length).toBe(beforeCount + 2);
  });
});

describe('lab-roster bulk insert & transfer (LL-05, LL-06, SRS-05, SRS-07)', () => {
  it('validateMemberRow memvalidasi nama dan panjang NIM minimal 5 karakter', () => {
    expect(validateMemberRow({ name: '', nim: '24060122120001' })).not.toBeNull();
    expect(validateMemberRow({ name: 'Ani', nim: '123' })).not.toBeNull();
    expect(validateMemberRow({ name: 'Ani', nim: '24060122120099' })).toBeNull();
  });

  it('bulkInsertMembers memasukkan praktikan & asprak terpisah dan menolak duplikat NIM', async () => {
    const labs = laboratoryService.getLaboratories();
    const targetLabId = labs[0].id;

    const prakRes = await labRosterService.bulkInsertMembers(targetLabId, 'praktikan', [
      { name: 'Nadia Putri', nim: '24060122129001', email: 'nadia@students.undip.ac.id' },
    ]);
    expect(prakRes.ok).toBe(true);
    expect(prakRes.insertedCount).toBe(1);

    const dupRes = await labRosterService.bulkInsertMembers(targetLabId, 'praktikan', [
      { name: 'Nadia Duplikat', nim: '24060122129001' },
    ]);
    expect(dupRes.ok).toBe(false);

    // NIM sama untuk role asprak pada lab yang berbeda/sama diizinkan jika belum terdaftar sebagai asprak
    const asprakRes = await labRosterService.bulkInsertMembers(targetLabId, 'asprak', [
      { name: 'Bagus Prakoso', nim: '24060121129002' },
    ]);
    expect(asprakRes.ok).toBe(true);
  });

  it('transferMember memindahkan anggota antar-lab dan mencatat LabTransferLog', async () => {
    const labs = laboratoryService.getLaboratories();
    expect(labs.length).toBeGreaterThanOrEqual(2);

    const sourceLab = labs[0];
    const targetLab = labs[1];

    const member = labRosterService
      .getMembers()
      .find((m) => m.laboratoryId === sourceLab.id && m.nim === '24060122129001');
    expect(member).toBeDefined();

    const sameLabRes = await labRosterService.transferMember(member!.id, sourceLab.id);
    expect(sameLabRes.ok).toBe(false);

    const transferRes = await labRosterService.transferMember(member!.id, targetLab.id);
    expect(transferRes.ok).toBe(true);

    const updated = labRosterService.getMembers().find((m) => m.id === member!.id);
    expect(updated?.laboratoryId).toBe(targetLab.id);

    const latestLog = labRosterService.getTransfers()[0];
    expect(latestLog.memberId).toBe(member!.id);
    expect(latestLog.fromLabId).toBe(sourceLab.id);
    expect(latestLog.toLabId).toBe(targetLab.id);
  });
});
