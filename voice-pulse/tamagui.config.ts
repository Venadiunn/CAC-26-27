import { defaultConfig } from '@tamagui/config/v6';
import { createTamagui } from 'tamagui';
import { colors } from './theme';

// One brand theme for the migration; screens adopt shared primitives next.
const config = createTamagui({
  ...defaultConfig,
  themes: {
    ...defaultConfig.themes,
    light: {
      ...defaultConfig.themes.light,
      ...colors,
      background: colors.background,
      color: colors.text,
      borderColor: colors.border,
      outlineColor: colors.focus,
      backgroundHover: colors.surfaceAlt,
      backgroundPress: colors.surfaceAlt,
      backgroundFocus: colors.surfaceAlt,
      colorHover: colors.primary,
      colorPress: colors.primaryStrong,
    },
  },
});

export type AppTamaguiConfig = typeof config;
declare module 'tamagui' {
  // Tamagui discovers application tokens through this module augmentation.
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  interface TamaguiCustomConfig extends AppTamaguiConfig {}
}
export default config;
