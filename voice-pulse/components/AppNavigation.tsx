import { useState, type ReactNode } from 'react';
import { usePathname, useRouter } from 'expo-router';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StatusBar, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Bookmark, ChartNoAxesColumn, Compass, Home, Landmark, SlidersHorizontal, Menu, MessageCircle, Newspaper, ScrollText, UserRound, X } from 'lucide-react-native';
import { useAuth } from '../lib/auth-context';
import { Text } from './ui';
import { colors, controls, dashboard } from '../theme';

const destinations = [
  { label: 'Home', path: '/' as const, icon: Home },
  { label: 'Explore', path: '/explore' as const, icon: Compass },
  { label: 'Civic Helper', path: '/helper' as const, icon: MessageCircle },
  { label: 'Officials', path: '/officials' as const, icon: Landmark },
  { label: 'Saved', path: '/dashboard' as const, icon: Bookmark },
];

const menuItems = [
  ...destinations,
  { label: 'Browse issues', path: '/issues' as const, icon: ScrollText },
  { label: 'Civic news', path: '/news' as const, icon: Newspaper },
  { label: 'Your interests', path: '/interests' as const, icon: SlidersHorizontal },
  { label: 'Development progress', path: '/progress' as const, icon: ChartNoAxesColumn },
];

function NavigationMenu({ pathname }: { pathname: string }) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const left = Math.max(8, (width - dashboard.maxWidth) / 2);
  return <>
    <Pressable accessibilityRole="button" accessibilityLabel="Open navigation menu" accessibilityState={{ expanded: open }}
      onPress={() => setOpen(true)} style={styles.iconButton}>
      <Menu size={23} color={colors.surface} />
    </Pressable>
    <Modal visible={open} transparent onRequestClose={() => setOpen(false)}>
      <View style={[styles.overlay, { paddingLeft: left, paddingTop: insets.top + 8, paddingBottom: insets.bottom + 8 }]}>
        <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={() => setOpen(false)} />
        <View style={styles.menu}>
          <View style={styles.menuHeader}>
            <Text style={styles.menuTitle}>Menu</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Close navigation menu" onPress={() => setOpen(false)} style={styles.iconButton}>
              <X size={22} color={colors.primary} />
            </Pressable>
          </View>
          <ScrollView>
            {menuItems.map(({ label, path, icon: Icon }) => (
              <Pressable key={path} accessibilityRole="link" accessibilityLabel={label}
                onPress={() => { setOpen(false); router.navigate(path); }}
                style={({ pressed }) => [styles.item, (pressed || pathname === path) && styles.hover]}>
                <Icon size={20} color={colors.primary} /><Text style={styles.itemText}>{label}</Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      </View>
    </Modal>
  </>;
}

export default function AppNavigation({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { session } = useAuth();
  const insets = useSafeAreaInsets();
  const { width, fontScale } = useWindowDimensions();
  const inline = Platform.OS === 'web' && width >= controls.navigationBreakpoint && width >= 440 + 300 * fontScale;
  const [hovered, setHovered] = useState<string>();
  const selected = /^\/(issues|news|story|explore)(\/|$)/.test(pathname) ? '/explore'
    : pathname.startsWith('/officials') ? '/officials' : pathname === '/saved' ? '/dashboard' : pathname;
  const brand = <Pressable accessibilityRole="link" accessibilityLabel="VOICE Pulse home"
    onPress={() => router.navigate('/')} style={styles.brandTarget}>
    <Text style={styles.brand}>VOICE <Text style={styles.brandAccent}>Pulse</Text></Text>
  </Pressable>;
  const navigation = <View role="tablist" accessibilityLabel="Main navigation" style={[styles.tabs, inline && styles.inline]}>
    {destinations.map(({ label, path, icon: Icon }) => {
      const active = selected === path;
      return <Pressable key={path} accessibilityRole="tab" accessibilityLabel={label}
        accessibilityState={{ selected: active }} aria-selected={active} onPress={() => router.navigate(path)}
        onHoverIn={() => setHovered(path)} onHoverOut={() => setHovered(undefined)}
        style={({ pressed }) => [styles.target, { opacity: pressed ? 0.7 : 1 }]}>
        <View style={[styles.highlight, active ? styles.active : hovered === path && (inline ? styles.darkHover : styles.hover)]}>
          <Icon size={21} color={active || inline ? colors.surface : dashboard.navy} strokeWidth={active ? 2.5 : 2} />
        </View>
      </Pressable>;
    })}
  </View>;
  const shell = <View style={[styles.shell, { paddingTop: insets.top }]}>
    {Platform.OS === 'android' && <StatusBar barStyle="light-content" />}
    <View style={styles.header}>
      <View style={styles.row}>
        <View style={styles.left}>
          <NavigationMenu key={pathname} pathname={pathname} />
          {inline && brand}
        </View>
        {inline ? navigation : brand}
        <View style={styles.right}>
          <Pressable accessibilityRole="button" accessibilityLabel={session ? 'Your account' : 'Sign in or create account'} onPress={() => router.push('/auth')} style={styles.accountTarget}>
            <UserRound size={19} color={colors.surface} />
            {(inline || width >= 380 * fontScale) && <Text style={styles.accountLabel}>{session ? 'Account' : 'Sign in'}</Text>}
          </Pressable>
        </View>
      </View>
    </View>
    <View style={styles.page}>{children}</View>
    {!inline && <View style={[styles.navigation, { paddingBottom: insets.bottom }]}>{navigation}</View>}
  </View>;
  // Measure from the window origin so the header does not offset Android keyboard coordinates.
  return Platform.OS === 'android'
    ? <KeyboardAvoidingView behavior="padding" style={styles.shell}>{shell}</KeyboardAvoidingView>
    : shell;
}

const styles = StyleSheet.create({
  shell: { flex: 1, backgroundColor: dashboard.navy },
  page: { flex: 1, minWidth: 0, minHeight: 0, overflow: 'hidden' },
  header: { backgroundColor: dashboard.navy, borderBottomWidth: 4, borderColor: dashboard.stripe },
  row: { width: '100%', maxWidth: dashboard.maxWidth, alignSelf: 'center', paddingHorizontal: 8, minHeight: 60, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  iconButton: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 12 },
  accountTarget: { minHeight: 48, minWidth: 48, justifyContent: 'center', paddingHorizontal: 10, borderRadius: 24, flexDirection: 'row', alignItems: 'center', gap: 6 },
  accountLabel: { fontSize: 14, color: colors.surface, fontWeight: '600' },
  left: { flex: 1, minWidth: 48, flexDirection: 'row', alignItems: 'center', gap: 4 },
  right: { flex: 1, minWidth: 48, alignItems: 'flex-end' },
  brandTarget: { maxWidth: '60%', flexShrink: 1, minHeight: 48, justifyContent: 'center' },
  brand: { fontSize: 23, lineHeight: 30, fontWeight: '900', letterSpacing: 0.4, textAlign: 'center', color: colors.surface },
  brandAccent: { fontSize: 23, lineHeight: 30, fontWeight: '600', fontStyle: 'italic', color: colors.surface },
  navigation: { backgroundColor: colors.surface, borderTopWidth: 1, borderColor: colors.border },
  tabs: { flexDirection: 'row', width: '100%', maxWidth: 420, alignSelf: 'center' },
  inline: { width: 300 },
  target: { flex: 1, minHeight: controls.touchTarget, alignItems: 'center', justifyContent: 'center', borderRadius: 12 },
  highlight: { width: 48, height: 40, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  active: { backgroundColor: dashboard.red },
  darkHover: { backgroundColor: colors.primaryHover },
  hover: { backgroundColor: colors.surfaceAlt },
  overlay: { flex: 1, backgroundColor: 'rgba(6,29,59,0.32)', paddingHorizontal: 8 },
  menu: { width: '100%', maxWidth: 320, maxHeight: '100%', backgroundColor: colors.surface, borderRadius: 16, padding: 8 },
  menuHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: 12 },
  menuTitle: { fontFamily: Platform.OS === 'web' ? 'system-ui' : undefined, fontSize: 18, fontWeight: '700', color: colors.primary },
  item: { flexDirection: 'row', alignItems: 'center', minHeight: 48, paddingHorizontal: 12, gap: 12, borderRadius: 10 },
  itemText: { fontFamily: Platform.OS === 'web' ? 'system-ui' : undefined, flexShrink: 1, fontWeight: '600', color: colors.primary },
});
