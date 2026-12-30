/** A default cluster bubble to draw. Sizes are in dp. */
export interface BubbleImage {
  label: string
  /** Width and height of the whole image, the halo included. */
  imageSize: number
  haloSize: number
  /** The white circle; the coloured one lies on it. */
  ringSize: number
  innerSize: number
  /** ARGB, as `processColor` returns it. */
  color: number
  /** ARGB, as `processColor` returns it. */
  textColor: number
  fontFamily?: string
  /** In sp: the system text size enlarges it, up to {@linkcode maxTextScale}. */
  fontSize: number
  maxTextScale: number
  /** In sp. */
  letterSpacing: number
  haloOpacity: number
}
