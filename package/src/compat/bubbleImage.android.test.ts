import { beforeEach, describe, expect, it, jest, mock } from 'bun:test'

import type { BubbleLook } from './bubbleImage'

const getUri = jest.fn((): string | undefined => 'file:///bubble')
const hasHybridObject = jest.fn(() => true)
const createHybridObject = jest.fn((): unknown => ({ getUri }))

mock.module('react-native', () => ({
  // `processColor`: a number for a colour, an object for a platform colour.
  processColor: (color: unknown) =>
    color === '#00B386'
      ? 0xff00b386
      : color === '#FFFFFF'
        ? 0xffffffff
        : typeof color === 'object'
          ? color
          : undefined,
}))
mock.module('react-native-nitro-modules', () => ({
  NitroModules: { createHybridObject, hasHybridObject },
}))

const LOOK: BubbleLook = {
  label: '12',
  imageSize: 60,
  haloSize: 50,
  ringSize: 42,
  innerSize: 37,
  color: '#00B386',
  textColor: '#FFFFFF',
  fontSize: 14,
  maxTextScale: 1.65,
  letterSpacing: -0.3,
  haloOpacity: 0.2,
}

// A fresh module each time: it looks the native module up once.
let copies = 0
const load = async () => {
  copies += 1
  return (await import(
    `./bubbleImage.android.ts?copy=${copies}`
  )) as typeof import('./bubbleImage.android')
}

describe('getBubbleImageUri on Android', () => {
  beforeEach(() => {
    createHybridObject.mockClear()
    getUri.mockClear()
    hasHybridObject.mockReturnValue(true)
  })

  it('asks the native module for the bubble with its colours as numbers', async () => {
    const { getBubbleImageUri } = await load()

    expect(getBubbleImageUri(LOOK)).toBe('file:///bubble')
    expect(getUri).toHaveBeenCalledWith({
      ...LOOK,
      color: 0xff00b386,
      textColor: 0xffffffff,
    })
  })

  it('creates the native module once', async () => {
    const { getBubbleImageUri } = await load()

    getBubbleImageUri(LOOK)
    getBubbleImageUri({ ...LOOK, label: '13' })

    expect(createHybridObject).toHaveBeenCalledTimes(1)
  })

  it('has no image in an app without the native module', async () => {
    hasHybridObject.mockReturnValue(false)
    const { getBubbleImageUri } = await load()

    expect(getBubbleImageUri(LOOK)).toBeUndefined()
    expect(createHybridObject).not.toHaveBeenCalled()
  })

  it('has no image when the native module fails to load', async () => {
    createHybridObject.mockImplementationOnce(() => {
      throw new Error('not linked')
    })
    const { getBubbleImageUri } = await load()

    expect(getBubbleImageUri(LOOK)).toBeUndefined()
  })

  it('leaves a colour that is not a number to the views', async () => {
    const { getBubbleImageUri } = await load()

    const platformColor = { resource_paths: ['?attr/colorAccent'] } as never
    expect(getBubbleImageUri({ ...LOOK, color: platformColor })).toBeUndefined()
    expect(
      getBubbleImageUri({ ...LOOK, textColor: 'nonsense' })
    ).toBeUndefined()
    expect(getUri).not.toHaveBeenCalled()
  })
})
