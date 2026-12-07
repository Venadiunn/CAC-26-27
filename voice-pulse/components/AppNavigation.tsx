import type { ReactNode } from 'react';
import { usePathname, useRouter } from 'expo-router';
import { Pressable, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { View } from 'tamagui';
import { Bookmark, Compass, Home, Landmark, MessageCircle, UserRound } from 'lucide-react-native';
import { useAuth } from '../lib/auth-context';
import { Text } from './ui';
import { colors, controls } from '../theme';

const destinations = [
  { label: 'Home', path: '/' as const, icon: Home },
  { label: 'Explore', path: '/explore' as const, icon: Compass },
  { label: 'Civic Helper', path: '/helper' as const, icon: MessageCircle },
  { label: 'Officials', path: '/officials' as const, icon: Landmark },
  { label: 'Saved', path: '/dashboard' as const, icon: Bookmark },
];

export default function AppNavigation({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { session } = useAuth();
  const insets = useSafeAreaInsets();
  const selected = /^\/(issues|news|story|explore)(\/|$)/.test(pathname) ? '/explore'
    : pathname.startsWith('/officials') ? '/officials' : pathname === '/saved' ? '/dashboard' : pathname;
  const navigation = <View style={[styles.navigation, { paddingBottom: Math.max(insets.bottom, 6) }]}><View role="tablist" style={styles.bottom}>
    {destinations.map(({ label, path, icon: Icon }) => {
      const active = selected === path;
      return <Pressable key={path} accessibilityRole="tab" accessibilityLabel={label}
        accessibilityState={{ selected: active }} aria-selected={active} onPress={() => router.navigate(path)}
        style={({ pressed }) => [styles.target, { opacity: pressed ? 0.7 : 1 }]}>
        <View style={[styles.highlight, { backgroundColor: active ? colors.surfaceAlt : 'transparent' }]}>
          <Icon size={controls.icon} color={active ? colors.primary : colors.textSoft} strokeWidth={active ? 2.5 : 2} />
        </View>
        <Text style={[styles.label, { color: active ? colors.primary : colors.textSoft }]}>{label}</Text>
      </Pressable>;
    })}
  </View></View>;
  return <View style={[styles.shell, { paddingTop: insets.top }]}>
    <View style={styles.header}><Pressable accessibilityRole="link" accessibilityLabel="VOICE Pulse home" onPress={() => router.navigate('/')} style={styles.brandTarget}>
      <Text style={styles.brand}>VOICE <Text style={styles.brandAccent}>Pulse</Text></Text>
    </Pressable><Pressable accessibilityRole="button" accessibilityLabel={session ? 'Your account' : 'Sign in or create account'} onPress={() => router.push('/auth')} style={styles.accountTarget}>
      <UserRound size={20} color={colors.primary} /><Text style={styles.accountLabel}>{session ? 'Account' : 'Sign in'}</Text>
    </Pressable></View>
    <View style={styles.page}>{children}</View>{navigation}
  </View>;
}

const styles = StyleSheet.create({
  shell: { flex: 1, backgroundColor: colors.background },
  page: { flex: 1, minWidth: 0, minHeight: 0, overflow: 'hidden' },
  header: { height: 48, backgroundColor: colors.surface, borderBottomWidth: 1, borderColor: colors.border, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  accountTarget: { minHeight: 44, paddingHorizontal: 8, borderRadius: 12, flexDirection: 'row', alignItems: 'center', gap: 6 },
  accountLabel: { fontSize: 14, color: colors.primary, fontWeight: '600' },
  brandTarget: { alignSelf: 'flex-start', minHeight: 48, justifyContent: 'center', borderRadius: 12, paddingHorizontal: 4 },
  brand: { fontSize: 24, lineHeight: 32, fontWeight: '800', color: colors.primary },
  brandAccent: { fontSize: 24, lineHeight: 32, fontWeight: '800', color: colors.secondary },
  navigation: { backgroundColor: colors.surface, borderTopWidth: 1, borderColor: colors.border, paddingTop: 2 },
  bottom: { flexDirection: 'row', width: '100%', maxWidth: 680, alignSelf: 'center', gap: 4, paddingHorizontal: 4 },
  target: { flex: 1, minHeight: 56, minWidth: 48, paddingVertical: 2, alignItems: 'center', justifyContent: 'center', gap: 2, borderRadius: 12 },
  highlight: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  label: { fontSize: 12, lineHeight: 16, fontWeight: '700', textAlign: 'center' },
});
