import { Fragment } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Text } from './ui';
import { ResponseFade } from './HelperResponseMotion';
import { responseBlocks, responseRuns } from '../lib/response-format';
import { colors } from '../theme';

function Inline({ text }: { text: string }) {
  return <>{responseRuns(text).map((run, index) => <Text key={index}
    style={run.kind === 'bold' ? styles.bold : run.kind === 'italic' ? styles.italic : run.kind === 'code' ? styles.code : undefined}>{run.text}</Text>)}</>;
}

export default function FormattedAiResponse({ text, animate }: { text: string; animate?: boolean }) {
  return <View style={styles.body}>{responseBlocks(text).map((block, index) => {
    const content = block.kind === 'table'
    ? <ScrollView horizontal accessibilityLabel="Comparison table" style={styles.tableScroll}>
      <View style={styles.table}>
        <View style={styles.tableRow}>{block.headers.map((cell, column) => <Text key={column} selectable style={[styles.cell, styles.tableHeader]}><Inline text={cell} /></Text>)}</View>
        {block.rows.map((row, rowIndex) => <View key={rowIndex} style={styles.tableRow}>{row.map((cell, column) => <Text key={column} selectable style={styles.cell}><Inline text={cell} /></Text>)}</View>)}
      </View>
    </ScrollView>
    : block.kind === 'item'
    ? <View style={styles.item}>
      <Text style={[styles.text, styles.marker]}>{block.marker}</Text>
      <Text selectable style={[styles.text, styles.itemText]}><Inline text={block.text} /></Text>
    </View>
    : <Text selectable accessibilityRole={block.kind === 'heading' ? 'header' : undefined}
      style={[styles.text, block.kind === 'heading' && styles.heading]}><Inline text={block.text} /></Text>;
    return animate === undefined ? <Fragment key={index}>{content}</Fragment>
      : <ResponseFade key={index} order={index} enabled={animate}>{content}</ResponseFade>;
  })}</View>;
}

const styles = StyleSheet.create({
  body: { gap: 10, alignSelf: 'stretch' },
  text: { color: colors.textSoft, lineHeight: 24, fontSize: 16 },
  item: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  marker: { minWidth: 22 },
  itemText: { flex: 1, minWidth: 0 },
  bold: { fontWeight: '700' },
  italic: { fontStyle: 'italic' },
  code: { fontFamily: 'monospace', backgroundColor: colors.surfaceAlt },
  heading: { fontWeight: '700', fontSize: 16, color: colors.text },
  tableScroll: { maxWidth: '100%', alignSelf: 'stretch' },
  table: { borderWidth: 1, borderColor: colors.border, borderRadius: 12, overflow: 'hidden' },
  tableRow: { flexDirection: 'row' },
  cell: { width: 150, padding: 12, borderBottomWidth: 1, borderRightWidth: 1, borderColor: colors.border, fontSize: 16, lineHeight: 24 },
  tableHeader: { backgroundColor: colors.surfaceAlt, fontWeight: '700' },
});
