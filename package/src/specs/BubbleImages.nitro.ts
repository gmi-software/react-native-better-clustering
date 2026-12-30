import type { HybridObject } from 'react-native-nitro-modules'
import type { BubbleImage } from './BubbleImage'

/**
 * Draws default cluster bubbles into images that `react-native-maps` markers
 * share, instead of a tree of views per bubble. Android only.
 */
export interface BubbleImages extends HybridObject<{ android: 'c++' }> {
  /**
   * Draws the bubble unless an equal one is still in memory, and returns the
   * URI for the `image` of a `Marker`. The image lives in memory only, so ask
   * again for every marker rather than keep the URI. `undefined` when it cannot
   * be drawn or kept; draw the bubble with views then.
   */
  getUri(bubble: BubbleImage): string | undefined
}
