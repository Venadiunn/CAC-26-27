import type { ReactNode } from 'react';
import { Platform, ScrollView, StyleSheet, View } from 'react-native';
import { usePathname, useRouter } from 'expo-router';
import { LockKeyhole } from 'lucide-react-native';
import { Button, Text, ActivityIndicator } from './ui';
import { useAuth } from '../lib/auth-context';
import { aiMode } from '../services/ai';
import { colors, radii, shadows } from '../theme';

/** A visual preview only: the server independently enforces account authentication. */
export default function AccountGate({ children, feature, fill = false, enabled = true, returnTo }: {
  children: ReactNode; feature: string; fill?: boolean; enabled?: boolean; returnTo?: string;
}) {
  const { session, loading, profile, accountLoading, accountError, refreshAccount } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  if (!enabled || aiMode === 'fixture' || (session && !loading && !accountLoading && !accountError && profile?.completed_at)) return <>{children}</>;
  const next = returnTo ?? pathname;
  return <View style={[styles.root, fill ? styles.fill : styles.inline]}>
    {Platform.OS === 'web' ? <div inert aria-hidden="true" style={{ filter: 'blur(5px)', pointerEvents: 'none',
      userSelect: 'none', display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, width: '100%' }}>{children}</div>
      : Platform.OS === 'android' ? null
      : <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.nativePreview}>{children}</View>}
    <ScrollView style={[styles.veil, Platform.OS === 'android' && (fill ? styles.androidFill : styles.androidInline)]} contentContainerStyle={styles.veilContent}>
      <View style={[styles.panel, !fill && styles.compact]} accessibilityLabel={`${feature} requires an account`}>
        {loading || accountLoading ? <ActivityIndicator color={colors.primary} accessibilityLabel="Checking your account" /> : <>
          {fill ? <View style={styles.icon}><LockKeyhole size={24} color={colors.primary} /></View> : null}
          <Text style={styles.title}>{accountError ? 'Account check unavailable' : session ? 'Finish setting up your account' : `Sign in to use ${feature}`}</Text>
          {fill || accountError ? <Text style={styles.copy}>{accountError || (session ? 'Choose your username and password to continue.' : 'Use your VOICE Pulse account or create one to continue.')}</Text> : null}
          <View style={styles.actions}>
            {accountError ? <Button mode="contained" onPress={() => void refreshAccount().catch(() => undefined)}>Retry account check</Button>
              : session ? <Button mode="contained" onPress={() => router.push({ pathname: '/complete-account', params: { next } })}>Finish account setup</Button>
              : <><Button mode="contained" onPress={() => router.push({ pathname: '/auth', params: { next } })}>Sign in</Button>
                <Button mode="outlined" onPress={() => router.push({ pathname: '/auth', params: { mode: 'sign-up', next } })}>Create account</Button></>}
          </View>
        </>}
      </View>
    </ScrollView>
  </View>;
}

const styles = StyleSheet.create({
  root: { position: 'relative', minWidth: 0, overflow: 'hidden', borderRadius: radii.lg },
  fill: { flex: 1, minHeight: 0 },
  inline: { minHeight: 190, marginVertical: 12 },
  // Keep locked controls unmounted. Inline gates grow with wrapped text and buttons.
  androidFill: { backgroundColor: '#F6F7F9' },
  androidInline: { position: 'relative', backgroundColor: '#F6F7F9' },
  nativePreview: { flex: 1, opacity: 0.15 },
  veil: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(246,247,249,0.48)' },
  veilContent: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 16 },
  compact: { padding: 16, gap: 8 },
  panel: { width: '100%', maxWidth: 380, padding: 22, gap: 12, alignItems: 'center', backgroundColor: colors.surface,
    borderWidth: 1, borderColor: colors.border, borderRadius: radii.lg, ...shadows.card },
  icon: { padding: 10, borderRadius: 24, backgroundColor: colors.surfaceAlt },
  title: { fontSize: 21, fontWeight: '700', textAlign: 'center' },
  copy: { color: colors.textSoft, textAlign: 'center', fontSize: 15 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 10, marginTop: 4 },
});
