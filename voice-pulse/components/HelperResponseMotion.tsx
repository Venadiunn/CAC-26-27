import { useEffect, useState, type PropsWithChildren } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, StyleSheet, View } from 'react-native';
import { colors, radii, spacing } from '../theme';
import { Text } from './ui';

export function useHelperMotionAllowed() {
  const [allowed, setAllowed] = useState(false);

  useEffect(() => {
    if (Platform.OS === 'web') {
      if (typeof window.matchMedia !== 'function') return;
      const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
      const update = () => setAllowed(!preference.matches);
      preference.addEventListener('change', update);
      update();
      return () => preference.removeEventListener('change', update);
    }

    let active = true;
    let receivedChange = false;
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', (reduced) => {
      receivedChange = true;
      setAllowed(!reduced);
    });
    void AccessibilityInfo.isReduceMotionEnabled().then((reduced) => {
      if (active && !receivedChange) setAllowed(!reduced);
    }).catch(() => {});
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  return allowed;
}

export function HelperPending({ motionAllowed }: { motionAllowed: boolean }) {
  const [takingLonger, setTakingLonger] = useState(false);
  const [pulse] = useState(() => new Animated.Value(1));

  useEffect(() => {
    const timeout = setTimeout(() => setTakingLonger(true), 8_000);
    return () => clearTimeout(timeout);
  }, []);

  useEffect(() => {
    if (!motionAllowed) return;
    const animation = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 0, duration: 700, useNativeDriver: Platform.OS !== 'web', isInteraction: false }),
      Animated.timing(pulse, { toValue: 1, duration: 700, useNativeDriver: Platform.OS !== 'web', isInteraction: false }),
    ]));
    animation.start();
    return () => animation.stop();
  }, [motionAllowed, pulse]);

  return (
    <View>
      <View style={styles.waitingRow}>
        <View style={styles.dots} aria-hidden importantForAccessibility="no-hide-descendants">
          {[0, 1, 2].map((index) => (
            <Animated.View key={index} style={[styles.dot, motionAllowed && {
              opacity: pulse.interpolate({ inputRange: [0, 0.5, 1], outputRange: index === 1 ? [0.4, 1, 0.4] : [1, 0.4, 1] }),
            }]} />
          ))}
        </View>
        <Text style={styles.status} accessibilityRole="status" accessibilityLiveRegion="polite">
          {takingLonger ? 'Still preparing your answer' : 'Preparing your answer'}
        </Text>
      </View>
      <Text style={styles.caption}>
        {takingLonger ? 'This is taking longer than expected. Your request is still open.' : 'Look for source links below the answer when they’re available.'}
      </Text>
    </View>
  );
}

export function ResponseFade({ children, order, enabled }: PropsWithChildren<{ order: number; enabled: boolean }>) {
  // Capture eligibility on mount so a preference change never replays an older reply.
  const [animate] = useState(enabled);
  const [opacity] = useState(() => new Animated.Value(animate ? 0 : 1));

  useEffect(() => {
    if (!animate || !enabled) {
      opacity.setValue(1);
      return;
    }
    const animation = Animated.timing(opacity, {
      toValue: 1,
      delay: Math.min(order, 6) * 45,
      duration: 210,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: Platform.OS !== 'web',
      isInteraction: false,
    });
    animation.start();
    return () => animation.stop();
  }, [animate, enabled, opacity, order]);

  return <Animated.View style={{ opacity: enabled ? opacity : 1 }}>{children}</Animated.View>;
}

const styles = StyleSheet.create({
  waitingRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  dots: { flexDirection: 'row', gap: 4 },
  dot: { width: 5, height: 5, borderRadius: radii.pill, backgroundColor: colors.secondary },
  status: { flexShrink: 1, fontWeight: '600', color: colors.text },
  caption: { marginTop: 4, color: colors.textSoft, lineHeight: 20 },
});
