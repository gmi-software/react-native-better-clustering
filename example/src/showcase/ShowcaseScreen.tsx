import { StatusBar } from 'expo-status-bar'
import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type ReactNode,
} from 'react'
import {
  Animated,
  Dimensions,
  Easing,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native'
import {
  Marker,
  type LatLng,
  type MapMarker,
  type Region,
} from 'react-native-maps'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import {
  BENCH_LIBRARIES,
  type BenchLibrary,
  type BenchLibraryId,
} from '../bench/libraries'
import { Chevron, Dots } from '../components/Icons'
import { POLAND_REGION, regionAtZoom } from '../data'
import { useGoBack } from '../navigation'
import { colors, mono, radius } from '../theme'
import { createIndexWatch, gauges } from './indexWatch'
import { readShowcaseLaunch, type ShowcaseScript } from './launch'
import {
  CATEGORIES,
  COURIER_COUNT,
  COURIER_INTERVAL_MS,
  couriersAt,
  generatePlaces,
  PLACE_COUNTS,
  type Place,
} from './places'

const DEFAULT_COUNT = 50_000
const SEED = 7

/**
 * Twice the default radius, as the docs advise for dense data: at the default
 * the cities are buried under bubbles that overlap.
 */
const RADIUS = Dimensions.get('window').width * 0.12

/** A calm night map, so the bubbles are what the eye lands on. */
const MAP_LOOK = {
  userInterfaceStyle: 'dark',
  // Apple Maps only: Google Maps has no muted type.
  mapType: Platform.OS === 'ios' ? 'mutedStandard' : 'standard',
  showsPointsOfInterests: false,
  showsCompass: false,
  pitchEnabled: false,
  rotateEnabled: false,
  toolbarEnabled: false,
} as const

/** The props the showcase passes: the API both libraries share. */
interface ShowcaseMapViewProps {
  initialRegion: Region
  mapRef: (map: unknown) => void
  radius: number
  style: object
  superClusterRef: { current: unknown }
  children: ReactNode
}

interface MapHandle {
  animateToRegion(region: Region, duration?: number): void
}

const later = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms))

const twoFrames = () =>
  new Promise<void>((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
  )

const WARSAW = { latitude: 52.2297, longitude: 21.0122 }

/** What a script can do: the same things a person does on this screen. */
interface Stage {
  load(): void
  pressCategory(category: number): void
  setCouriers(on: boolean): void
  fly(region: Region, durationMs: number): void
  /** Resolves once the map shows the places the screen last asked for. */
  settled(): Promise<void>
}

/**
 * The scripts play at the same moments for every library, so two recordings
 * compare. Their timers run on the JS thread: when a library blocks it, the
 * next step waits, as a person's next tap would.
 */
const SCRIPTS: Record<ShowcaseScript, (stage: Stage) => Promise<void>> = {
  /** The places arrive, three taps on the filters, then the couriers drive. */
  demo: async (stage) => {
    stage.load()
    await stage.settled()
    // Long enough to read the map before the filters change it.
    await later(4000)
    for (const category of [1, 2, 0]) {
      stage.pressCategory(category)
      await later(1300)
    }
    await stage.settled()
    await later(2500)
    stage.setCouriers(true)
    await later(10_000)
    stage.setCouriers(false)
    await later(2000)
  },
  /** Into Warsaw until the pins show, along a street, and back out. */
  tour: async (stage) => {
    stage.load()
    await stage.settled()
    await later(1500)
    // Half way between zoom levels: on a whole one, the region's small
    // changes move the clusters between two levels.
    for (const zoom of [8.6, 10.6, 12.6]) {
      stage.fly(regionAtZoom(WARSAW.latitude, WARSAW.longitude, zoom), 1400)
      await later(2100)
    }
    stage.fly(
      regionAtZoom(WARSAW.latitude + 0.012, WARSAW.longitude + 0.05, 12.6),
      1800
    )
    await later(2600)
    stage.fly(POLAND_REGION, 1800)
    await later(2600)
  },
}

/** Before a recording's script starts: the time to start recording. */
const LAUNCH_HOLD_MS = 6000

/**
 * A places map as an app would build it, on 10,000 to 100,000 markers: the
 * places arrive, filters replace them, couriers drive between them. It runs on
 * this library or on react-native-map-clustering with the same code, so the
 * two can be compared on one device.
 */
export function ShowcaseScreen() {
  const insets = useSafeAreaInsets()
  const goBack = useGoBack()
  const [launch] = useState(readShowcaseLaunch)
  const [libraryId, setLibraryId] = useState<BenchLibraryId>(
    launch?.library ?? 'rnbc'
  )
  const [count, setCount] = useState(launch?.count ?? DEFAULT_COUNT)
  const [script, setScript] = useState<ShowcaseScript | null>(
    launch?.script ?? null
  )
  /** Starts the map over, with its places and its script. */
  const [round, setRound] = useState(0)
  const [places, setPlaces] = useState<Place[] | null>(null)
  const [category, setCategory] = useState(0)
  /** Whether the map does not show the places the screen asked for yet. */
  const [pending, setPending] = useState(false)
  const [couriersOn, setCouriersOn] = useState(false)
  const [tick, setTick] = useState(0)
  const [optionsOpen, setOptionsOpen] = useState(false)

  const library = BENCH_LIBRARIES[libraryId]
  const shown = useMemo(
    () =>
      places == null || category === 0
        ? places
        : places.filter((place) => place.category === category),
    [places, category]
  )

  const [watch] = useState(createIndexWatch)
  useEffect(() => {
    watch.onSettled(() => setPending(false))
  }, [watch])

  const mapRef = useRef<MapHandle | null>(null)
  const onMap = useCallback((map: unknown) => {
    mapRef.current = map as MapHandle | null
  }, [])

  /** Which start of the map a load belongs to: a restart begins the next. */
  const generation = useRef(0)
  const load = useCallback(() => {
    // The card says so for two frames first: on react-native-map-clustering
    // the next render is the last thing the screen draws for a while.
    setPending(true)
    // No index holds this many markers: an empty one built in between must
    // not pass for the answer.
    watch.expect(-1)
    const started = generation.current
    void twoFrames().then(() => {
      // Restarted meanwhile: these places are not the ones that map asked for.
      if (generation.current !== started) {
        return
      }
      const next = generatePlaces(count, SEED)
      watch.expect(next.length)
      setPlaces(next)
    })
  }, [count, watch])

  const pressCategory = useCallback(
    (next: number) => {
      if (places == null || next === category) {
        return
      }
      watch.expect(
        next === 0
          ? places.length
          : places.filter((place) => place.category === next).length
      )
      setPending(true)
      setCategory(next)
    },
    [places, category, watch]
  )

  // A script reads the newest of these, however long ago it started.
  const stage = useRef<Stage | null>(null)
  useEffect(() => {
    stage.current = {
      load,
      pressCategory,
      setCouriers: setCouriersOn,
      fly: (region, durationMs) =>
        mapRef.current?.animateToRegion(region, durationMs),
      settled: watch.settled,
    }
  }, [load, pressCategory, watch])

  useEffect(() => {
    let cancelled = false
    // A script that was left does nothing more, and never moves on.
    const guarded: Stage = {
      load: () => {
        if (!cancelled) stage.current?.load()
      },
      pressCategory: (next) => {
        if (!cancelled) stage.current?.pressCategory(next)
      },
      setCouriers: (on) => {
        if (!cancelled) stage.current?.setCouriers(on)
      },
      fly: (region, durationMs) => {
        if (!cancelled) stage.current?.fly(region, durationMs)
      },
      settled: () =>
        cancelled || stage.current == null
          ? new Promise<void>(() => {})
          : stage.current.settled(),
    }
    void (async () => {
      if (script == null) {
        // As an app that fetches its places: the map is there first.
        await later(400)
        guarded.load()
        return
      }
      await later(launch != null && round === 0 ? LAUNCH_HOLD_MS : 800)
      await SCRIPTS[script](guarded)
    })()
    return () => {
      cancelled = true
    }
  }, [script, round, launch])

  useEffect(() => {
    if (!couriersOn) {
      return
    }
    const interval = setInterval(
      () => setTick((value) => value + 1),
      COURIER_INTERVAL_MS
    )
    return () => clearInterval(interval)
  }, [couriersOn])

  /** Starts over with another library, another number of places or a script. */
  const restart = (next: {
    libraryId?: BenchLibraryId
    count?: number
    script?: ShowcaseScript | null
  }) => {
    setLibraryId(next.libraryId ?? libraryId)
    setCount(next.count ?? count)
    setScript(next.script === undefined ? null : next.script)
    setPlaces(null)
    setCategory(0)
    setPending(false)
    setCouriersOn(false)
    setTick(0)
    setOptionsOpen(false)
    generation.current += 1
    watch.reset()
    setRound((value) => value + 1)
  }

  // Built once per filter: the couriers' moves hand the map the same places.
  const placeMarkers = useMemo(
    () =>
      shown?.map((place) => (
        <Marker
          key={place.id}
          coordinate={{
            latitude: place.latitude,
            longitude: place.longitude,
          }}
          pinColor={CATEGORIES[place.category].color}
          tracksViewChanges={false}
        />
      )),
    [shown]
  )
  const couriers = useMemo(
    () => (couriersOn ? couriersAt(tick) : null),
    [couriersOn, tick]
  )

  const label = CATEGORIES[category].label.toLowerCase()
  const title =
    places == null
      ? pending
        ? `Loading ${count.toLocaleString('en-US')} places`
        : 'Poland'
      : category === 0
        ? `${places.length.toLocaleString('en-US')} places`
        : `${(shown?.length ?? 0).toLocaleString('en-US')} ${label}`

  return (
    <View style={styles.screen}>
      <StatusBar style="light" />
      <LibraryMap
        key={`${libraryId}-${count}-${round}`}
        library={library}
        indexRef={watch.ref}
        onMap={onMap}
      >
        {placeMarkers}
        {couriers?.map((courier) => (
          <CourierMarker
            key={courier.id}
            cluster={false}
            coordinate={{
              latitude: courier.latitude,
              longitude: courier.longitude,
            }}
          />
        ))}
      </LibraryMap>

      <View style={[styles.top, { top: insets.top + 6 }]}>
        <RoundButton name="Back" onPress={goBack} testID="back">
          <Chevron color={colors.nightText} direction="left" />
        </RoundButton>
        <StatusCard
          busy={pending}
          subtitle={
            couriersOn
              ? `${COURIER_COUNT} couriers live`
              : `${library.name.replace('react-native-', '')}${library.id === 'rnmc' ? ` ${library.version}` : ''}`
          }
          title={title}
        />
        <RoundButton
          name="Options"
          onPress={() => setOptionsOpen((open) => !open)}
          testID="showcase-options"
        >
          <Dots color={colors.nightText} />
        </RoundButton>
      </View>

      {optionsOpen ? (
        <View style={[styles.options, { top: insets.top + 72 }]}>
          <Text style={styles.optionsHeading}>Library</Text>
          <View style={styles.chips}>
            {Object.values(BENCH_LIBRARIES).map((option) => (
              <Chip
                key={option.id}
                label={option.name.replace('react-native-', '')}
                onPress={() => restart({ libraryId: option.id })}
                selected={option.id === libraryId}
                testID={`showcase-lib-${option.id}`}
              />
            ))}
          </View>
          <Text style={styles.optionsHeading}>Places</Text>
          <View style={styles.chips}>
            {PLACE_COUNTS.map((option) => (
              <Chip
                key={option}
                label={option.toLocaleString('en-US')}
                onPress={() => restart({ count: option })}
                selected={option === count}
                testID={`showcase-count-${option}`}
              />
            ))}
          </View>
          <Text style={styles.optionsHeading}>Play by itself</Text>
          <View style={styles.chips}>
            <Chip
              label="Load, filter, couriers"
              onPress={() => restart({ script: 'demo' })}
              selected={false}
              testID="showcase-script-demo"
            />
            <Chip
              label="Camera tour"
              onPress={() => restart({ script: 'tour' })}
              selected={false}
              testID="showcase-script-tour"
            />
          </View>
        </View>
      ) : null}

      <Sheet
        bottom={insets.bottom}
        category={category}
        couriersOn={couriersOn}
        onCategory={pressCategory}
        onCouriers={setCouriersOn}
        ready={places != null}
      />
    </View>
  )
}

const COURIER_ANCHOR = { x: 0.5, y: 0.5 }

/**
 * A courier: an orange dot outside the clusters. It takes `coordinate` and
 * `cluster` as a `Marker` does, which is where both libraries look for them.
 */
function CourierMarker({ coordinate }: { coordinate: LatLng; cluster: false }) {
  // With `tracksViewChanges` off, Google Maps on Android draws the dot before
  // it has its layout, so ask for it again after the mount.
  const marker = useRef<MapMarker>(null)
  useEffect(() => {
    marker.current?.redraw()
  }, [])
  return (
    <Marker
      ref={marker}
      anchor={COURIER_ANCHOR}
      cluster={false}
      coordinate={coordinate}
      tracksViewChanges={false}
      zIndex={10}
    >
      <View style={styles.courier}>
        <View style={styles.courierCore} />
      </View>
    </Marker>
  )
}

/**
 * The map of one library. Memoized, so only new markers re-render it: the
 * card and the options change without it.
 */
const LibraryMap = memo(function LibraryMap({
  library,
  indexRef,
  onMap,
  children,
}: {
  library: BenchLibrary
  indexRef: { current: unknown }
  onMap: (map: unknown) => void
  children: ReactNode
}) {
  const MapView =
    library.MapView as unknown as ComponentType<ShowcaseMapViewProps>
  return (
    <MapView
      initialRegion={POLAND_REGION}
      mapRef={onMap}
      radius={RADIUS}
      style={StyleSheet.absoluteFill}
      superClusterRef={indexRef}
      {...MAP_LOOK}
    >
      {children}
    </MapView>
  )
})

function RoundButton({
  name,
  onPress,
  testID,
  children,
}: {
  name: string
  onPress: () => void
  testID: string
  children: ReactNode
}) {
  return (
    <Pressable
      accessibilityLabel={name}
      accessibilityRole="button"
      hitSlop={6}
      onPress={onPress}
      style={({ pressed }) => [styles.round, pressed && styles.pressed]}
      testID={testID}
    >
      {children}
    </Pressable>
  )
}

/**
 * What the map shows, with a ring that turns while the map is behind. The
 * ring is animated on the JS thread on purpose: it stops when that thread
 * does, which is what a frozen app looks like.
 */
function StatusCard({
  title,
  subtitle,
  busy,
}: {
  title: string
  subtitle: string
  busy: boolean
}) {
  const [turn] = useState(() => new Animated.Value(0))
  useEffect(() => {
    if (!busy) {
      return
    }
    const loop = Animated.loop(
      Animated.timing(turn, {
        toValue: 1,
        duration: 800,
        easing: Easing.linear,
        useNativeDriver: false,
      })
    )
    loop.start()
    return () => loop.stop()
  }, [busy, turn])

  return (
    <View style={styles.card} testID="showcase-card">
      {busy ? (
        <Animated.View
          style={[
            styles.ring,
            {
              transform: [
                {
                  rotate: turn.interpolate({
                    inputRange: [0, 1],
                    outputRange: ['0deg', '360deg'],
                  }),
                },
              ],
            },
          ]}
        />
      ) : (
        <View style={styles.dot} testID="showcase-ready" />
      )}
      <View style={styles.cardText}>
        <Text
          numberOfLines={1}
          style={styles.cardTitle}
          testID="showcase-title"
        >
          {title}
        </Text>
        <Text
          numberOfLines={1}
          style={styles.cardSubtitle}
          testID="showcase-subtitle"
        >
          {subtitle}
        </Text>
      </View>
    </View>
  )
}

/**
 * The filters, two readouts and the couriers. Memoized, so the couriers'
 * moves, four a second, re-render the map and nothing else.
 */
const Sheet = memo(function Sheet({
  bottom,
  category,
  couriersOn,
  onCategory,
  onCouriers,
  ready,
}: {
  bottom: number
  category: number
  couriersOn: boolean
  onCategory: (category: number) => void
  onCouriers: (on: boolean) => void
  ready: boolean
}) {
  return (
    <View style={[styles.sheet, { paddingBottom: bottom + 10 }]}>
      {/* One row on every phone: a narrow one scrolls it, to the sheet's edges. */}
      <ScrollView
        contentContainerStyle={styles.filters}
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.filterRow}
      >
        {/* A few chips, always the same ones: nothing to virtualize. */}
        {/* react-doctor-disable-next-line react-doctor/rn-no-scrollview-mapped-list */}
        {CATEGORIES.map((option, index) => (
          <Chip
            key={option.id}
            color={index === 0 ? undefined : option.color}
            label={option.label}
            onPress={() => onCategory(index)}
            selected={index === category}
            testID={`showcase-category-${option.id}`}
          />
        ))}
      </ScrollView>
      <View style={styles.sheetFooter}>
        <Gauges />
        <Text style={styles.switchLabel}>Couriers</Text>
        <Switch
          accessibilityLabel="Couriers"
          disabled={!ready}
          ios_backgroundColor="#1B2A4A"
          onValueChange={onCouriers}
          testID="showcase-couriers"
          thumbColor="#FFFFFF"
          trackColor={{ false: '#1B2A4A', true: colors.courier }}
          value={couriersOn}
        />
      </View>
    </View>
  )
})

/**
 * A chip is 34 points tall, so it is pressed from 5 points above and below
 * too. A touch outside the parent never reaches the chip: the rows of chips
 * are padded by `CHIP_REACH` and pulled back by as much.
 */
const CHIP_REACH = 5
const CHIP_HIT_SLOP = { top: CHIP_REACH, bottom: CHIP_REACH, left: 3, right: 3 }

function Chip({
  label,
  selected,
  onPress,
  testID,
  color,
}: {
  label: string
  selected: boolean
  onPress: () => void
  testID: string
  /** A dot in front of the label: the colour of a category's pins. */
  color?: string
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      hitSlop={CHIP_HIT_SLOP}
      onPress={onPress}
      style={[styles.chip, selected && styles.chipSelected]}
      testID={testID}
    >
      {color == null ? null : (
        <View style={[styles.chipDot, { backgroundColor: color }]} />
      )}
      <Text style={[styles.chipLabel, selected && styles.chipLabelSelected]}>
        {label}
      </Text>
    </Pressable>
  )
}

const SAMPLE_INTERVAL_MS = 500

/**
 * How long the library took to index the places' last change, and the JS
 * frame rate, read twice a second. A frame callback runs only when the JS
 * thread is free, so their rate is that thread's frame rate.
 */
function Gauges() {
  const [sample, setSample] = useState<{ builtMs: number | null; fps: number }>(
    { builtMs: null, fps: 0 }
  )
  useEffect(() => {
    let frames = 0
    let frameId = requestAnimationFrame(function countFrame() {
      frames += 1
      frameId = requestAnimationFrame(countFrame)
    })
    let sampledAt = performance.now()
    const interval = setInterval(() => {
      const now = performance.now()
      setSample({
        builtMs: gauges.builtMs,
        fps: Math.round((frames * 1000) / (now - sampledAt)),
      })
      frames = 0
      sampledAt = now
    }, SAMPLE_INTERVAL_MS)
    return () => {
      cancelAnimationFrame(frameId)
      clearInterval(interval)
    }
  }, [])

  return (
    <View style={styles.gauges}>
      <Gauge
        label="Index built"
        testID="showcase-built"
        value={
          sample.builtMs == null
            ? '–'
            : `${(sample.builtMs / 1000).toFixed(2)} s`
        }
      />
      <Gauge
        label="JS thread"
        testID="showcase-fps"
        value={`${sample.fps} fps`}
      />
    </View>
  )
}

function Gauge({
  label,
  value,
  testID,
}: {
  label: string
  value: string
  testID: string
}) {
  return (
    <View>
      <Text style={styles.gaugeValue} testID={testID}>
        {value}
      </Text>
      <Text style={styles.gaugeLabel}>{label}</Text>
    </View>
  )
}

const SHEET_PADDING = 16

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.night,
  },
  top: {
    position: 'absolute',
    left: 12,
    right: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  round: {
    alignItems: 'center',
    justifyContent: 'center',
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.nightLine,
    backgroundColor: colors.night,
  },
  pressed: {
    opacity: 0.6,
  },
  card: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    height: 56,
    paddingHorizontal: 16,
    borderRadius: 28,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.nightLine,
    backgroundColor: colors.night,
  },
  ring: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 3,
    borderColor: 'rgba(127, 168, 255, 0.28)',
    borderTopColor: colors.accent,
  },
  dot: {
    width: 10,
    height: 10,
    marginHorizontal: 5,
    borderRadius: 5,
    backgroundColor: colors.good,
  },
  cardText: {
    flex: 1,
  },
  cardTitle: {
    color: colors.nightText,
    fontSize: 16,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  cardSubtitle: {
    marginTop: 1,
    color: colors.nightMuted,
    fontSize: 12,
  },
  options: {
    position: 'absolute',
    left: 12,
    right: 12,
    gap: 8,
    padding: 16,
    borderRadius: radius.large,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.nightLine,
    backgroundColor: colors.night,
  },
  optionsHeading: {
    marginTop: 4,
    color: colors.nightMuted,
    fontSize: 13,
    fontWeight: '600',
  },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    gap: 14,
    paddingTop: 16,
    paddingHorizontal: SHEET_PADDING,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.nightLine,
    backgroundColor: colors.night,
  },
  sheetFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  switchLabel: {
    color: colors.nightText,
    fontSize: 14,
    fontWeight: '600',
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginVertical: -CHIP_REACH,
    paddingVertical: CHIP_REACH,
  },
  filterRow: {
    flexGrow: 0,
    marginHorizontal: -SHEET_PADDING,
    marginVertical: -CHIP_REACH,
  },
  filters: {
    gap: 6,
    paddingHorizontal: SHEET_PADDING,
    paddingVertical: CHIP_REACH,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 34,
    paddingHorizontal: 11,
    borderRadius: 17,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.nightLine,
    backgroundColor: 'rgba(141, 180, 255, 0.09)',
  },
  chipSelected: {
    borderColor: colors.brand,
    backgroundColor: colors.brand,
  },
  chipDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  chipLabel: {
    color: '#C9D6F2',
    fontSize: 13.5,
    fontWeight: '600',
  },
  chipLabelSelected: {
    color: colors.onBrand,
  },
  gauges: {
    flex: 1,
    flexDirection: 'row',
    gap: 22,
  },
  gaugeValue: {
    color: colors.nightText,
    fontFamily: mono,
    fontSize: 16,
    fontWeight: '700',
  },
  gaugeLabel: {
    marginTop: 1,
    color: colors.nightMuted,
    fontSize: 12,
  },
  courier: {
    alignItems: 'center',
    justifyContent: 'center',
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    borderColor: '#FFFFFF',
    backgroundColor: colors.courier,
  },
  courierCore: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: '#FFFFFF',
  },
})
