import { Fragment } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context'
import { Chevron } from './components/Icons'
import { SECTIONS, SHOWCASE, type Scenario } from './scenarios'
import { cardShadow, colors, radius } from './theme'

export function ScenarioMenu({ onOpen }: { onOpen: (id: string) => void }) {
  // The list scrolls under the system's navigation bar, so its end clears it.
  const { bottom } = useSafeAreaInsets()
  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: 40 + bottom }]}
        testID="scenario-menu"
      >
        <View style={styles.brand}>
          <Logo />
          <View style={styles.brandText}>
            <Text style={styles.heading}>Better Clustering</Text>
            <Text style={styles.tagline}>
              Marker clustering for react-native-maps
            </Text>
          </View>
        </View>

        <Pressable
          accessibilityLabel={`${SHOWCASE.title}. ${SHOWCASE.description}`}
          accessibilityRole="button"
          onPress={() => onOpen(SHOWCASE.id)}
          style={({ pressed }) => [styles.hero, pressed && styles.pressed]}
          testID={`scenario-${SHOWCASE.id}`}
        >
          <HeroArt />
          <Text style={styles.heroTitle}>{SHOWCASE.title}</Text>
          <Text style={styles.heroDescription}>
            {breakable(SHOWCASE.description)}
          </Text>
          <View style={styles.heroButton}>
            <Text style={styles.heroButtonLabel}>Open the map</Text>
          </View>
        </Pressable>

        {/* A short list that never changes: nothing to virtualize. */}
        {/* react-doctor-disable-next-line react-doctor/rn-no-scrollview-mapped-list */}
        {SECTIONS.map((section) => (
          <Fragment key={section.id}>
            <Text
              accessibilityRole="header"
              style={styles.section}
              testID={`section-${section.id}`}
            >
              {section.title}
            </Text>
            <View style={styles.group}>
              {section.scenarios.map((scenario, index) => (
                <Row
                  key={scenario.id}
                  first={index === 0}
                  last={index === section.scenarios.length - 1}
                  onOpen={onOpen}
                  scenario={scenario}
                />
              ))}
            </View>
          </Fragment>
        ))}
      </ScrollView>
    </SafeAreaView>
  )
}

/**
 * `text` with a zero-width space after each hyphen inside a word. Android
 * breaks a hyphenated name such as react-native-map-clustering only there:
 * without them, a narrow phone breaks it inside a word.
 */
function breakable(text: string) {
  return text.replace(/-(?=\w)/g, '-\u200B')
}

function Row({
  scenario,
  first,
  last,
  onOpen,
}: {
  scenario: Scenario
  first: boolean
  last: boolean
  onOpen: (id: string) => void
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => onOpen(scenario.id)}
      style={({ pressed }) => [
        styles.row,
        first ? styles.rowFirst : styles.rowLine,
        last && styles.rowLast,
        pressed && styles.rowPressed,
      ]}
      testID={`scenario-${scenario.id}`}
    >
      <View style={styles.rowText}>
        <Text style={styles.title}>{scenario.title}</Text>
        <Text style={styles.description}>{scenario.description}</Text>
      </View>
      <Chevron color={colors.chevron} direction="right" size={8} />
    </Pressable>
  )
}

/** The mark of the docs site: markers, and the bubble that counts them. */
function Logo() {
  return (
    <View style={styles.logo}>
      <View style={[styles.logoDot, styles.logoDotA]} />
      <View style={[styles.logoDot, styles.logoDotB]} />
      <View style={[styles.logoDot, styles.logoDotC]} />
      <View style={styles.logoBubble} />
    </View>
  )
}

const HERO_BUBBLES = [
  { size: 64, right: 26, top: 22, count: '8.4k' },
  { size: 44, right: 104, top: 12, count: '912' },
  { size: 38, right: 92, top: 74, count: '57' },
  { size: 30, right: 18, top: 98, count: '9' },
]

/** Bubbles as the library draws them: a halo, a white ring, a count. */
function HeroArt() {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {HERO_BUBBLES.map(({ size, right, top, count }) => (
        <View
          key={count}
          style={[
            styles.heroHalo,
            {
              right: right - 7,
              top: top - 7,
              width: size + 14,
              height: size + 14,
              borderRadius: (size + 14) / 2,
            },
          ]}
        >
          <View
            style={[
              styles.heroBubble,
              { width: size, height: size, borderRadius: size / 2 },
            ]}
          >
            <Text style={[styles.heroCount, { fontSize: size * 0.3 }]}>
              {count}
            </Text>
          </View>
        </View>
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.canvas,
  },
  content: {
    gap: 10,
    padding: 16,
  },
  brand: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 4,
    marginBottom: 8,
  },
  brandText: {
    flex: 1,
  },
  heading: {
    color: colors.text,
    fontSize: 24,
    fontWeight: '800',
    letterSpacing: -0.4,
  },
  tagline: {
    marginTop: 1,
    color: colors.muted,
    fontSize: 14,
  },
  logo: {
    width: 46,
    height: 46,
    borderRadius: 12,
    backgroundColor: colors.brand,
  },
  logoDot: {
    position: 'absolute',
    borderRadius: 99,
  },
  logoDotA: {
    left: 10,
    top: 11,
    width: 11,
    height: 11,
    backgroundColor: '#FFFFFF',
  },
  logoDotB: {
    left: 27,
    top: 10,
    width: 7,
    height: 7,
    backgroundColor: '#BFD4FF',
  },
  logoDotC: {
    left: 11,
    top: 29,
    width: 6,
    height: 6,
    backgroundColor: '#93B4FF',
  },
  logoBubble: {
    position: 'absolute',
    left: 22,
    top: 22,
    width: 15,
    height: 15,
    borderRadius: 8,
    borderWidth: 3,
    borderColor: '#FFFFFF',
  },
  hero: {
    overflow: 'hidden',
    padding: 20,
    paddingRight: 150,
    borderRadius: 22,
    backgroundColor: colors.night,
  },
  pressed: {
    opacity: 0.85,
  },
  heroTitle: {
    color: colors.nightText,
    fontSize: 24,
    fontWeight: '800',
    letterSpacing: -0.4,
  },
  heroDescription: {
    marginTop: 6,
    color: colors.nightMuted,
    fontSize: 14,
    lineHeight: 20,
  },
  heroButton: {
    alignSelf: 'flex-start',
    marginTop: 16,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: radius.pill,
    backgroundColor: colors.brand,
  },
  heroButtonLabel: {
    color: colors.onBrand,
    fontSize: 14,
    fontWeight: '700',
  },
  heroHalo: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(59, 123, 255, 0.24)',
  },
  heroBubble: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2.5,
    borderColor: '#FFFFFF',
    backgroundColor: colors.brand,
  },
  heroCount: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  section: {
    marginTop: 14,
    marginLeft: 4,
    color: colors.text,
    fontSize: 15,
    fontWeight: '700',
  },
  group: {
    borderRadius: radius.large,
    backgroundColor: colors.surface,
    ...cardShadow,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 13,
  },
  // The rows round their own corners: a view that clips draws no shadow.
  rowFirst: {
    borderTopLeftRadius: radius.large,
    borderTopRightRadius: radius.large,
  },
  rowLast: {
    borderBottomLeftRadius: radius.large,
    borderBottomRightRadius: radius.large,
  },
  rowLine: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
  },
  rowPressed: {
    backgroundColor: colors.brandSoft,
  },
  rowText: {
    flex: 1,
    gap: 2,
  },
  title: {
    color: colors.text,
    fontSize: 16,
    fontWeight: '600',
  },
  description: {
    color: colors.muted,
    fontSize: 13.5,
    lineHeight: 18,
  },
})
