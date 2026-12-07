import { View } from 'tamagui';
import { Chip, Text } from './ui';
import type { DetailLevel } from '../lib/ai-detail';
import { colors } from '../theme';

export default function DetailSelector({ value, onChange, disabled }: { value: DetailLevel; onChange: (value: DetailLevel) => void; disabled?: boolean }) {
  return <View style={{ gap: 8, marginVertical: 12 }}>
    <Text style={{ fontSize: 14, fontWeight: '600' }}>Explanation depth</Text>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
      <Chip selected={value === 'standard'} disabled={disabled} onPress={() => onChange('standard')}>Standard</Chip>
      <Chip selected={value === 'expanded'} disabled={disabled} onPress={() => onChange('expanded')}>More detail</Chip>
    </View>
    {value === 'expanded' ? <Text style={{ fontSize: 13, color: colors.muted }}>Adds relevant context when available. Limited evidence may still mean a short answer.</Text> : null}
  </View>;
}
