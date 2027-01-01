# Android phone, 1 January 2027: the device benchmark before 1.4.0

The [device benchmark](../../README.md) on a real mid-range phone: react-native-map-clustering 4.0.0 against this library at `main@38f2e17`, the code that is to become 1.4.0. The README's first table uses these numbers.

- **Not a released version.** A build of `main` after 1.3.1 and before 1.4.0.
- **Do not credit this library with the whole difference to the [30 December results](../android-phone-2026-12-30-benchmark/README.md).** The phone and the script are the same, but the example app moved from React Native 0.85 and react-native-maps 1.27.2 to 0.88.2 and 1.29.11 in between.
- Device: Realme 8 Pro (`RMX3081`), Snapdragon 720G (`SM7125`), Android 13, arm64-v8a, over USB. Google Maps used a real API key, which is not in the repository.
- Build: the example app in Release (Hermes), `-PreactNativeArchitectures=arm64-v8a`, under its own application id.
- Runs: 3 rounds. Each round ran every size, react-native-map-clustering first and this library after it, one run per `run.mjs` call, with 45 s between runs. All 18 runs passed at the first attempt. The phone stayed plugged in with the screen on.
- One report per run: `<library>-<markers>-r<round>.json`, with `rnmc` for react-native-map-clustering and `rnbc` for this library.

Medians of the 3 runs (`node bench/summarize.mjs bench/results/android-phone-2027-01-01-benchmark/*.json`):

| Markers | Library | Version | Runs | First markers (ms) | Longest JS freeze, mount (ms) | Memory after mount (+MB) | JS blocked, 10 re-renders (ms) | Remounts, 10 re-renders | Fewest on map, re-renders | JS blocked, zoom (ms) | Markers rendered at zoom 8 | Pressed cluster (points) | Press to camera settled (ms) | Longest JS freeze, press (ms) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 10,000 | react-native-better-clustering | main | 3 | 397.1 | 264.3 | 138.4 | 0 | 0 | 61 | 800.7 | 109 | 359 | 508.2 | 718.4 |
| 10,000 | react-native-map-clustering | 4.0.0 | 3 | 1,027.6 | 941.9 | 140.7 | 8,991.6 | 0 | 61 | 2,876.4 | 590 | 359 | 419.9 | 1,443.7 |
| 50,000 | react-native-better-clustering | main | 3 | 786.6 | 356.1 | 172.2 | 879.6 | 0 | 64 | 2,215.2 | 105 | 1,825 | 554.3 | 1,124.1 |
| 50,000 | react-native-map-clustering | 4.0.0 | 3 | 5,382.7 | 5,175.3 | 207.3 | 52,617.9 | 0 | 63 | 6,325.2 | 739 | 1,825 | 467.2 | 1,631.5 |
| 100,000 | react-native-better-clustering | main | 3 | 1,303.4 | 686.1 | 239.1 | 2,149.8 | 0 | 63 | 2,322 | 109 | 3,266 | 544.7 | 1,138.7 |
| 100,000 | react-native-map-clustering | 4.0.0 | 3 | 10,915.3 | 10,523.9 | 269.7 | 108,355 | 0 | 63 | 8,872.6 | 736 | 3,266 | 531.2 | 1,823.4 |

The live phase:

| Markers | Library | Version | Runs | Age of the map, mean (ms) | Updates shown (of 100) | Lag, median (ms) | Lag, max (ms) | Last update shown after (ms) | Index builds | JS blocked, live (ms) | Longest JS freeze, live (ms) | Dropped JS frames, live | Memory after live (+MB) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 10,000 | react-native-better-clustering | main | 3 | 106.6 | 96 | 55.5 | 97.1 | 56.3 | 100 | 5.6 | 55.6 | 33 | 190.7 |
| 10,000 | react-native-map-clustering | 4.0.0 | 3 | 581.9 | 10 | 105.6 | 137.1 | 88.2 | 11 | 10,026.1 | 966.9 | 649 | 265.3 |
| 50,000 | react-native-better-clustering | main | 3 | 167.2 | 86 | 77.9 | 232.8 | 149.3 | 100 | 55.1 | 68 | 80 | 267.2 |
| 50,000 | react-native-map-clustering | 4.0.0 | 3 | 2,805.9 | 2 | 931.8 | 931.8 | 931.8 | 3 | 15,740.5 | 5,189.9 | 980 | 665.6 |
| 100,000 | react-native-better-clustering | main | 3 | 209.6 | 82 | 116.9 | 349.4 | 150.6 | 96 | 360.5 | 119.4 | 118 | 323.4 |
| 100,000 | react-native-map-clustering | 4.0.0 | 3 | 5,604.6 | 1 | 1,309.1 | 1,309.1 | 1,309.1 | 2 | 21,645.3 | 10,573 | 1,333 | 1,090.5 |

The four numbers of the README's table in each run:

| 50,000 markers, ms | Round 1 | Round 2 | Round 3 |
| --- | --- | --- | --- |
| First markers: react-native-map-clustering 4.0.0 | 5,359 | 5,383 | 5,424 |
| First markers: react-native-better-clustering main | 787 | 836 | 741 |
| Longest JS freeze, mount: react-native-map-clustering 4.0.0 | 5,106 | 5,175 | 5,202 |
| Longest JS freeze, mount: react-native-better-clustering main | 359 | 356 | 333 |
| JS blocked, 10 re-renders: react-native-map-clustering 4.0.0 | 52,335 | 52,618 | 52,849 |
| JS blocked, 10 re-renders: react-native-better-clustering main | 870 | 880 | 895 |
| Age of the map: react-native-map-clustering 4.0.0 | 2,783 | 2,806 | 2,821 |
| Age of the map: react-native-better-clustering main | 170 | 167 | 159 |

## Reading it

- **The runs agree.** With 50,000 markers the first markers took 741 to 836 ms with this library and 5,359 to 5,424 ms with react-native-map-clustering.
- **Opening the map.** The first markers are there after 0.79 s against 5.4 s with 50,000 markers, and after 1.3 s against 10.9 s with 100,000. With 10,000 markers the difference is smaller: 0.40 s against 1.03 s.
- **Re-renders with new marker elements.** 10 of them block JS for 0.88 s against 53 s with 50,000 markers, and for 2.1 s against 108 s with 100,000. An app that keeps the same children, for example with `useMemo`, does not pay this in either library.
- **Live updates.** With 50,000 markers the positions the map holds are on average 0.17 s old against 2.8 s. These numbers time the effect that runs after React commits an update to `react-native-maps`. The native map draws it later, in both libraries, so the screen is older than they say ([method](../../README.md)).
- **Press.** From the press of a cluster to the camera settling, this library took 0.55 s and react-native-map-clustering 0.47 s (50,000 markers, same bubble): it is not faster there.
- **Do not use the zoom phase of these runs to compare the libraries.** As on 30 December, react-native-map-clustering had 739 markers and bubbles on the map at its first step (zoom 8), and why is not known. For zooming, see the [zoom results](../android-phone-2027-01-01/README.md) of the same day, which time animated zooms.
- **Memory** is the app's total PSS (`dumpsys meminfo`), comparable between these builds but not with iOS's `phys_footprint`.
