import { processColor } from 'react-native'
import { NitroModules } from 'react-native-nitro-modules'
import type { BubbleImages } from '../specs/BubbleImages.nitro'
import type { BubbleLook } from './bubbleImage'

let bubbleImages: BubbleImages | null | undefined

/** `null` in an app that was not rebuilt since the native module was added. */
function getBubbleImages(): BubbleImages | null {
  if (bubbleImages === undefined) {
    try {
      bubbleImages = NitroModules.hasHybridObject('BubbleImages')
        ? NitroModules.createHybridObject<BubbleImages>('BubbleImages')
        : null
    } catch {
      bubbleImages = null
    }
  }
  return bubbleImages
}

/**
 * The URI of an image of this bubble, which every marker with an equal bubble
 * shares, or `undefined` to draw it with views.
 */
export function getBubbleImageUri(look: BubbleLook): string | undefined {
  const images = getBubbleImages()
  if (images == null) {
    return undefined
  }
  const color = processColor(look.color)
  const textColor = processColor(look.textColor)
  // A platform colour is an object, and an unknown name is not a colour.
  if (typeof color !== 'number' || typeof textColor !== 'number') {
    return undefined
  }
  return images.getUri({ ...look, color, textColor })
}
