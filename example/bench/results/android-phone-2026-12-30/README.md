# Android phone, 30 December 2026: `clusterUpdateIntervalMs="auto"`

What the `'auto'` default of 1.3.0 changes on a real mid-range phone, next to the 1.2.0 default (`100`), `0`, and react-native-map-clustering 4.0.0. The docs page [Performance model](../../../../docs/docs/performance.md#slower-phones) and the README use these numbers.

- **Not a released version.** The app was built from the branch that adds `'auto'`, on `main@6aac828` (after 1.2.0).
- **The benchmark screen is not in this repository.** It draws 50,000 markers and moves the camera with `animateToRegion`, not with a finger. `summarize.mjs` does not know its steps.
- Device: Realme 8 Pro (`RMX3081`), Android 13, arm64-v8a. Google Maps used a real API key, which is not in the repository.
- Build: the example app in Release (Hermes), React Native 0.85, react-native-maps 1.27.2.
- Runs: 3 for each variant, 21 in total, one after another with the variants in turn. All finished.
- Do not compare these numbers with the [28 December results](../android-phone-2026-12-28/README.md): the moves are different.

## Moves

- **4 zooms**: from zoom 8 to 10 and back, and from 8.1 to 9.6 and back, over a whole country, 1 s each.
- **Slow pan, fast pan**: half a screen in 1 s, and a full screen in 0.5 s, at zoom 8.1.
- **2 city zooms**: from 12 to 13.5 and back, where almost all markers are plain pins.
- **Blocked**: for every gap between two UI frames that is longer than 50 ms, the part above 50 ms, added up until the map is quiet. So it includes the work after the map stops.
- **Longest freeze**: the longest of these gaps.

After every move, all variants showed the same number of markers and clusters.

## Each library with its own bubble

Milliseconds, median (min–max) of 3 runs.

| | `auto` | `interval100` | `settle` | map-clustering |
| --- | --- | --- | --- | --- |
| 4 zooms: blocked, added up | 5,590 (5,444–7,057) | 14,464 (12,695–15,756) | 4,404 (4,355–4,483) | 6,719 (6,718–6,865) |
| 4 zooms: longest freeze | 820 (820–951) | 1,837 (1,589–1,918) | 803 (770–819) | 3,049 (3,000–3,049) |
| Slow pan: blocked | 0 (0–16) | 32 (0–48) | 146 (145–161) | 196 (196–196) |
| Fast pan: blocked | 469 (402–486) | 404 (388–453) | 631 (584–650) | 589 (557–606) |
| Fast pan: longest freeze | 230 (131–246) | 213 (197–262) | 361 (311–361) | 639 (607–656) |
| 2 city zooms: blocked, added up | 0 (0–0) | 0 (0–0) | 0 (0–0) | 16 (16–16) |
| 2 city zooms: cluster updates while moving | 17 (16–18) | 16 (16–17) | 0 (0–0) | 0 (0–0) |

| | `auto` | `interval100` | `settle` | map-clustering |
| --- | --- | --- | --- | --- |
| 8 to 10: blocked | 896 (784–912) | 3,421 (3,403–3,962) | 945 (784–946) | 1,147 (1,114–1,163) |
| 10 to 8: blocked | 1,646 (1,532–1,727) | 3,090 (2,056–4,416) | 1,124 (1,061–1,174) | 1,409 (1,344–1,425) |
| 8.1 to 9.6: blocked | 1,419 (1,389–1,467) | 3,847 (3,815–3,963) | 1,338 (1,258–1,468) | 2,999 (2,950–2,999) |
| 9.6 to 8.1: blocked | 1,532 (1,435–3,352) | 4,072 (2,714–4,156) | 1,042 (1,026–1,076) | 1,229 (1,229–1,294) |
| 8 to 10: longest freeze | 460 (459–475) | 1,579 (1,509–1,837) | 475 (459–476) | 1,197 (1,164–1,213) |
| 10 to 8: longest freeze | 672 (623–688) | 1,278 (803–1,508) | 623 (623–639) | 1,459 (1,394–1,475) |
| 8.1 to 9.6: longest freeze | 820 (820–852) | 1,803 (1,589–1,918) | 803 (770–819) | 3,049 (3,000–3,049) |
| 9.6 to 8.1: longest freeze | 574 (557–951) | 1,313 (787–1,853) | 475 (459–509) | 1,279 (1,279–1,344) |

## Both libraries with the same simple bubble

| | `auto` | `interval100` | map-clustering |
| --- | --- | --- | --- |
| 4 zooms: blocked, added up | 3,059 (2,995–3,142) | 6,578 (5,955–7,364) | 6,570 (6,521–6,603) |
| 4 zooms: longest freeze | 820 (820–836) | 1,361 (1,295–1,410) | 3,049 (3,016–3,066) |
| Slow pan: blocked | 0 (0–16) | 0 (0–65) | 196 (196–212) |
| Fast pan: blocked | 243 (243–259) | 193 (178–211) | 507 (491–540) |
| Fast pan: longest freeze | 180 (164–197) | 164 (115–197) | 557 (541–590) |
| 2 city zooms: blocked, added up | 0 (0–16) | 0 (0–0) | 16 (16–32) |
| 2 city zooms: cluster updates while moving | 16 (16–17) | 16 (16–16) | 0 (0–1) |

| | `auto` | `interval100` | map-clustering |
| --- | --- | --- | --- |
| 8 to 10: blocked | 590 (557–638) | 1,850 (1,752–1,916) | 1,163 (1,146–1,163) |
| 10 to 8: blocked | 900 (850–1,080) | 1,389 (1,276–2,356) | 1,262 (1,261–1,262) |
| 8.1 to 9.6: blocked | 770 (770–786) | 1,915 (1,900–1,965) | 2,999 (2,966–3,016) |
| 9.6 to 8.1: blocked | 735 (702–818) | 1,127 (914–1,537) | 1,163 (1,114–1,179) |
| 8 to 10: longest freeze | 640 (607–688) | 1,361 (1,295–1,410) | 1,213 (1,196–1,213) |
| 10 to 8: longest freeze | 738 (738–738) | 787 (525–1,295) | 1,312 (1,311–1,312) |
| 8.1 to 9.6: longest freeze | 820 (820–836) | 1,279 (1,246–1,294) | 3,049 (3,016–3,066) |
| 9.6 to 8.1: longest freeze | 590 (573–607) | 426 (426–754) | 1,213 (1,164–1,229) |

## Reading it

- **`auto` cuts the time a zoom freezes the map** to less than half of `interval100`. The longest freeze goes from 1,837 to 820 ms, and with the simple bubble from 1,361 to 820 ms.
- **In these zooms it works like `settle`**: an earlier build with a log showed about 7 ms for each new default bubble on this phone, so a new level with more than about 15 of them waits until the map stops. The map still freezes for up to about 0.8 s then.
- **Unlike `settle`**, it still updates during pans and in the city zooms.
- **react-native-map-clustering** also waits until the map stops. With the same bubble it was blocked for about twice as long as `auto`. With each library's own bubble, the ranges of the added-up time overlap, so only the longest freeze is clearly different.
- **The first zoom level change can differ.** `auto` starts with what the first bubbles cost to draw while the app opens.
- One phone, one marker count and one set of points. We did not measure a fast Android phone.
