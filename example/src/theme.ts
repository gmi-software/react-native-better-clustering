import { Platform } from 'react-native'

/** The example app's colours: one blue, on a light canvas or on a night map. */
export const colors = {
  brand: '#0F52FF',
  brandSoft: '#E8EEFF',
  canvas: '#F3F5F9',
  surface: '#FFFFFF',
  line: '#E2E6EE',
  text: '#0F172A',
  muted: '#5B6577',
  chevron: '#A8B0BF',
  onBrand: '#FFFFFF',
  /** The showcase and the dev HUD: panels over a dark map. */
  night: '#07122B',
  nightLine: 'rgba(141, 180, 255, 0.22)',
  nightText: '#F8FAFC',
  nightMuted: '#9FB0D0',
  accent: '#7FA8FF',
  good: '#34D399',
  courier: '#FF7A1A',
}

export const radius = {
  small: 8,
  medium: 12,
  large: 18,
  pill: 999,
}

/** A soft lift for cards on the light canvas. */
export const cardShadow = Platform.select({
  ios: {
    shadowColor: '#0B1B3F',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.07,
    shadowRadius: 8,
  },
  default: { elevation: 1 },
})

export const mono = Platform.select({ ios: 'Menlo', default: 'monospace' })
