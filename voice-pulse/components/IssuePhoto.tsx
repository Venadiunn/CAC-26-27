import { useState } from 'react';
import { Image, Linking, Modal, Pressable, ScrollView, StyleSheet, View, type ImageSourcePropType } from 'react-native';
import { Camera, X } from 'lucide-react-native';
import { colors, dashboard as d } from '../theme';
import { Text } from './ui';

type Photo = {
  source: ImageSourcePropType;
  title: string;
  author: string;
  url: string;
  license: string;
  terms?: string;
};

// Bind photographs to individual guides so a catalog change can't mislabel a new story.
const photos: Record<string, Photo> = {
  'government-and-civic-engagement-campaign-finance-transparency': {
    source: require('../assets/spotlight/government.jpg'),
    title: 'Close up of American Flag Waving', author: 'Trendscope / Simon Gagner',
    url: 'https://commons.wikimedia.org/wiki/File%3AClose_up_of_American_Flag_Waving.jpg',
    license: 'CC BY 4.0', terms: 'https://creativecommons.org/licenses/by/4.0/',
  },
  'technology-and-ai-accessibility-of-instructional-technology': {
    source: require('../assets/spotlight/technology.jpg'),
    title: 'Refreshable Braille display', author: 'Ralf Roletschek',
    url: 'https://commons.wikimedia.org/wiki/File%3ARefreshable_Braille_display.jpg',
    license: 'CC BY-SA 3.0', terms: 'https://creativecommons.org/licenses/by-sa/3.0/',
  },
  'education-advanced-coursework-access': {
    source: require('../assets/spotlight/education.jpg'),
    title: 'Mizzou Tate Hall', author: 'Onegentlemanofverona',
    url: 'https://commons.wikimedia.org/wiki/File%3AMizzou_Tate_Hall.jpg',
    license: 'CC BY-SA 3.0', terms: 'https://creativecommons.org/licenses/by-sa/3.0/',
  },
  'environment-agricultural-runoff': {
    source: require('../assets/spotlight/environment.jpg'),
    title: 'Mississippi River in Missouri', author: 'Jocelyn Augustino / FEMA',
    url: 'https://commons.wikimedia.org/wiki/File%3AFEMA_-_36509_-_Aerial_of_Mississippi_River_in_Missouri.jpg',
    license: 'Public domain',
  },
  'mental-health-behavioral-health-insurance-coverage': {
    source: require('../assets/spotlight/health.jpg'),
    title: 'Stetho book', author: 'Dr.Farouk',
    url: 'https://commons.wikimedia.org/wiki/File%3AStetho_book.jpg',
    license: 'CC BY 2.0', terms: 'https://creativecommons.org/licenses/by/2.0/',
  },
};

export function IssuePhoto({ id, compact }: { id: string; compact: boolean }) {
  const [open, setOpen] = useState(false);
  const photo = photos[id];
  if (!photo) return null;

  return <View style={compact ? s.banner : s.column}>
    <Image source={photo.source} style={s.photo} resizeMode="cover" accessible={false} />
    <Pressable accessibilityRole="button" accessibilityLabel="Photo credits" onPress={() => setOpen(true)} style={s.credit}>
      <View style={s.camera}><Camera size={17} color={colors.surface} /></View>
    </Pressable>
    <Modal visible={open} transparent onRequestClose={() => setOpen(false)}>
      <View style={s.overlay}>
        <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={() => setOpen(false)} />
        <View style={s.dialog}>
          <View style={s.row}>
            <Text accessibilityRole="header" style={d.section}>Photo credits</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Close photo credits" style={s.target} onPress={() => setOpen(false)}>
              <X size={22} color={d.navy} />
            </Pressable>
          </View>
          <ScrollView>
            <Text style={s.title}>{photo.title}</Text>
            <Text style={s.text}>{photo.author}</Text>
            <Text style={d.caption}>Cropped to fit the spotlight.</Text>
            <Pressable accessibilityRole="link" onPress={() => Linking.openURL(photo.url)} style={s.link}>
              <Text style={s.label}>View on Wikimedia Commons</Text>
            </Pressable>
            {photo.terms ? <Pressable accessibilityRole="link" onPress={() => Linking.openURL(photo.terms!)} style={s.link}>
              <Text style={s.label}>{photo.license}</Text>
            </Pressable> : <Text style={s.text}>{photo.license}</Text>}
          </ScrollView>
        </View>
      </View>
    </Modal>
  </View>;
}

const s = StyleSheet.create({
  photo: { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' },
  column: { width: '43%', overflow: 'hidden' },
  banner: { height: 134, overflow: 'hidden' },
  credit: { position: 'absolute', bottom: 2, right: 2, width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  camera: { backgroundColor: '#091F47E6', padding: 8, borderRadius: 6 },
  overlay: { flex: 1, padding: 20, justifyContent: 'center', alignItems: 'center', backgroundColor: '#091F47AA' },
  dialog: { width: '100%', maxWidth: 400, maxHeight: '85%', backgroundColor: colors.surface, padding: 20, borderRadius: d.radius },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  target: { width: 48, height: 48, justifyContent: 'center', alignItems: 'center' },
  title: { color: d.navy, fontSize: 16, fontWeight: '700' },
  text: { color: colors.text, fontSize: 15, marginVertical: 6 },
  link: { minHeight: 48, justifyContent: 'center' },
  label: { color: d.icon, fontWeight: '600', textDecorationLine: 'underline' },
});
