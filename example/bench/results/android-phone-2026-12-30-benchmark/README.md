# Android phone, 30 December 2026: the device benchmark before 1.3.0

The [device benchmark](../../README.md) on a real mid-range phone: react-native-map-clustering 4.0.0 against this library at `main@628b698`, which has everything that was merged for 1.3.0 by that day, the `'auto'` default of `clusterUpdateIntervalMs` included. The README's first table uses these numbers.

- **Not a released version.** A build of `main` after 1.2.0 and before 1.3.0.
- **Do not compare these numbers with the [2 November results](../android-phone-2026-11-02/README.md).** Maestro drove those runs and read the screen during the phases. Here the app drives itself (`"driver": "app"`), so both libraries were measured again.
- Device: Realme 8 Pro (`RMX3081`), Snapdragon 720G (`SM7125`), Android 13, arm64-v8a, over USB. Google Maps used a real API key, which is not in the repository.
- Build: the example app in Release (Hermes), `-PreactNativeArchitectures=arm64-v8a`, from the branch that adds the Showcase to the example. Its `package/` and `example/src/bench` are those of `main@628b698`.
- Runs: 3 rounds. Each round ran every size, react-native-map-clustering first and this library after it, one run per `run.mjs` call, with 45 s between runs. All 18 runs passed at the first attempt. The phone stayed plugged in with the screen on; its battery went from 26.7 to 28.4 °C.
- One report per run: `<library>-<markers>-r<round>.json`, with `rnmc` for react-native-map-clustering and `rnbc` for this library.

Medians of the 3 runs (`node bench/summarize.mjs bench/results/android-phone-2026-12-30-benchmark/*.json`):

| Markers | Library | Version | Runs | First markers (ms) | Longest JS freeze, mount (ms) | Memory after mount (+MB) | JS blocked, 10 re-renders (ms) | Remounts, 10 re-renders | Fewest on map, re-renders | JS blocked, zoom (ms) | Markers rendered at zoom 8 | Pressed cluster (points) | Press to camera settled (ms) | Longest JS freeze, press (ms) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 10,000 | react-native-better-clustering | main | 3 | 686.1 | 482.3 | 104.4 | 87 | 0 | 61 | 1,122.7 | 109 | 359 | 506.9 | 846.5 |
| 10,000 | react-native-map-clustering | 4.0.0 | 3 | 1,038.5 | 946 | 121.5 | 9,076.8 | 0 | 61 | 3,519.8 | 590 | 359 | 422.1 | 1,360 |
| 50,000 | react-native-better-clustering | main | 3 | 1,034.9 | 545.9 | 159.6 | 1,040.3 | 0 | 64 | 2,100 | 105 | 1,825 | 536.7 | 936.9 |
| 50,000 | react-native-map-clustering | 4.0.0 | 3 | 5,428.3 | 5,201.5 | 179.7 | 52,962 | 0 | 63 | 6,862 | 739 | 1,825 | 491.2 | 1,673.8 |
| 100,000 | react-native-better-clustering | main | 3 | 1,493.5 | 707.8 | 208.7 | 2,305.4 | 0 | 63 | 2,373.3 | 109 | 3,266 | 561.9 | 1,025.7 |
| 100,000 | react-native-map-clustering | 4.0.0 | 3 | 10,980.4 | 10,555.3 | 253.2 | 109,962 | 0 | 63 | 8,940.6 | 736 | 3,266 | 531 | 1,526.2 |

The live phase:

| Markers | Library | Version | Runs | Age of the map, mean (ms) | Updates shown (of 100) | Lag, median (ms) | Lag, max (ms) | Last update shown after (ms) | Index builds | JS blocked, live (ms) | Longest JS freeze, live (ms) | Dropped JS frames, live | Memory after live (+MB) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 10,000 | react-native-better-clustering | main | 3 | 112.3 | 96 | 60.7 | 147.6 | 55.4 | 100 | 20.5 | 70.5 | 57 | 176.7 |
| 10,000 | react-native-map-clustering | 4.0.0 | 3 | 569.9 | 10 | 77.6 | 152.9 | 152.9 | 11 | 10,102.4 | 969.3 | 653 | 256.2 |
| 50,000 | react-native-better-clustering | main | 3 | 178.8 | 86 | 92.9 | 176.1 | 97.1 | 100 | 8.2 | 58.2 | 146 | 254.2 |
| 50,000 | react-native-map-clustering | 4.0.0 | 3 | 2,829.1 | 2 | 1,017 | 1,017 | 1,017 | 3 | 15,880.5 | 5,216.4 | 986 | 675.2 |
| 100,000 | react-native-better-clustering | main | 3 | 321 | 66 | 201.5 | 501.7 | 196.4 | 76 | 939.7 | 103.7 | 292 | 323.6 |
| 100,000 | react-native-map-clustering | 4.0.0 | 3 | 5,719.7 | 1 | 1,539.4 | 1,539.4 | 1,539.4 | 2 | 22,006.7 | 10,765.9 | 1,349 | 1,136.6 |

The four numbers of the README's table in each run:

| 50,000 markers, ms | Round 1 | Round 2 | Round 3 |
| --- | --- | --- | --- |
| First markers: react-native-map-clustering 4.0.0 | 5,427 | 5,428 | 5,440 |
| First markers: react-native-better-clustering main | 1,080 | 1,035 | 1,001 |
| Longest JS freeze, mount: react-native-map-clustering 4.0.0 | 5,202 | 5,206 | 5,196 |
| Longest JS freeze, mount: react-native-better-clustering main | 586 | 546 | 540 |
| JS blocked, 10 re-renders: react-native-map-clustering 4.0.0 | 52,867 | 52,962 | 53,150 |
| JS blocked, 10 re-renders: react-native-better-clustering main | 1,076 | 1,040 | 1,014 |
| Age of the map: react-native-map-clustering 4.0.0 | 2,830 | 2,813 | 2,829 |
| Age of the map: react-native-better-clustering main | 179 | 179 | 176 |

## Reading it

- **The runs agree.** With 50,000 markers the first markers took 1,001 to 1,080 ms with this library and 5,427 to 5,440 ms with react-native-map-clustering. Three runs separate the libraries in every row above.
- **Opening the map.** The first markers are there after 1.0 s against 5.4 s with 50,000 markers, and after 1.5 s against 11.0 s with 100,000. The longest JS freeze until then is 0.55 s against 5.2 s (50,000 markers; medians of the runs, as every number here). With 10,000 markers the difference is smaller: 0.69 s against 1.04 s.
- **Re-renders with new marker elements.** 10 of them block JS for 1.0 s against 53 s with 50,000 markers, and for 2.3 s against 110 s with 100,000. An app that keeps the same children, for example with `useMemo`, does not pay this in either library.
- **Live updates.** With 50,000 markers the positions the map holds are on average 0.18 s old against 2.8 s. It gets 86 of the 100 updates against 2 and builds its index 100 times against 3, with JS blocked for 8 ms of the phase against 15.9 s. With 100,000 markers they are 0.32 s old against 5.7 s, and it gets 66 updates against 1. These numbers time the effect that runs after React commits an update to `react-native-maps`. The native map draws it later, in both libraries, so the screen is older than they say ([method](../../README.md)).
- **Press.** From the press of a cluster to the camera settling, this library took 0.54 s and react-native-map-clustering 0.49 s (50,000 markers, same bubble): it is not faster there.
- **Do not use the zoom phase of these runs to compare the libraries.** At its first step (zoom 8) react-native-map-clustering had 739 markers and bubbles on the map, where it had 183 on 2 November; at zoom 10 it had 501, as then (512). Why is not known, and that step is most of its zoom time. For zooming, see the [zoom results](../android-phone-2026-12-30/README.md) of the same day, which time animated zooms.
- **Memory** is the app's total PSS (`dumpsys meminfo`), comparable between these builds but not with iOS's `phys_footprint`.
