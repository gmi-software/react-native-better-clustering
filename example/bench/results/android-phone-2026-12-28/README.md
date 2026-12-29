# Android phone, 28 December 2026: props for slower phones

What the settings for slower phones change on a real mid-range phone. The docs page [Performance model](../../../../docs/docs/performance.md#slower-phones) uses these numbers.

**This is not a released version.** The app was built from `main@6674068` (after 1.2.0) with a benchmark patch. The patch is not in this repository. It changed these things:

- The benchmark also measures frames on the UI thread, moves the camera with an animation, and jumps to zoom levels 8.1 and 9.1. It has no re-render phase and no live phase.
- A row of buttons picks a variant (see below).
- In the library, every default cluster bubble also reports to the benchmark when it mounts. Three variants also turn on prototype code in the library.

**Do not compare these numbers with reports that have `"driver": "app"`, or with the [2 November results](../android-phone-2026-11-02/README.md).** Maestro drove these runs, and the phases are different.

- Device: Realme 8 Pro (`RMX3081`), Android 13, arm64-v8a. Google Maps used a real API key, which is not in the repository.
- Build: the example app in Release (Hermes), arm64-v8a.
- Runs: 3 for each case, 48 in total, on 28 December 2026 between 21:30 and 23:20 UTC. All 48 finished every phase. The battery was between 54% and 100% and between 29.3 and 35.1 °C. Each file has the values in `phone`.
- Files: `<library>-<variant>-<markers>-r<run>.json`, one run per file, as the runner wrote them. `rnbc` is this library, `rnmc` is react-native-map-clustering 4.0.0. `summarize.mjs` does not know the variants, so it would mix them: do not use it here.
- `load` and `loadEnd` in the files are the load of the computer that ran Maestro, before and after the run (its averages over 1, 5 and 15 minutes). The app ran on the phone, so this is not the load of the phone. Four runs have a value above 60. Two of them started under that load: `rnbc-default-50000-r3` and `rnbc-radius2-50000-r2`. Each is the slowest of its three runs in some rows and the fastest in others. We did not test the effect.

## Variants

| Variant | What it is |
| --- | --- |
| `default` | This library with its default props and its default bubble |
| `radius2` | `radius` is 12% of the map width, twice the default |
| `settle` | `clusterUpdateIntervalMs={0}` |
| `interval500` | `clusterUpdateIntervalMs={500}` |
| `margin50` | `clusterRenderMargin={50}`, half the default |
| `noanim` | `animationEnabled={false}` |
| `noclock` | `default` without the clock that the benchmark draws on every frame |
| `shared` | The benchmark's simple bubble through `renderCluster`, the same for both libraries |
| `plain`, `memo`, `limit` | Prototypes that are not in the library. No prop turns them on |

## Metrics

- **Zoom**: the camera zooms from 8 to 10 and back, in two animated moves of 1.5 s each (`animateToRegion`), not a finger gesture. The table adds both moves.
- **Jumps to 8.1 and 9.1**: the camera jumps there without an animation. Just above a whole zoom level, the clusters have just split, so the most markers show. The table adds both jumps.
- **Blocked**: for every gap between two frames that is longer than 50 ms, the part above 50 ms, added up until the map is quiet. So it can be longer than the move.
- **Longest freeze**: the longest gap between two frames on the UI thread.
- **6 jumps to whole zooms**: the camera jumps to six whole zoom levels, one after another, without an animation. "Blocked" adds all six.
- **Press**: from the press on the largest cluster until the camera stops. With `radius2` that is another cluster: 7,018 markers instead of 1,825. So its press time is not for the same camera move, and you cannot compare it with the others.

On Android a freeze of the UI thread also delays the JS frames. So do not add "JS blocked" to "UI blocked".

## 50,000 markers

Milliseconds, median (min–max) of 3 runs.

| | `default` | `radius2` | `settle` | `noanim` |
| --- | --- | --- | --- | --- |
| First markers | 1,170 (1,134–1,221) | 1,044 (1,025–1,060) | 1,142 (1,102–1,246) | 1,111 (1,093–1,126) |
| Zoom: JS blocked | 5,736 (5,681–8,852) | 2,014 (1,888–2,131) | 1,339 (1,261–1,456) | 4,841 (4,736–5,213) |
| Zoom: UI blocked | 4,465 (4,358–7,354) | 1,378 (1,139–1,380) | 708 (658–850) | 4,207 (4,147–4,631) |
| Zoom: longest UI freeze | 1,160 (1,138–1,870) | 322 (294–360) | 330 (327–352) | 1,235 (1,215–1,248) |
| Zoom: mounts | 859 (858–1,262) | 319 (309–324) | 215 (215–215) | 990 (963–1,035) |
| Jumps to 8.1, 9.1: JS blocked | 5,543 (5,143–5,580) | 1,000 (936–1,127) | 5,562 (5,550–5,780) | 2,994 (2,843–3,292) |
| Jumps to 8.1, 9.1: UI blocked | 3,589 (3,524–3,670) | 636 (600–664) | 3,923 (3,794–4,061) | 2,489 (2,410–2,720) |
| Jumps to 8.1, 9.1: longest UI freeze | 1,264 (1,157–1,339) | 323 (313–351) | 1,276 (1,154–1,286) | 1,414 (1,338–1,417) |
| 6 jumps to whole zooms: JS blocked | 2,742 (2,573–2,801) | 653 (641–712) | 2,802 (2,633–2,810) | 2,326 (2,286–2,433) |
| 6 jumps to whole zooms: UI blocked | 1,655 (1,542–1,666) | 392 (384–410) | 1,638 (1,549–1,678) | 2,086 (2,002–2,144) |
| 6 jumps to whole zooms: longest UI freeze | 444 (430–455) | 162 (157–185) | 418 (415–449) | 883 (882–918) |
| Press: until the camera stops | 1,058 (1,046–1,061) | 485 (473–539) | 1,115 (1,033–1,146) | 620 (619–622) |
| Pan: UI blocked | 98 (16–98) | 6 (0–57) | 190 (163–215) | 94 (62–110) |
| Pan: longest UI freeze | 77 (57–94) | 56 (45–102) | 227 (203–229) | 99 (78–100) |
| Markers and bubbles at zoom 8.1 | 399 | 98 | 399 | 399 |

`margin50`, `interval500` and `noclock` ran later, in another build of the same code with two more variants. Compare them with `noclock`:

| | `noclock` | `margin50` | `interval500` |
| --- | --- | --- | --- |
| Zoom: UI blocked | 4,988 (4,477–6,052) | 3,396 (3,063–3,504) | 5,051 (3,395–5,728) |
| Zoom: longest UI freeze | 1,174 (1,156–1,576) | 879 (849–889) | 1,166 (804–1,358) |
| Jumps to 8.1, 9.1: UI blocked | 3,144 (2,970–3,293) | 2,268 (2,117–2,274) | 3,264 (3,162–3,744) |
| Jumps to 8.1, 9.1: longest UI freeze | 1,214 (1,188–1,282) | 900 (879–918) | 1,131 (1,048–1,207) |
| Press: until the camera stops | 1,057 (1,048–1,073) | 982 (966–1,136) | 1,089 (1,077–1,108) |
| Pan: UI blocked | 83 (44–104) | 42 (31–43) | 142 (121–161) |
| Markers and bubbles at zoom 8.1 | 399 | 305 | 399 |

Both libraries with the same simple bubble:

| | `rnbc` `shared` | `rnmc` `shared` |
| --- | --- | --- |
| First markers | 1,074 (1,037–1,106) | 5,428 (5,400–5,435) |
| Zoom: UI blocked | 3,344 (3,217–3,574) | 1,793 (1,788–1,940) |
| Zoom: longest UI freeze | 1,187 (1,169–1,198) | 1,126 (1,102–1,212) |
| Jumps to 8.1, 9.1: UI blocked | 2,172 (2,117–2,184) | 5,012 (4,770–6,584) |
| 6 jumps to whole zooms: UI blocked | 2,026 (1,979–2,048) | 4,256 (4,080–4,374) |
| Press: until the camera stops | 542 (528–560) | 532 (501–611) |
| Markers and bubbles at zoom 8.1 | 399 | 666 |

## 10,000 and 100,000 markers

| | 10,000 `default` | 10,000 `noanim` | 100,000 `default` | 100,000 `noanim` |
| --- | --- | --- | --- | --- |
| Zoom: UI blocked | 3,001 (2,774–3,069) | 2,594 (2,316–2,606) | 5,548 (5,210–6,125) | 3,442 (3,262–3,530) |
| Zoom: longest UI freeze | 804 (802–871) | 924 (901–1,017) | 1,226 (1,203–1,547) | 1,183 (1,174–1,269) |
| Jumps to 8.1, 9.1: UI blocked | 1,628 (1,524–1,728) | 1,192 (1,173–1,267) | 4,312 (4,083–4,392) | 2,694 (2,686–2,851) |
| Jumps to 8.1, 9.1: longest UI freeze | 798 (757–878) | 921 (897–946) | 1,191 (1,121–1,276) | 1,386 (1,347–1,480) |
| Press: until the camera stops | 949 (905–1,008) | 578 (577–594) | 1,276 (1,158–1,338) | 643 (624–644) |
| Pan: UI blocked | 46 (41–54) | 17 (6–29) | 41 (28–95) | 17 (4–63) |
| Markers and bubbles at zoom 8.1 | 360 | 360 | 391 | 391 |

## Reading it

- **A larger `radius` helps with the first markers, the zoom and the jumps.** In a pan the ranges overlap, so three runs do not show a clear gain. Its press time cannot be compared (see "Press" above). With `radius2` there are 98 markers and bubbles on the map at zoom 8.1 instead of 399.
- **`settle` moves work to the end of the move.** Here both moves end on a whole zoom level, where the fewest markers show, so this is its best case. The jumps to 8.1 and 9.1 do not get faster. A pan blocks the UI thread for longer than with the default, and its longest freeze grows from 77 to 227 ms.
- **`noanim` makes presses and the jumps to 8.1 and 9.1 faster, but the longest freeze can get longer.** At 50,000 markers it helps little in the zoom. In the six jumps to whole zoom levels it blocks the UI thread for longer than the default: 2,086 against 1,655 ms. The longest freeze there is twice as long: 883 against 444 ms.
- **`interval500` does not help.** One change of the cluster level is enough to freeze the map, and the interval does not make it cheaper.
- **react-native-map-clustering** waits until the camera stops, so it blocks the UI thread less in the zoom. It needs longer for the first markers and for the jumps.
- The variants ran in blocks, one block after another, and we did not measure two settings together.
