import { POLAND_BOUNDS } from '../data'

/** A Polish city: its centre and its population in thousands (approximate). */
interface City {
  name: string
  latitude: number
  longitude: number
  population: number
}

const CITIES: City[] = [
  { name: 'Warszawa', latitude: 52.2297, longitude: 21.0122, population: 1860 },
  { name: 'Kraków', latitude: 50.0614, longitude: 19.9366, population: 800 },
  { name: 'Wrocław', latitude: 51.1079, longitude: 17.0385, population: 674 },
  { name: 'Łódź', latitude: 51.7592, longitude: 19.456, population: 655 },
  { name: 'Poznań', latitude: 52.4064, longitude: 16.9252, population: 540 },
  { name: 'Gdańsk', latitude: 54.352, longitude: 18.6466, population: 486 },
  { name: 'Szczecin', latitude: 53.4285, longitude: 14.5528, population: 391 },
  { name: 'Lublin', latitude: 51.2465, longitude: 22.5684, population: 334 },
  { name: 'Bydgoszcz', latitude: 53.1235, longitude: 18.0084, population: 330 },
  { name: 'Białystok', latitude: 53.1325, longitude: 23.1688, population: 294 },
  { name: 'Katowice', latitude: 50.2649, longitude: 19.0238, population: 286 },
  { name: 'Gdynia', latitude: 54.5189, longitude: 18.5305, population: 245 },
  {
    name: 'Częstochowa',
    latitude: 50.8118,
    longitude: 19.1203,
    population: 210,
  },
  { name: 'Radom', latitude: 51.4027, longitude: 21.1471, population: 202 },
  { name: 'Rzeszów', latitude: 50.0412, longitude: 21.9991, population: 198 },
  { name: 'Toruń', latitude: 53.0138, longitude: 18.5984, population: 196 },
  { name: 'Kielce', latitude: 50.8661, longitude: 20.6286, population: 186 },
  { name: 'Gliwice', latitude: 50.2945, longitude: 18.6714, population: 175 },
  { name: 'Olsztyn', latitude: 53.7784, longitude: 20.4801, population: 170 },
  {
    name: 'Bielsko-Biała',
    latitude: 49.8224,
    longitude: 19.0584,
    population: 168,
  },
  {
    name: 'Zielona Góra',
    latitude: 51.9356,
    longitude: 15.5062,
    population: 139,
  },
  { name: 'Opole', latitude: 50.6751, longitude: 17.9213, population: 127 },
  {
    name: 'Gorzów Wielkopolski',
    latitude: 52.7368,
    longitude: 15.2288,
    population: 120,
  },
  { name: 'Elbląg', latitude: 54.1561, longitude: 19.4045, population: 117 },
  { name: 'Płock', latitude: 52.5463, longitude: 19.7065, population: 116 },
  { name: 'Koszalin', latitude: 54.1943, longitude: 16.1714, population: 106 },
  { name: 'Kalisz', latitude: 51.7611, longitude: 18.091, population: 99 },
  { name: 'Legnica', latitude: 51.207, longitude: 16.1619, population: 98 },
  { name: 'Słupsk', latitude: 54.4641, longitude: 17.0285, population: 89 },
  { name: 'Nowy Sącz', latitude: 49.6175, longitude: 20.7153, population: 83 },
  {
    name: 'Jelenia Góra',
    latitude: 50.9044,
    longitude: 15.7194,
    population: 78,
  },
  { name: 'Siedlce', latitude: 52.1676, longitude: 22.2902, population: 78 },
  { name: 'Suwałki', latitude: 54.1118, longitude: 22.9309, population: 69 },
  { name: 'Zamość', latitude: 50.7231, longitude: 23.2519, population: 61 },
  { name: 'Przemyśl', latitude: 49.7838, longitude: 22.7678, population: 58 },
]

export interface Category {
  id: string
  label: string
  /** The pin colour of its places. */
  color: string
}

/** The first one shows every place; a place belongs to one of the others. */
export const CATEGORIES: Category[] = [
  { id: 'all', label: 'All', color: '#0F52FF' },
  { id: 'cafes', label: 'Cafés', color: '#F59E0B' },
  { id: 'parks', label: 'Parks', color: '#22C55E' },
  { id: 'bars', label: 'Bars', color: '#A78BFA' },
  { id: 'shops', label: 'Shops', color: '#F472B6' },
]

export interface Place {
  id: string
  latitude: number
  longitude: number
  /** An index into {@linkcode CATEGORIES}, never 0. */
  category: number
}

/** mulberry32, as in `../data`: every run sees the same places. */
function createRandom(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** A standard normal sample (Box–Muller). */
function gaussian(random: () => number): number {
  const u = Math.max(random(), 1e-12)
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * random())
}

/** A few places lie in the countryside, anywhere in the bounds. */
const RURAL_SHARE = 0.03
/** One place in six of a city lies in its suburbs, three times as far out. */
const SUBURB_SHARE = 0.16

/** How many places the showcase can load. */
export const PLACE_COUNTS = [10_000, 50_000, 100_000]

/**
 * `count` places in Poland, as a map of places looks: most of them in the
 * cities, in proportion to their population, dense in the centre and thinner
 * towards the suburbs, and the rest scattered over the countryside.
 */
export function generatePlaces(count: number, seed: number): Place[] {
  const random = createRandom(seed)
  const population = CITIES.reduce((sum, city) => sum + city.population, 0)
  const places: Place[] = []
  const add = (latitude: number, longitude: number) => {
    places.push({
      id: `place-${places.length}`,
      latitude,
      longitude,
      category: 1 + Math.floor(random() * (CATEGORIES.length - 1)),
    })
  }

  const rural = Math.round(count * RURAL_SHARE)
  for (const city of CITIES) {
    const inCity = Math.round(((count - rural) * city.population) / population)
    // About 6 km for Warsaw and 1.5 km for the smallest towns.
    const sigma = 0.014 * Math.sqrt(city.population / 100)
    const longitudeScale = 1 / Math.cos((city.latitude * Math.PI) / 180)
    for (let index = 0; index < inCity && places.length < count; index += 1) {
      const spread = random() < SUBURB_SHARE ? sigma * 3 : sigma
      add(
        city.latitude + gaussian(random) * spread,
        city.longitude + gaussian(random) * spread * longitudeScale
      )
    }
  }
  const { minLat, maxLat, minLng, maxLng } = POLAND_BOUNDS
  while (places.length < count) {
    add(
      minLat + 0.4 + random() * (maxLat - minLat - 0.8),
      minLng + 0.6 + random() * (maxLng - minLng - 1.2)
    )
  }
  return places
}

export interface Courier {
  id: string
  latitude: number
  longitude: number
}

export const COURIER_COUNT = 24
/** How often the couriers move. */
export const COURIER_INTERVAL_MS = 250
/** Degrees of latitude a courier's loop reaches from its city. */
const COURIER_REACH = 0.42

/**
 * Where the couriers are after `tick` moves: each one drives a loop around one
 * of the larger cities, so a move is a short step that the eye can follow.
 */
export function couriersAt(tick: number): Courier[] {
  return Array.from({ length: COURIER_COUNT }, (_, index) => {
    const city = CITIES[index % 12]
    const reach = COURIER_REACH * (0.55 + 0.45 * ((index * 7) % 5) * 0.25)
    const direction = index % 2 === 0 ? 1 : -1
    const angle = index * 2.4 + direction * tick * 0.045
    return {
      id: `courier-${index}`,
      latitude: city.latitude + Math.sin(angle) * reach,
      longitude: city.longitude + Math.cos(angle) * reach * 1.6,
    }
  })
}
