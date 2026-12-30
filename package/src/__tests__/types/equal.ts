/** Whether two types are the same. `any` and `never` equal only themselves. */
export type Equal<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2
    ? true
    : false

/** Fails to compile unless `T` is `true`: `same<Equal<typeof a, B>>()`. */
export function same<_T extends true>(): void {}
