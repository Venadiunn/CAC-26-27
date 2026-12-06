import { StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import { responseBlocks, responseRuns } from '../lib/response-format';
import { colors } from '../theme';

function Inline({ text }: { text: string }) {
  return <>{responseRuns(text).map((run, index) => <Text key={index}
    style={run.kind === 'bold' ? styles.bold : run.kind === 'code' ? styles.code : undefined}>{run.text}</Text>)}</>;
}

export default function FormattedAiResponse({ text }: { text: string }) {
  return <View style={styles.body}>{responseBlocks(text).map((block, index) => block.kind === 'item'
    ? <View key={index} style={styles.item}>
      <Text style={[styles.text, styles.marker]}>{block.marker}</Text>
      <Text selectable style={[styles.text, styles.itemText]}><Inline text={block.text} /></Text>
    </View>
    : <Text key={index} selectable accessibilityRole={block.kind === 'heading' ? 'header' : undefined}
      style={[styles.text, block.kind === 'heading' && styles.heading]}><Inline text={block.text} /></Text>)}</View>;
}

const styles = StyleSheet.create({
  body: { gap: 10, alignSelf: 'stretch' },
  text: { color: colors.textSoft, lineHeight: 23, fontSize: 14 },
  item: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  marker: { minWidth: 22 },
  itemText: { flex: 1, minWidth: 0 },
  bold: { fontWeight: '700' },
  code: { fontFamily: 'monospace', backgroundColor: colors.surfaceAlt },
  heading: { fontWeight: '700', fontSize: 16, color: colors.text },
});
