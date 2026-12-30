import type { ReactNode } from 'react'
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native'
import { colors, radius } from '../theme'

/** The panel under a scenario's map. */
export function ControlPanel({ children }: { children: ReactNode }) {
  return <View style={styles.panel}>{children}</View>
}

export function ControlRow({ children }: { children: ReactNode }) {
  return <View style={styles.row}>{children}</View>
}

export function ActionButton({
  label,
  onPress,
  testID,
}: {
  label: string
  onPress: () => void
  testID: string
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.button, pressed && styles.pressed]}
      testID={testID}
    >
      <Text style={styles.buttonLabel}>{label}</Text>
    </Pressable>
  )
}

/** A selectable option, as in a segmented control. */
export function Chip({
  label,
  selected,
  onPress,
  testID,
}: {
  label: string
  selected: boolean
  onPress: () => void
  testID: string
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.chip, selected && styles.chipSelected]}
      testID={testID}
    >
      <Text style={[styles.chipLabel, selected && styles.chipLabelSelected]}>
        {label}
      </Text>
    </Pressable>
  )
}

export function Toggle({
  label,
  value,
  onValueChange,
  testID,
}: {
  label: string
  value: boolean
  onValueChange: (value: boolean) => void
  testID: string
}) {
  return (
    <View style={styles.toggle}>
      <Text style={styles.text}>{label}</Text>
      <Switch
        onValueChange={onValueChange}
        testID={testID}
        trackColor={{ true: colors.brand }}
        value={value}
      />
    </View>
  )
}

/** One line of scenario state, e.g. `Visible points: 40`, for people and tests. */
export function StatusText({
  children,
  testID,
}: {
  children: ReactNode
  testID: string
}) {
  return (
    <Text style={styles.text} testID={testID}>
      {children}
    </Text>
  )
}

const styles = StyleSheet.create({
  panel: {
    gap: 10,
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
    backgroundColor: colors.surface,
  },
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  button: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radius.pill,
    backgroundColor: colors.brandSoft,
  },
  pressed: {
    opacity: 0.6,
  },
  buttonLabel: {
    color: colors.brand,
    fontSize: 14,
    fontWeight: '600',
  },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radius.pill,
    backgroundColor: colors.canvas,
  },
  chipSelected: {
    backgroundColor: colors.brand,
  },
  chipLabel: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '500',
  },
  chipLabelSelected: {
    color: colors.onBrand,
  },
  toggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  text: {
    color: colors.text,
    fontSize: 14,
    fontVariant: ['tabular-nums'],
  },
})
