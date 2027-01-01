import { useState, type ComponentProps, type ReactNode } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, TextInput as NativeInput, type TextInputProps as NativeInputProps,
  type PressableProps, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { Text as BaseText, View } from 'tamagui';
import { ArrowRight, Bookmark, Check, Copy, ExternalLink, RotateCcw, Search, Send, SlidersHorizontal, Sparkles, X } from 'lucide-react-native';
import { colors, controls, radii, spacing } from '../theme';

export { ActivityIndicator };
type Icon = (props: { size: number; color: string }) => ReactNode;
type ActionProps = Omit<PressableProps, 'children' | 'style'> & { children?: ReactNode; style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>; labelStyle?: StyleProp<TextStyle>; mode?: string; icon?: Icon | string;
  loading?: boolean; compact?: boolean; buttonColor?: string; textColor?: string };

function actionIcon(label: string): Icon | undefined {
  const Component = /save|saved/i.test(label) ? Bookmark : /copy/i.test(label) ? Copy : /search|find/i.test(label) ? Search
    : /explain|understand|generate|ask ai/i.test(label) ? Sparkles : /send/i.test(label) ? Send
    : /original|source|open official/i.test(label) ? ExternalLink : /reset|try again|refresh/i.test(label) ? RotateCcw
    : /filter/i.test(label) ? SlidersHorizontal : /browse|explore|read issue|details/i.test(label) ? ArrowRight : undefined;
  return Component ? (props) => <Component {...props} /> : undefined;
}

export function Text({ variant, style, selectable, ...props }: Omit<ComponentProps<typeof BaseText>, 'style'> & { variant?: string; style?: StyleProp<TextStyle>; selectable?: boolean }) {
  const heading = /headline|title/.test(variant ?? '');
  const size = variant === 'headlineMedium' ? 30 : variant === 'headlineSmall' ? 26 : variant === 'titleLarge' ? 22 : variant === 'titleMedium' ? 20
    : variant === 'labelSmall' ? 12 : /label|bodySmall/.test(variant ?? '') ? 14 : 16;
  const overrides = StyleSheet.flatten(style) ?? {};
  const fontSize = overrides.fontSize ?? size;
  const resolved = { color: colors.text, fontSize, lineHeight: Math.ceil(fontSize * 1.5), textAlign: 'left' as const,
    ...(heading && { fontWeight: '700' as const }), ...overrides };
  // Tamagui interprets numeric line heights as multipliers on web and Android.
  const lineHeight = (Platform.OS === 'web' || Platform.OS === 'android') && typeof resolved.lineHeight === 'number'
    ? resolved.lineHeight / (typeof resolved.fontSize === 'number' ? resolved.fontSize : size) : resolved.lineHeight;
  return <BaseText {...props} style={{ ...resolved, lineHeight, userSelect: selectable ? 'text' : undefined }} />;
}

export function Button({ children, mode = 'text', style, contentStyle, labelStyle, icon, loading, compact: _compact,
  buttonColor, textColor, disabled, ...props }: ActionProps) {
  const [focus, setFocus] = useState(false);
  const solid = mode === 'contained';
  const foreground = textColor ?? (solid ? colors.onPrimary : colors.text);
  const glyph = typeof icon === 'function' ? icon : actionIcon(typeof children === 'string' ? children : '');
  return <Pressable {...props} disabled={disabled || loading} accessibilityRole="button"
    accessibilityState={{ ...props.accessibilityState, disabled: Boolean(disabled || loading), busy: loading }}
    aria-pressed={props.accessibilityState?.selected}
    aria-expanded={props.accessibilityState?.expanded}
    onFocus={(event) => { setFocus(true); props.onFocus?.(event); }} onBlur={(event) => { setFocus(false); props.onBlur?.(event); }}
    style={({ pressed }) => [styles.action, style, { backgroundColor: buttonColor ?? (solid ? colors.primary : pressed ? colors.background : mode === 'contained-tonal' ? colors.background : 'transparent'),
      opacity: disabled ? 0.5 : pressed ? 0.8 : 1, minHeight: controls.touchTarget, borderWidth: focus ? 2 : mode === 'outlined' ? 1 : 0, borderColor: focus ? colors.focus : colors.borderStrong }]}>
    <View style={StyleSheet.flatten([styles.actionContent, contentStyle])}>
      {loading || glyph ? <View style={styles.iconSlot}>{loading ? <ActivityIndicator color={foreground} /> : glyph?.({ size: controls.icon, color: foreground })}</View> : null}
      <Text style={[{ color: foreground, fontWeight: '600', textAlign: 'center', flexShrink: 1, minWidth: 0, textDecorationLine: mode === 'text' ? 'underline' : 'none' }, labelStyle]}>{children}</Text>
    </View>
  </Pressable>;
}

function CardRoot({ children, style, onPress }: { children?: ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void }) {
  const body = <View style={StyleSheet.flatten([styles.card, style, onPress && { borderColor: colors.border, borderWidth: 1 }])}>{children}
    {onPress ? <View style={styles.cardAffordance}><Text style={styles.cardLink}>Read more</Text><ArrowRight size={22} color={colors.primary} /></View> : null}</View>;
  return onPress ? <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => ({ opacity: pressed ? 0.8 : 1 })}>{body}</Pressable> : body;
}
export const Card = Object.assign(CardRoot, { Content: ({ children, style }: { children?: ReactNode; style?: StyleProp<ViewStyle> }) =>
  <View style={StyleSheet.flatten([{ padding: spacing.lg, gap: spacing.sm }, style])}>{children}</View> });

export function Chip({ children, selected, disabled, onPress, onClose, closeIconAccessibilityLabel, compact, style, textStyle, showSelectedCheck: _showSelectedCheck }: {
  children?: ReactNode; selected?: boolean; disabled?: boolean; onPress?: () => void; style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>; showSelectedCheck?: boolean; compact?: boolean; onClose?: () => void; closeIconAccessibilityLabel?: string;
}) {
  if (!onPress) return <View style={StyleSheet.flatten([styles.chip, { minHeight: compact && !onClose ? 30 : 48 }, style, { backgroundColor: colors.background }])}>
    <Text style={[{ flexShrink: 1, minWidth: 0 }, textStyle]}>{children}</Text>{onClose ? <Pressable accessibilityRole="button" accessibilityLabel={closeIconAccessibilityLabel ?? 'Remove filter'} onPress={onClose} style={styles.iconTarget}><View style={styles.iconHighlight}><X size={controls.icon} color={colors.primary} /></View></Pressable> : null}</View>;
  return <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityState={{ selected, disabled }}
    aria-pressed={selected}
    style={({ pressed }) => [styles.chip, style, { backgroundColor: selected ? colors.surfaceAlt : colors.surface, opacity: disabled ? 0.5 : pressed ? 0.75 : 1,
      borderWidth: 1, borderColor: selected ? colors.primary : colors.border, minHeight: controls.touchTarget }]}>
    {selected ? <View style={{ width: 18, height: 18, flexShrink: 0 }}><Check size={18} color={colors.primary} /></View> : null}
    <Text style={[{ fontWeight: '600', fontSize: 14, flexShrink: 1, minWidth: 0 }, textStyle, { color: selected ? colors.primary : colors.textSoft }]}>{children}</Text>
  </Pressable>;
}

type FieldProps = NativeInputProps & { label?: string; mode?: string; left?: ReactNode; right?: ReactNode; error?: boolean; outlineColor?: string; activeOutlineColor?: string; contentStyle?: StyleProp<TextStyle> };
function Field({ label, mode: _mode, left, right, error, style, outlineColor, activeOutlineColor, contentStyle, ...props }: FieldProps) {
  const [focus, setFocus] = useState(false);
  const { flex, width, minWidth, maxWidth, alignSelf, margin, marginTop, marginBottom, marginHorizontal, marginVertical, ...fieldStyle } = StyleSheet.flatten(style) ?? {};
  return <View gap={spacing.xs} style={{ flex, width, minWidth: minWidth ?? 0, maxWidth, alignSelf, margin, marginTop, marginBottom, marginHorizontal, marginVertical }}>
    {label ? <Text style={{ fontSize: 14, fontWeight: '600' }}>{label}</Text> : null}
    <View style={StyleSheet.flatten([styles.field, fieldStyle, { minHeight: Math.max(controls.touchTarget, typeof fieldStyle.minHeight === 'number' ? fieldStyle.minHeight : 0), borderColor: error ? colors.danger : focus ? activeOutlineColor ?? colors.primary : outlineColor ?? colors.borderStrong }])}>
      {left}<NativeInput {...props} accessibilityLabel={props.accessibilityLabel ?? label ?? props.placeholder}
        onFocus={(event) => { setFocus(true); props.onFocus?.(event); }} onBlur={(event) => { setFocus(false); props.onBlur?.(event); }}
        placeholderTextColor={colors.muted} style={[styles.input, props.multiline && { minHeight: 110, textAlignVertical: 'top' }, contentStyle]} />{right}
    </View>
  </View>;
}
function FieldIcon({ icon, onPress, accessibilityLabel }: { icon: Icon | string; onPress?: () => void; accessibilityLabel?: string }) {
  const glyph = typeof icon === 'function' ? icon({ size: controls.icon, color: colors.primary }) : <X size={controls.icon} color={colors.primary} />;
  return onPress ? <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} onPress={onPress} style={styles.iconTarget}>
    <View style={styles.iconHighlight}>{glyph}</View></Pressable> : <View style={styles.fieldIcon}>{glyph}</View>;
}
export const TextInput = Object.assign(Field, { Icon: FieldIcon });

export function IconButton({ icon, accessibilityLabel, disabled, ...props }: Omit<PressableProps, 'style' | 'children'> & { icon: Icon; accessibilityLabel: string }) {
  const [focused, setFocused] = useState(false);
  return <Pressable {...props} accessibilityRole="button" accessibilityLabel={accessibilityLabel} disabled={disabled}
    accessibilityState={{ disabled }} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
    style={({ pressed }) => [styles.iconTarget, { borderRadius: controls.touchTarget / 2, borderWidth: 2, borderColor: focused ? colors.focus : 'transparent', opacity: pressed ? 0.7 : 1 }]}>
    <View style={[styles.iconHighlight, { backgroundColor: disabled ? colors.disabled : colors.primary }]}>
      {icon({ size: controls.icon, color: disabled ? colors.onDisabled : colors.onPrimary })}
    </View>
  </Pressable>;
}

function CheckboxItem({ label, status, onPress, disabled }: { label: string; status: string; onPress: () => void; disabled?: boolean }) {
  return <Pressable accessibilityRole="checkbox" aria-checked={status === 'checked'} accessibilityState={{ checked: status === 'checked', disabled }} disabled={disabled} onPress={onPress}
    style={[styles.actionContent, { minHeight: 48, justifyContent: 'flex-start' }]}>
    <View style={{ width: 24, height: 24, borderWidth: 2, borderColor: colors.primary, borderRadius: 6, backgroundColor: status === 'checked' ? colors.primary : colors.surface }}>
      {status === 'checked' ? <Check size={20} color={colors.onPrimary} /> : null}
    </View><Text style={{ flex: 1 }}>{label}</Text>
  </Pressable>;
}
export const Checkbox = { Item: CheckboxItem };

const styles = StyleSheet.create({
  action: { minHeight: controls.touchTarget, maxWidth: '100%', borderRadius: radii.md, paddingHorizontal: spacing.md, justifyContent: 'center' },
  actionContent: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, paddingVertical: spacing.sm, minWidth: 0 },
  iconSlot: { width: controls.icon, height: controls.icon, flexShrink: 0, alignItems: 'center', justifyContent: 'center' },
  card: { backgroundColor: colors.surface, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  cardAffordance: { flexDirection: 'row', gap: spacing.xs, alignItems: 'center', alignSelf: 'flex-start', marginLeft: spacing.lg, marginBottom: spacing.md, minHeight: 36 },
  cardLink: { color: colors.textSoft, fontSize: 14, fontWeight: '600', textDecorationLine: 'underline' },
  chip: { minHeight: 48, maxWidth: '100%', borderRadius: 26, paddingHorizontal: spacing.md, paddingVertical: spacing.xs, flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  field: { flexDirection: 'row', alignItems: 'center', borderWidth: 1.5, borderRadius: 12, backgroundColor: colors.surface, minHeight: 50, paddingHorizontal: 8 },
  input: { flex: 1, minWidth: 0, color: colors.text, fontSize: 16, lineHeight: 24, padding: 10, textAlign: 'left', borderWidth: 0, outlineStyle: 'solid', outlineWidth: 0 },
  fieldIcon: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  iconTarget: { width: controls.touchTarget, height: controls.touchTarget, flexShrink: 0, alignItems: 'center', justifyContent: 'center' },
  iconHighlight: { width: controls.iconHighlight, height: controls.iconHighlight, borderRadius: controls.iconRadius, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center' },
});
