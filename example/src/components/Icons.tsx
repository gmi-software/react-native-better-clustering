import { StyleSheet, View } from 'react-native'

/**
 * Icons drawn with views, so they sit the same on every platform: a text
 * glyph such as "‹" hangs at a different height in each system font.
 */

/**
 * Two sides of a square, turned to point left or right. The strokes fill only
 * the pointing half of the turned square, so it is moved back to the middle.
 */
export function Chevron({
  direction,
  color,
  size = 10,
  weight = 2,
}: {
  direction: 'left' | 'right'
  color: string
  size?: number
  weight?: number
}) {
  const left = direction === 'left'
  const shift = size * 0.3
  return (
    <View
      style={{
        width: size,
        height: size,
        borderLeftWidth: weight,
        borderBottomWidth: weight,
        borderColor: color,
        transform: [
          { translateX: left ? shift : -shift },
          { rotate: left ? '45deg' : '-135deg' },
        ],
      }}
    />
  )
}

/** Three dots in a row: more options. */
export function Dots({ color }: { color: string }) {
  return (
    <View style={styles.dots}>
      <View style={[styles.dot, { backgroundColor: color }]} />
      <View style={[styles.dot, { backgroundColor: color }]} />
      <View style={[styles.dot, { backgroundColor: color }]} />
    </View>
  )
}

const styles = StyleSheet.create({
  dots: {
    flexDirection: 'row',
    gap: 3.5,
  },
  dot: {
    width: 4,
    height: 4,
    borderRadius: 2,
  },
})
