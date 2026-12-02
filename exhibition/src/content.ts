/**
 * Words on the page that are not measurements. Measurements come from
 * data/index.json, written by the engine; nothing numeric is typed here.
 */

/**
 * The artist's own statement, in the artist's words: why Swahili and English,
 * and what translation means to them. The About section shows nothing for it
 * until it is filled in.
 */
export const ARTIST_STATEMENT: string[] = []

export const ARTIST_NAME = ''

export const INTRO =
  'A single sculpture stands in the corner of a room. Light from one side casts a Swahili word ' +
  'on one wall; light from the other side casts its English translation on the other. Nothing ' +
  'moves and nothing is projected: both words are shadows of the same pieces.'

export const CREDITS: { what: string; who: string; licence: string; url?: string }[] = [
  { what: 'Typeface: Archivo Black', who: 'The Archivo Black Project Authors', licence: 'SIL Open Font License 1.1', url: 'data/fonts/OFL.txt' },
  { what: 'Rendering and validation', who: 'Blender Foundation, Blender 4.5 LTS (Cycles)', licence: 'GPL' },
  { what: 'Real-time 3D', who: 'three.js, React Three Fiber, drei', licence: 'MIT' },
  { what: 'Engine', who: 'NumPy, SciPy, Pillow, trimesh, scikit-image', licence: 'BSD, MIT, HPND' },
]
