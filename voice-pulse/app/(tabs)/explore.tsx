import { useState } from 'react';
import { StyleSheet } from 'react-native';
import { View } from 'tamagui';
import { Newspaper, ScrollText } from 'lucide-react-native';
import { Button, Text } from '../../components/ui';
import IssueBrowserScreen from './issues';
import NewsScreen from './news';
import { colors } from '../../theme';

export default function ExploreScreen() {
  const [section, setSection] = useState<'issues' | 'news'>('issues');
  const header = (<View style={styles.header}>
      <Text variant="headlineSmall" style={styles.title}>Explore</Text>
      <View style={styles.switcher}>
        <Button mode={section === 'issues' ? 'contained' : 'outlined'} accessibilityState={{ selected: section === 'issues' }}
          icon={(props) => <ScrollText {...props} />} onPress={() => setSection('issues')}>Issues</Button>
        <Button mode={section === 'news' ? 'contained' : 'outlined'} accessibilityState={{ selected: section === 'news' }}
          icon={(props) => <Newspaper {...props} />} onPress={() => setSection('news')}>Civic news</Button>
      </View>
    </View>);
  return <View style={styles.container}>
    <View style={[styles.panel, section !== 'issues' && styles.hidden]}><IssueBrowserScreen embedded header={header} /></View>
    <View style={[styles.panel, section !== 'news' && styles.hidden]}><NewsScreen embedded header={header} /></View>
  </View>;
}

const styles = StyleSheet.create({
  container: { flex: 1, minHeight: 0 },
  header: { paddingHorizontal: 16, paddingVertical: 12, gap: 10, borderBottomWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, alignItems: 'center' },
  title: { width: '100%', maxWidth: 788 },
  switcher: { flexDirection: 'row', gap: 12, width: '100%', maxWidth: 788 },
  panel: { flex: 1, minHeight: 0 },
  hidden: { display: 'none' },
});
