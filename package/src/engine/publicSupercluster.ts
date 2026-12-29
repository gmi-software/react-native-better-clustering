// From the public entry, not '../geojson/types': an app's compiler can then name these
// types when it writes a declaration file.
import type { AnyProps, PointCoordinates, PointProps } from '../geojson'
import { Supercluster as SuperclusterClass } from './Supercluster'
import type { SuperclusterOptions } from './types'

/**
 * The type of the {@linkcode Supercluster} class.
 *
 * It is written out because the constructor accepts more than 1.2.0 did:
 * properties declared as an `interface` or that can be `null`, and coordinates
 * typed `number[]`. For these you name the type of a cluster's fields.
 */
export interface SuperclusterConstructor {
  // As 1.2.0 declared it. It comes first, so `new Supercluster()` uses it.
  new <P extends AnyProps = AnyProps>(
    options?: SuperclusterOptions
  ): Supercluster<P>
  // `C` has no default: a cluster has no field of a point, so `P` is wrong, and
  // `class A extends Supercluster<P>` allows no other default than the one above.
  new <
    P extends PointProps,
    C extends object,
    Coordinates extends PointCoordinates = [number, number],
  >(
    options?: SuperclusterOptions
  ): Supercluster<P, C, Coordinates>
  // The first one again: TypeScript reads `InstanceType<typeof Supercluster>`
  // from the last signature.
  new <P extends AnyProps = AnyProps>(
    options?: SuperclusterOptions
  ): Supercluster<P>
  // `any`, as TypeScript types the `prototype` of every generic class.
  // `instanceof` narrows to it.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  readonly prototype: Supercluster<any, any, any>
}

/**
 * High-level JavaScript wrapper around {@linkcode ClusterEngine} with GeoJSON I/O.
 *
 * Load points once with {@linkcode Supercluster.load} or {@linkcode Supercluster.loadAsync},
 * query clusters, then call {@linkcode Supercluster.destroy} when done.
 *
 * Queries return the point objects you loaded, so the type parameters say what
 * you load: `P` is the type of a point's `properties`, and `Coordinates` that of
 * its coordinates, `number[]` for a `Feature<Point, P>` of `@types/geojson`.
 * `C` is what a cluster's properties hold besides `ClusterProperties`: name the
 * fields that `clusterProperties` adds, or `object` for none. When 1.2.0 accepts
 * `P`, you can leave `C` out. A cluster is then typed with the fields of a
 * point, which it does not have at runtime.
 *
 * @see `createClusterEngine`
 */
// An interface and not a type alias, so `T extends Supercluster<infer P>` works.
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface Supercluster<
  P extends PointProps = AnyProps,
  C extends object = NonNullable<P>,
  Coordinates extends PointCoordinates = [number, number],
> extends SuperclusterClass<P, C, Coordinates> {}
export const Supercluster: SuperclusterConstructor = SuperclusterClass
