import { Platform, Settings } from 'react-native'
import { BENCH_LIBRARIES, type BenchLibraryId } from '../bench/libraries'

/** What the showcase plays by itself: see `SCRIPTS` in `ShowcaseScreen`. */
export type ShowcaseScript = 'demo' | 'tour'

export interface ShowcaseLaunch {
  library: BenchLibraryId
  count: number
  script: ShowcaseScript
}

/**
 * The showcase a screen recording asked for, with the launch argument
 * `-showcase <library>:<places>:<script>`, such as `rnmc:100000:demo`. The app
 * then opens on the showcase and plays the script, so nobody taps while the
 * recording runs. iOS only: a launch argument is a user default there.
 */
export function readShowcaseLaunch(): ShowcaseLaunch | null {
  if (Platform.OS !== 'ios') {
    return null
  }
  const value: unknown = Settings.get('showcase')
  if (typeof value !== 'string') {
    return null
  }
  const [library, count, script] = value.split(':')
  if (
    !Object.hasOwn(BENCH_LIBRARIES, library) ||
    !(Number(count) > 0) ||
    (script !== 'demo' && script !== 'tour')
  ) {
    return null
  }
  return { library: library as BenchLibraryId, count: Number(count), script }
}
