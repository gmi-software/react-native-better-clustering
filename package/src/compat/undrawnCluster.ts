let warnedUndrawnCluster = false

/**
 * Tells the developer, once and in development only, that `renderCluster`
 * returned something `MapView` cannot draw, so a cluster is missing from the
 * map. Nothing else reports it: `MapView` gives each cluster a key, so it
 * draws a single React element and leaves out everything else.
 *
 * @param result - What `renderCluster` returned; `undefined` when every
 *   cluster was drawn, or hidden with `null`, `undefined` or `false`.
 */
export function warnUndrawnCluster(result: unknown): void {
  if (warnedUndrawnCluster || result === undefined) {
    return
  }

  // `__DEV__` is a React Native global; absent outside RN, so default to warning.
  if (typeof __DEV__ !== 'undefined' && !__DEV__) {
    return
  }

  warnedUndrawnCluster = true
  const kind = Array.isArray(result)
    ? 'an array'
    : `a value of type ${typeof result}`
  console.warn(
    `react-native-better-clustering: renderCluster returned ${kind}, so the cluster is not on the map. ` +
      'Return one React element, such as a `<Marker>`, or `null` to hide the cluster.'
  )
}
