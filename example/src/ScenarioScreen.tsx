import { useEffect, useState } from 'react'
import { BackHandler, Pressable, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Chevron } from './components/Icons'
import { DevHud } from './hud/DevHud'
import { HudVisibilityContext } from './hud/HudVisibility'
import { BackContext } from './navigation'
import type { Scenario } from './scenarios'
import { colors, radius } from './theme'

/**
 * A scenario under a header with a way back, and a dev HUD it can hide. A
 * full-screen scenario gets neither, and leaves through `useGoBack`.
 */
export function ScenarioScreen({
  scenario,
  onBack,
}: {
  scenario: Scenario
  onBack: () => void
}) {
  const [hudHidden, setHudHidden] = useState(false)

  useEffect(() => {
    const subscription = BackHandler.addEventListener(
      'hardwareBackPress',
      () => {
        onBack()
        return true
      }
    )
    return () => subscription.remove()
  }, [onBack])

  if (scenario.fullScreen) {
    return (
      <BackContext.Provider value={onBack}>
        {scenario.render()}
      </BackContext.Provider>
    )
  }

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Pressable
          accessibilityLabel="Back to the scenarios"
          accessibilityRole="button"
          hitSlop={8}
          onPress={onBack}
          style={({ pressed }) => [styles.back, pressed && styles.pressed]}
          testID="back"
        >
          <Chevron color={colors.brand} direction="left" size={9} />
        </Pressable>
        <Text numberOfLines={1} style={styles.title}>
          {scenario.title}
        </Text>
        <Pressable
          accessibilityRole="button"
          hitSlop={8}
          onPress={() => setHudHidden((hidden) => !hidden)}
          style={({ pressed }) => [
            styles.hud,
            hudHidden && styles.hudOff,
            pressed && styles.pressed,
          ]}
          testID="hud-toggle"
        >
          <Text style={[styles.hudLabel, hudHidden && styles.hudLabelOff]}>
            {hudHidden ? 'Show HUD' : 'Hide HUD'}
          </Text>
        </Pressable>
      </View>
      <View style={styles.body}>
        <HudVisibilityContext.Provider value={setHudHidden}>
          {scenario.render()}
        </HudVisibilityContext.Provider>
        {hudHidden ? null : <DevHud />}
      </View>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.surface,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  back: {
    alignItems: 'center',
    justifyContent: 'center',
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.canvas,
  },
  pressed: {
    opacity: 0.6,
  },
  title: {
    flex: 1,
    color: colors.text,
    fontSize: 17,
    fontWeight: '700',
  },
  hud: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radius.pill,
    backgroundColor: colors.brandSoft,
  },
  hudOff: {
    backgroundColor: colors.canvas,
  },
  hudLabel: {
    color: colors.brand,
    fontSize: 13,
    fontWeight: '600',
  },
  hudLabelOff: {
    color: colors.muted,
  },
  body: {
    flex: 1,
  },
})
