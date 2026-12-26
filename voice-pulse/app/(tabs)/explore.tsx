import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Newspaper, ScrollText } from 'lucide-react-native';
import { CivicTitle } from '../../components/CivicLayout';
import { Text } from '../../components/ui';
import IssueBrowserScreen from './issues';
import NewsScreen from './news';
import { colors, dashboard as d } from '../../theme';

const sections = [
  { id: 'issues', name: 'Issues', icon: ScrollText },
  { id: 'news', name: 'Civic news', icon: Newspaper },
] as const;

export default function ExploreScreen() {
  const [section, setSection] = useState<'issues' | 'news'>('issues');
  const header = <CivicTitle title="Explore" label="Missouri">
    <View style={styles.switcher}>
      {sections.map(({ id, name, icon: Icon }) => {
        const active = id === section;
        return <Pressable key={id} accessibilityRole="button" accessibilityState={{ selected: active }}
          aria-pressed={active} onPress={() => setSection(id)} style={[styles.option, active && styles.active]}>
          <Icon size={19} color={active ? colors.surface : d.navy} />
          <Text style={[styles.label, active && styles.selected]}>{name}</Text>
        </Pressable>;
      })}
    </View>
  </CivicTitle>;
  return <View style={styles.panel}>
    <View style={[styles.panel, section !== 'issues' && styles.hidden]}><IssueBrowserScreen embedded header={header} /></View>
    <View style={[styles.panel, section !== 'news' && styles.hidden]}><NewsScreen embedded active={section === 'news'} header={header} /></View>
  </View>;
}

const styles = StyleSheet.create({
  switcher: { flexDirection: 'row', padding: 3, borderRadius: 10, backgroundColor: '#E1E9F6', maxWidth: '100%' },
  option: { flexDirection: 'row', flexGrow: 1, flexShrink: 1, gap: 8, alignItems: 'center', justifyContent: 'center',
    paddingHorizontal: 16, minHeight: 48, borderRadius: 8 },
  active: { backgroundColor: d.navy },
  label: { fontSize: 15, fontWeight: '700', color: d.navy, flexShrink: 1 },
  selected: { color: colors.surface },
  panel: { flex: 1, minHeight: 0 },
  hidden: { display: 'none' },
});
