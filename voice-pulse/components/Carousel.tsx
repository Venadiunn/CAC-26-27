import { useRef, useState, type ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, View, type GestureResponderEvent } from 'react-native';
import { ChevronLeft, ChevronRight } from 'lucide-react-native';
import { Text } from './ui';
import { colors, controls, radii, spacing } from '../theme';

type Props<T> = {
  items: readonly T[];
  label: string;
  title: (item: T) => string;
  renderItem: (item: T) => ReactNode;
};

// Only the current slide is mounted. No timer, off-screen focus targets or motion.
export function Carousel<T extends { id: string }>({ items, label, title, renderItem }: Props<T>) {
  const [selectedId, select] = useState<string>();
  const index = Math.max(0, items.findIndex(item => item.id === selectedId));
  const start = useRef<{ x: number; y: number } | null>(null);
  const count = items.length;
  if (!count) return null;
  const change = (step: number) => select(items[(index + step + count) % count].id);
  const swipe = ({ nativeEvent: event }: GestureResponderEvent) => {
    const origin = start.current;
    start.current = null;
    if (!origin || count < 2) return;
    const end = event.changedTouches[0] ?? event;
    const dx = end.pageX - origin.x;
    if (Math.abs(dx) > Math.max(40, Math.abs(end.pageY - origin.y) * 1.5)) change(dx < 0 ? 1 : -1);
  };
  const position = `${index + 1} of ${count}`;
  const stepButton = (step: number) => {
    const Icon = step < 0 ? ChevronLeft : ChevronRight;
    return <Pressable accessibilityRole="button" accessibilityLabel={`${step < 0 ? 'Previous' : 'Next'} ${label}`}
      onPress={() => change(step)} style={({ pressed }) => [styles.step, pressed && styles.pressed]}>
      <Icon size={20} color={colors.onPrimary} />
    </Pressable>;
  };
  // Web needs vertical page scrolling while the slide owns horizontal swipes.
  const gestureStyle = Platform.OS === 'web' ? { minWidth: 0, touchAction: 'pan-y pinch-zoom' } : undefined;
  return <View style={gestureStyle} onTouchStart={({ nativeEvent: event }) => {
    const touch = event.touches[0];
    start.current = event.touches.length === 1 ? { x: touch.pageX, y: touch.pageY } : null;
  }} onTouchEnd={swipe} onTouchCancel={() => { start.current = null; }}>
    {renderItem(items[index])}
    {count > 1 && <View style={styles.footer}>
      <View style={styles.dots} aria-hidden>
        {items.map((item, i) => <View key={item.id} style={[styles.dot, i === index && styles.current]} />)}
      </View>
      <Text style={styles.count} accessibilityLiveRegion="polite" aria-live="polite"
        accessibilityLabel={`${label} ${position}, ${title(items[index])}`}>{position}</Text>
      {stepButton(-1)}
      {stepButton(1)}
    </View>}
  </View>;
}

const styles = StyleSheet.create({
  footer: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: spacing.xs },
  dots: { flex: 1, flexDirection: 'row', gap: 5, alignItems: 'center' },
  dot: { width: 7, height: 7, backgroundColor: '#7695B9', borderRadius: 4 },
  current: { width: 22, backgroundColor: colors.onPrimary },
  count: { color: colors.onPrimary, fontSize: 13, fontWeight: '600', marginRight: 4 },
  step: { width: controls.touchTarget, height: controls.touchTarget, borderRadius: radii.pill,
    alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF1F', borderWidth: 1,
    borderColor: '#FFFFFF55', ...Platform.select({ web: { outlineColor: colors.onPrimary } }) },
  pressed: { backgroundColor: '#FFFFFF44' },
});
