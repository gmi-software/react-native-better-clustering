/** What the showcase reads off a library's cluster index. */
interface ClusterIndex {
  isLoaded?: boolean
  getClusters(
    bbox: [number, number, number, number],
    zoom: number
  ): Array<{ properties: { point_count?: number } }>
}

/**
 * How many markers an index holds, asked of the index itself: the clusters of
 * the whole world at the lowest zoom. It is the one thing both libraries
 * answer alike.
 */
function markersIn(index: ClusterIndex): number {
  let total = 0
  for (const feature of index.getClusters([-180, -85, 180, 85], 0)) {
    total += feature.properties.point_count ?? 1
  }
  return total
}

/**
 * Tells when a library's map shows the markers the screen asked for. Its `ref`
 * is a `superClusterRef`: both libraries assign it a new index per build (this
 * one first assigns a placeholder that is not loaded), and an index that holds
 * as many markers as the screen expects is the answer to its last request.
 */
export function createIndexWatch() {
  const seen = new WeakSet<object>()
  let current: unknown = null
  let expected = 0
  /** When the screen asked for the markers it expects, until an index held them. */
  let askedAt: number | null = null
  /** Whether an index already holds the markers the screen expects. */
  let answered = false
  let waiting: Array<() => void> = []
  let listener = () => {}

  return {
    ref: {
      get current() {
        return current
      },
      set current(next: unknown) {
        current = next
        if (typeof next !== 'object' || next == null || seen.has(next)) {
          return
        }
        const index = next as ClusterIndex
        if (index.isLoaded === false) {
          return
        }
        seen.add(next)
        if (markersIn(index) !== expected) {
          return
        }
        // The first index with these markers is timed. A library that builds
        // again for the same markers did not take that much longer.
        if (askedAt != null) {
          gauges.builtMs = performance.now() - askedAt
          askedAt = null
        }
        answered = true
        listener()
        for (const resolve of waiting.splice(0)) {
          resolve()
        }
      },
    },
    /**
     * The number of markers the next index should hold; -1 while it is not
     * known, so that no index passes for the answer.
     */
    expect(count: number) {
      expected = count
      answered = false
      askedAt = count < 0 ? null : performance.now()
      gauges.builtMs = null
    },
    /**
     * Resolves once an index holds the expected markers: at once if one does
     * already. A fast library answers before a script gets to wait for it.
     */
    settled(): Promise<void> {
      if (answered) {
        return Promise.resolve()
      }
      return new Promise((resolve) => {
        waiting.push(resolve)
      })
    },
    /** Called for each index that holds the expected markers. */
    onSettled(next: () => void) {
      listener = next
    },
    /** Forgets what it waited for, as the map starts over. */
    reset() {
      expected = 0
      answered = false
      waiting = []
      askedAt = null
      gauges.builtMs = null
    },
  }
}

/**
 * Read twice a second by the numbers in the sheet, so they re-render no map.
 * `builtMs` is the time from the last change of the places until a library's
 * index held them, and null while that index is on its way. It is the one
 * number both libraries report alike: react-native-map-clustering calls
 * `onMarkersChange` only after the map moved.
 */
export const gauges: { builtMs: number | null } = { builtMs: null }
