import type { ReactNode } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text as NativeText, useWindowDimensions, View } from 'react-native';
import { Check, ChevronRight, Search, X } from 'lucide-react-native';
import { colors, controls, dashboard as d } from '../theme';
import { Text, TextInput } from './ui';

export function useColumns() {
  const { width, fontScale } = useWindowDimensions();
  return width >= d.columnsAt && fontScale < 1.3;
}

export function CivicTitle({ title, label, children }: { title: string; label: string; children?: ReactNode }) {
  const { width } = useWindowDimensions();
  return <View style={c.titleRow}>
    <View style={c.titleBlock}>
      <Text style={[c.label, c.center]}>{label}</Text>
      <Text accessibilityRole="header" style={[d.heading, c.center, width < 680 && c.small]}>{title}</Text>
    </View>
    {children}
  </View>;
}

export function Headline({ children, compact, centered }: { children: ReactNode; compact?: boolean; centered?: boolean }) {
  const { width } = useWindowDimensions();
  return <NativeText accessibilityRole="header" style={[c.headline, centered && c.center, (compact || width < 680) && c.small]}>{children}</NativeText>;
}

export function SearchField({ label, placeholder, value, onChange }: {
  label: string; placeholder: string; value: string; onChange: (text: string) => void;
}) {
  return <TextInput accessibilityLabel={label} placeholder={placeholder} value={value} onChangeText={onChange}
    autoCorrect={false} returnKeyType="search" style={c.search}
    left={<TextInput.Icon icon={() => <Search size={20} color={colors.muted} />} />}
    right={value ? <TextInput.Icon accessibilityLabel="Clear search" onPress={() => onChange('')}
      icon={() => <X size={18} color={d.navy} />} /> : null} />;
}

export function Choices<T extends string>({ options, value, onSelect, wrap, label }: {
  options: readonly (readonly [T, string])[]; value: T; onSelect: (next: T) => void; wrap?: boolean; label: string;
}) {
  const items = options.map(([key, text]) => {
    const active = key === value;
    return <Pressable key={key} accessibilityRole="button" accessibilityLabel={text} aria-pressed={active}
      accessibilityState={{ selected: active }} onPress={() => onSelect(key)}
      style={({ pressed }) => [c.target, pressed && c.pressed]}>
      <View style={[c.pill, active && c.selected]}>
        {active && <Check size={15} color={colors.surface} />}
        <Text style={[c.choice, active && c.white]}>{text}</Text>
      </View>
    </Pressable>;
  });
  return wrap ? <View accessibilityLabel={label} style={[c.actions, c.centeredRow]}>{items}</View> :
    <ScrollView accessibilityLabel={label} horizontal keyboardShouldPersistTaps="handled"
      showsHorizontalScrollIndicator={false} style={c.scroll} contentContainerStyle={c.choices}>{items}</ScrollView>;
}

export function ResultLink({ label, title, summary, meta, onPress, wide }: {
  label: string; title: string; summary?: string; meta?: string; onPress: () => void; wide: boolean;
}) {
  return <Pressable accessibilityRole="link" onPress={onPress}
    style={({ pressed }) => [c.panel, c.result, wide && c.split, pressed && c.pressed]}>
    <View style={c.resultTop}>
      <Text style={[c.label, c.grow]}>{label}</Text><ChevronRight size={18} color={d.icon} />
    </View>
    <Text style={d.section}>{title}</Text>
    {!!summary && <Text style={c.summary} numberOfLines={3}>{summary}</Text>}
    {!!meta && <Text style={c.meta}>{meta}</Text>}
  </Pressable>;
}

export const c = StyleSheet.create({
  page: { flex: 1, backgroundColor: d.paper },
  wrap: { alignSelf: 'center', width: '100%', maxWidth: d.maxWidth, padding: 16, gap: 12, paddingBottom: 40 },
  reader: { alignSelf: 'center', width: '100%', maxWidth: 840, padding: 16, paddingTop: 6, gap: 12 },
  titleRow: { alignItems: 'center', gap: 8 },
  center: { textAlign: 'center' },
  centeredRow: { justifyContent: 'center' },
  titleBlock: { flexShrink: 1, gap: 3 },
  label: { fontSize: 12, lineHeight: 17, textTransform: 'uppercase', color: d.red, fontWeight: '700', letterSpacing: 0.85 },
  headline: { color: d.navy, fontSize: 35, lineHeight: 41, fontWeight: '700', letterSpacing: -0.5,
    fontFamily: Platform.OS === 'web' ? 'Georgia, "Times New Roman", serif' : 'serif' },
  small: { fontSize: 26, lineHeight: 32 },
  search: { backgroundColor: colors.surface, borderRadius: d.radius },
  target: { minHeight: controls.touchTarget, minWidth: controls.touchTarget, justifyContent: 'center', maxWidth: '100%' },
  pressed: { opacity: 0.75 },
  pill: { minHeight: 36, borderRadius: 20, paddingVertical: 6, paddingHorizontal: 13, gap: 5, flexDirection: 'row',
    alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: d.stroke, backgroundColor: colors.surface },
  choice: { color: colors.primary, fontSize: 13, lineHeight: 19, fontWeight: '600', flexShrink: 1 },
  selected: { backgroundColor: d.icon, borderColor: d.icon },
  white: { color: colors.surface },
  choices: { flexGrow: 1, justifyContent: 'center', flexDirection: 'row', gap: 8, paddingHorizontal: 2 },
  scroll: { flexGrow: 0 },
  actions: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 12 },
  split: { width: '49.25%' },
  panel: { borderWidth: 1, borderColor: d.stroke, backgroundColor: colors.surface, borderRadius: d.radius },
  content: { padding: 16, gap: 8 },
  grow: { flex: 1, minWidth: 0 },
  result: { width: '100%', padding: 16, gap: 6 },
  resultTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  summary: { fontSize: 15, lineHeight: 22, color: '#394B62' },
  meta: { ...d.caption, marginTop: 'auto', paddingTop: 6 },
  rule: { borderTopWidth: 3, borderTopColor: d.icon },
});
