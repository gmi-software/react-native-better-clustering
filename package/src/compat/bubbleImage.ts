import type { BubbleImage } from '../specs/BubbleImage'

/** {@linkcode BubbleImage} with its colours as the app passed them. */
export type BubbleLook = Omit<BubbleImage, 'color' | 'textColor'> & {
  color: string
  textColor: string
}

/**
 * The URI of an image of this bubble, which every marker with an equal bubble
 * shares, or `undefined` to draw it with views.
 *
 * Only `bubbleImage.android.ts` has images. Apple Maps keeps a marker's views
 * on screen as they are, so a new bubble costs less there.
 */
export function getBubbleImageUri(_look: BubbleLook): string | undefined {
  return undefined
}
