import { createClusterEngineMock } from './clusterEngine'

/** What {@linkcode createNitroModulesMock} returns: the mocked module. */
export interface NitroModulesMock {
  NitroModules: {
    createHybridObject(name: string): object
    hasHybridObject(name: string): boolean
    updateMemorySize<T>(hybridObject: T): T
  }
}

/**
 * Creates a mock of `react-native-nitro-modules` for tests that run without
 * native code, such as Jest's:
 *
 * ```js
 * jest.mock('react-native-nitro-modules', () =>
 *   require('react-native-better-clustering/jest').createNitroModulesMock()
 * )
 * ```
 *
 * Only the native cluster engine is replaced, by one in JavaScript.
 * `MapView`, `useClusterer` and `Supercluster` are the real code, so a test
 * sees real clusters.
 *
 * @param hybridObjects - What to create for the app's other Nitro libraries:
 *   a function for each HybridObject name. A test has one mock of
 *   `react-native-nitro-modules`, which all of them share.
 */
export function createNitroModulesMock(
  hybridObjects: Record<string, () => object> = {}
): NitroModulesMock {
  const factories = new Map<string, () => object>([
    ['ClusterEngine', () => createClusterEngineMock()],
    ...Object.entries(hybridObjects),
  ])
  return {
    NitroModules: {
      createHybridObject(name) {
        const create = factories.get(name)
        if (create == null) {
          throw new Error(
            `react-native-better-clustering/jest: there is no mock of the HybridObject "${name}". ` +
              `Pass one: createNitroModulesMock({ ${JSON.stringify(name)}: () => ({ … }) }).`
          )
        }
        return create()
      },
      hasHybridObject: (name) => factories.has(name),
      updateMemorySize: (hybridObject) => hybridObject,
    },
  }
}
