# Android phone, 1 January 2027: zooms before 1.4.0

Zooms, pans and a cluster press on a real mid-range phone, with the code that is to become 1.4.0, with 1.3.0, and with react-native-map-clustering 4.0.0. The README and the docs page [Performance model](../../../../docs/docs/performance.md#slower-phones) use these numbers.

- **`main` is `38f2e17`**, after 1.3.1. It has the shared bubble images ([#198](https://github.com/gmi-software/react-native-better-clustering/pull/198)) and the cheaper animation ([#200](https://github.com/gmi-software/react-native-better-clustering/pull/200)).
- **The benchmark screen is not in this repository.** It draws 50,000 markers and moves the camera with `animateToRegion`, not with a finger. Its build also had a switch for an experiment, which was off in these runs. `summarize.mjs` does not know its steps.
- Device: Realme 8 Pro (`RMX3081`), Snapdragon 720G, Android 13, arm64-v8a. Google Maps used a real API key, which is not in the repository.
- Build: the example app in Release (Hermes), React Native 0.88.2, react-native-maps 1.29.11, Reanimated 4.7.1. 1.3.0 is the library code of the `v1.3.0` tag in the same app, with the same dependencies.
- Two sessions, each with its variants in turn. All runs finished. `main` was measured in both: compare 1.3.0 only with `main-…-second`.
- **Do not compare these numbers with the [30 December results](../android-phone-2026-12-30/README.md).** The moves are the same, but React Native was 0.85 and react-native-maps 1.27.2 there. Both libraries are slower with the newer versions when a bubble is made of views.

## Moves

- **4 zooms**: from zoom 8 to 10 and back, and from 8.1 to 9.6 and back, over a whole country, 1 s each.
- **Slow pan, fast pan**: half a screen in 1 s, and a full screen in 0.5 s, at zoom 8.1.
- **2 city zooms**: from 12 to 13.5 and back, where almost all markers are plain pins.
- **Press**: on the largest cluster of the country view, 1,825 markers, until the camera stops.
- **Blocked**: for every gap between two UI frames that is longer than 50 ms, the part above 50 ms, added up until the map is quiet. So it includes the work after the map stops.
- **Longest freeze**: the longest gap between two UI frames, from 25 ms up. So a move can have a longest freeze of 33 ms and no blocked time.

Milliseconds, median (min–max).

## Each library with its own bubble

| | `main`, 5 runs | react-native-map-clustering, 5 runs |
| --- | --- | --- |
| 4 zooms: blocked, added up | 716 (518–812) | 8,685 (8,604–8,766) |
| 4 zooms: longest freeze | 230 (213–262) | 3,164 (3,132–3,213) |
| Slow pan: blocked | 0 (0–0) | 556 (540–557) |
| Fast pan: blocked | 0 (0–16) | 1,326 (1,278–1,376) |
| Fast pan: longest freeze | 33 (33–66) | 1,376 (1,328–1,426) |
| 2 city zooms: cluster updates while moving | 17 (16–18) | 0 (0–1) |
| Press: until the camera stops | 862 (836–881) | Not measured |

## Both with the same simple bubble, made of views

| | `main`, 5 runs | react-native-map-clustering, 5 runs |
| --- | --- | --- |
| 4 zooms: blocked, added up | 4,336 (4,157–4,762) | 8,225 (8,163–8,308) |
| 4 zooms: longest freeze | 1,361 (1,327–1,427) | 3,131 (3,052–3,132) |
| Slow pan: blocked | 144 (143–226) | 540 (524–574) |
| Fast pan: blocked | 652 (636–718) | 1,146 (1,130–1,179) |
| Press: until the camera stops | 529 (525–553) | Not measured |

## 1.3.0 against `main`, in the same session

| | 1.3.0, 5 runs | `main`, 5 runs |
| --- | --- | --- |
| Default bubble, 4 zooms: blocked | 10,987 (7,206–12,561) | 748 (570–764) |
| Default bubble, 4 zooms: longest freeze | 2,404 (1,558–3,049) | 229 (213–262) |
| Default bubble, fast pan: blocked | 830 (814–897) | 0 (0–0) |
| Simple bubble, 4 zooms: blocked | 4,303 (4,008–4,417) | 4,140 (3,942–4,595) |
| Simple bubble, 4 zooms: longest freeze | 1,393 (1,344–1,427) | 1,393 (1,344–1,425) |

## Props that change how much there is to draw

`main` with its own bubble.

| | Defaults, 5 runs | `clusterUpdateIntervalMs={0}`, 3 runs | `clusterRenderMargin={50}`, 3 runs | `radius` × 1.5, 3 runs | `radius` × 2, 3 runs |
| --- | --- | --- | --- | --- | --- |
| 4 zooms: blocked | 716 (518–812) | 681 (537–713) | 679 (519–1,103) | 1,033 (721–1,064) | 477 (365–480) |
| 4 zooms: longest freeze | 230 (213–262) | 246 (229–246) | 197 (197–246) | 148 (147–164) | 147 (98–148) |
| Fast pan: longest freeze | 33 (33–66) | 82 (82–82) | 33 (33–49) | 0 (0–33) | 0 (0–33) |
| Press: until the camera stops | 862 (836–881) | 882 (873–998) | 838 (800–924) | 507 (505–564), another cluster | 473 (455–505), another cluster |
| Markers and bubbles at zoom 8 | 326 | 326 | 326 | 152 | 77 |

A longest freeze of 0 means that no gap was over 25 ms.

## Reading it

- **With the default bubble, a zoom is no longer mostly a freeze.** The gain needs Android and react-native-maps 1.29.0 or newer, and it is the library's own bubble that gets it.
- **A bubble from `renderCluster` is as slow as in 1.3.0.** It is made of views, which the phone draws one by one.
- **The props matter less now.** Half the render margin is not better than the noise, and a radius of 1.5 times the default only shortens the longest freeze. Twice the default still takes a third off, for a quarter of the clusters.
- One phone, one marker count and one set of points.
