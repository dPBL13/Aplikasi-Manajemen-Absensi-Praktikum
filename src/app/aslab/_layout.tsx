import { Stack, router } from 'expo-router';

import { EmptyState } from '@/components/empty-state';
import { ScreenScroll } from '@/components/screen-scroll';
import { useAuth } from '@/hooks/use-auth';
import { useTheme } from '@/hooks/use-theme';

/**
 * Stack modul Asisten Laboratorium / Aslab (LL-01, SRS-01).
 * Dilengkapi RBAC guard agar akun role `asprak` atau `praktikan` tidak dapat mengakses rute `/aslab/`.
 */
export default function AslabLayout() {
  const theme = useTheme();
  const { user, role, loading } = useAuth();

  if (!loading && user && role && role !== 'aslab') {
    return (
      <ScreenScroll>
        <EmptyState
          title="Akses Ditolak"
          hint="Halaman ini khusus untuk Asisten Laboratorium (Aslab). Peran akun Anda tidak memiliki izin."
          actionLabel="Kembali ke Beranda"
          onAction={() => router.replace('/')}
        />
      </ScreenScroll>
    );
  }

  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: theme.backgroundSelected },
        headerTintColor: theme.text,
        headerTitleStyle: { fontWeight: '600', fontSize: 18 },
        contentStyle: { backgroundColor: theme.background },
      }}>
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="lab/[id]" options={{ title: 'Kelola Laboratorium' }} />
      <Stack.Screen name="lab/bulk-lab" options={{ title: 'Bulk Insert Laboratorium' }} />
      <Stack.Screen name="lab/bulk-praktikan" options={{ title: 'Bulk Insert Praktikan' }} />
      <Stack.Screen name="lab/bulk-asprak" options={{ title: 'Bulk Insert Asprak' }} />
      <Stack.Screen name="lab/transfer" options={{ title: 'Transfer Anggota Lab' }} />
    </Stack>
  );
}
