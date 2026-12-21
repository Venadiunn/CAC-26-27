import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'expo-router';
import { Linking, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Button, Text } from '../../components/ui';
import { ChevronRight, ExternalLink, Mail, MapPin, Phone } from 'lucide-react-native';
import { getOfficials } from '../../services/officials';
import { c, CivicTitle, SearchField, useColumns } from '../../components/CivicLayout';
import { colors, dashboard as d } from '../../theme';
import type { Official } from '../../types';

export default function OfficialsScreen() {
  const router = useRouter();
  const [officials, setOfficials] = useState<Official[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    void getOfficials().then((data) => {
      if (active) {
        setOfficials(data);
        setError('');
      }
    }).catch((cause: unknown) => {
      if (active) {
        setError(cause instanceof Error ? cause.message : 'Could not load officials.');
      }
    }).finally(() => {
      if (active) {
        setLoading(false);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const filtered = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) {
      return officials;
    }

    return officials.filter((official) =>
      `${official.fullName} ${official.officeTitle} ${official.jurisdiction}`
        .toLowerCase()
        .includes(normalized),
    );
  }, [officials, query]);

  const wide = useColumns();
  const { width, fontScale } = useWindowDimensions();
  const compact = width < 680;
  const contact = [styles.contact, compact && styles.mobileContact, compact && fontScale > 1.15 && styles.fullRow];
  const [limit, setLimit] = useState(18);
  const search = (value: string) => { setQuery(value); setLimit(18); };
  const [linkError, setLinkError] = useState<string>();
  const open = (id: string, url: string) => {
    setLinkError('');
    void Linking.openURL(url).catch(() => setLinkError(id));
  };
  return <ScrollView style={c.page} keyboardShouldPersistTaps="handled">
    <View style={c.wrap}>
      <CivicTitle title="Officials" label="Missouri directory" />
      <SearchField label="Search officials" placeholder="Search by name, office or district" value={query} onChange={search} />
      <Text style={[d.caption, c.center]}>Confirm the current officeholder and contact details on the official website.</Text>
      {error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
      {loading && <Text accessibilityLiveRegion="polite">Loading officials…</Text>}
      {!loading && !error && <Text accessibilityLiveRegion="polite" style={d.section}>
        {filtered.length ? `${filtered.length} ${filtered.length === 1 ? 'result' : 'results'}` : 'No officials match this search.'}
      </Text>}
      {!loading && !filtered.length && !!query && <Button onPress={() => search('')}>Reset search</Button>}
      <View style={c.grid}>
        {filtered.slice(0, limit).map(official => {
          const details = () => router.push({ pathname: '/officials/[id]', params: { id: official.id } });
          return <View key={official.id} style={[c.panel, c.content, c.rule, styles.office, wide && c.split]}>
            <View style={c.actions}>
              <MapPin size={16} color={d.red} />
              <Text style={[c.label, c.grow]}>{official.jurisdiction}</Text>
              <Text style={styles.level}>{official.level}</Text>
            </View>
            <Text accessibilityRole="header" style={d.section}>{official.fullName}</Text>
            <Text style={c.summary}>{official.officeTitle}</Text>
            {official.lastVerifiedOn && <Text style={d.caption}>Source checked {official.lastVerifiedOn}</Text>}
            <View style={[c.actions, styles.contactRow, compact && styles.mobileRow]}>
              {!!official.phone && <Pressable accessibilityRole="link" accessibilityLabel={`Call ${official.fullName} at ${official.phone}`}
                onPress={() => open(official.id, `tel:${official.phone}`)} style={contact}>
                <Phone size={16} color={d.icon} /><Text style={styles.contactText}>{official.phone}</Text>
              </Pressable>}
              {!!official.email && <Pressable accessibilityRole="link" accessibilityLabel={`Email ${official.fullName} at ${official.email}`}
                onPress={() => open(official.id, `mailto:${official.email}`)} style={[contact, compact && styles.fullRow]}>
                <Mail size={16} color={d.icon} /><Text style={styles.contactText}>{official.email}</Text>
              </Pressable>}
              {!!official.sourceUrl && <Pressable accessibilityRole="link" accessibilityLabel={`Official website for ${official.fullName}`}
                onPress={() => open(official.id, official.sourceUrl)} style={contact}>
                <ExternalLink size={16} color={d.icon} /><Text style={styles.contactText}>Official website</Text>
              </Pressable>}
              <Pressable accessibilityRole="link" accessibilityLabel={`View office details for ${official.fullName}`}
                style={styles.contact} onPress={details}>
                <Text style={styles.contactText}>View office details</Text><ChevronRight size={16} color={d.icon} />
              </Pressable>
            </View>
            {linkError === official.id && <Text accessibilityRole="alert" style={styles.error}>Could not open this contact link.</Text>}
          </View>;
        })}
      </View>
      {filtered.length > limit && <Button mode="outlined" onPress={() => setLimit(count => count + 18)}>
        Show more officials ({filtered.length - limit} remaining)
      </Button>}
    </View>
  </ScrollView>;
}

const styles = StyleSheet.create({
  office: { width: '100%', gap: 4, paddingBottom: 6 },
  error: { color: colors.danger },
  level: { ...d.caption, textTransform: 'capitalize' },
  contactRow: { borderTopWidth: 1, borderColor: d.stroke, marginTop: 6, columnGap: 16, rowGap: 0 },
  contact: { minHeight: 48, maxWidth: '100%', flexDirection: 'row', alignItems: 'center', gap: 5 },
  mobileRow: { columnGap: 4, justifyContent: 'center' },
  mobileContact: { flexGrow: 1, flexBasis: '48%', justifyContent: 'center' },
  fullRow: { flexBasis: '100%' },
  contactText: { textAlign: 'center', color: d.icon, fontSize: 14, fontWeight: '600', flexShrink: 1 },
});
