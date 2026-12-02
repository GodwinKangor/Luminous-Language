import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { plan } from './engine/morph'
import { loadFont, rasterizePair, WORD_PATTERN } from './engine/rasterize'
import { DEFAULTS, gridOrigin, hullShadows, sculpt } from './engine/sculpt'
import { liveSet, loadArtworkSet, loadIndex, loadJSON, loadMask, type Artwork, type Index, type MorphFile, type PieceSet } from './data'
import { Gallery, type GalleryHandle, type LightMode } from './scene/Gallery'
import type { Room } from './scene/room'
import type { Morph } from './scene/Sculpture'
import { ValidateView } from './validate/ValidateView'
import { INTRO } from './content'
import { About, Collection, Process, Research } from './sections/Sections'

const params = new URLSearchParams(location.search)
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches
const MORPH_SECONDS = reducedMotion ? 0 : 4.5
const ROOM_HALF = 2.6 // keep live sculptures 0.4 m clear of the walls
const WEBGL = (() => {
  try {
    const c = document.createElement('canvas')
    return !!(c.getContext('webgl2') || c.getContext('webgl')) && params.get('webgl') !== '0'
  } catch { return false }
})()

/** Build a live sculpture in the browser, sized to fit the room. */
async function buildLive(index: Index, a: string, b: string): Promise<{ set: PieceSet; uncoverable: { a: number; b: number }; ms: number }> {
  const t0 = performance.now()
  await loadFont(index.font)
  const masks = rasterizePair(a, b)
  const nominal = index.artworks[0].grid.spacing_m
  const spacing = Math.min(nominal, (2 * ROOM_HALF) / masks.a.cols, (2 * ROOM_HALF) / masks.b.cols)
  const opt = { ...DEFAULTS, spacing }
  const { shadows, pieces } = sculpt(masks.a, masks.b, opt)
  const S = hullShadows(masks.a, masks.b)
  const o = gridOrigin(S, opt)
  const bounds = { min: o, max: [o[0] + S.nx * spacing, o[1] + S.ny * spacing, o[2] + S.nz * spacing] as [number, number, number] }
  return { set: liveSet(`live:${a}/${b}`, pieces, bounds, masks), uncoverable: shadows.uncoverable, ms: performance.now() - t0 }
}

function roomOf(index: Index): Room {
  const p = index.artworks[0].projections
  return { wallA: p.a.wall.point[1], wallB: p.b.wall.point[0] }
}

export default function App() {
  const [index, setIndex] = useState<Index | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    loadIndex().then(i => { setIndex(i); loadFont(i.font).catch(() => {}) }, e => setError(String(e)))
  }, [])
  if (error) return <p className="error" role="alert">{error}</p>
  if (!index) return <p className="loading">Loading…</p>
  if (params.has('validate')) return <Validation index={index} />
  return <Exhibition index={index} />
}

function Validation({ index }: { index: Index }) {
  const [state, setState] = useState<{ set: PieceSet; mask: import('./engine/sculpt').Mask } | null>(null)
  const kind = params.get('wall') === 'b' ? 'b' : 'a'
  useEffect(() => {
    const id = params.get('validate')!
    const run = async () => {
      if (id === 'live') {
        const [a, b] = (params.get('words') ?? '').split(',')
        const live = await buildLive(index, a, b)
        return { set: live.set, mask: live.set.masks![kind] }
      }
      const art = index.artworks.find(x => x.id === id)
      if (!art) throw new Error(`unknown artwork ${id}`)
      return { set: await loadArtworkSet(art), mask: await loadMask(art.masks[kind]) }
    }
    run().then(setState, e => { window.__lula = { status: 'error', error: String(e) } })
  }, [index, kind])
  if (!state) return <p>Preparing measurement…</p>
  return <ValidateView set={state.set} mask={state.mask} kind={kind} room={roomOf(index)} control={params.get('control') ?? 'none'} />
}

function Exhibition({ index }: { index: Index }) {
  const room = useMemo(() => roomOf(index), [index])
  const gallery = useRef<GalleryHandle>(null)
  const [current, setCurrent] = useState<PieceSet | null>(null)
  const [artwork, setArtwork] = useState<Artwork | null>(index.artworks[0])
  const [morph, setMorph] = useState<Morph | null>(null)
  const [lights, setLights] = useState<LightMode>('both')
  const [rays, setRays] = useState(params.get('rays') === '1')
  const [words, setWords] = useState({ a: '', b: '' })
  const [status, setStatus] = useState('')

  useEffect(() => { // first artwork, or a frozen morph for still images: ?morph=a,b&t=0.5
    const m = params.get('morph')?.split(',')
    if (m) {
      const [from, to] = m.map(id => index.artworks.find(x => x.id === id)!)
      morphTo(from, to, Number(params.get('t') ?? '0.5'))
    } else loadArtworkSet(index.artworks[0]).then(setCurrent)
  }, [index]) // eslint-disable-line react-hooks/exhaustive-deps

  async function curatedMoves(from: PieceSet, to: Artwork) {
    const entry = index.morphs.find(m => m.from === from.key && m.to === to.id)
    if (!entry) return null
    const file = await loadJSON<MorphFile>(entry.file)
    const toSet = await loadArtworkSet(to)
    return file.moves.map(mv => ({ from: from.names.indexOf(mv.from), to: toSet.names.indexOf(mv.to) }))
  }

  const morphTo = useCallback(async (fromArt: Artwork | PieceSet | null, to: Artwork | PieceSet, frozenAt?: number) => {
    const from = fromArt && 'names' in fromArt ? fromArt : fromArt ? await loadArtworkSet(fromArt) : current
    const target = 'names' in to ? to : await loadArtworkSet(to)
    if (!from) { setCurrent(target); return }
    const moves = ('names' in to ? null : await curatedMoves(from, to)) ??
      plan(from.centres.map(c => c.toArray()), target.centres.map(c => c.toArray()))
    setMorph({ from, to: target, moves, seconds: MORPH_SECONDS, frozenAt })
    setStatus(`Translating into ${'names' in to ? 'your words' : to.title}`)
  }, [current]) // eslint-disable-line react-hooks/exhaustive-deps

  const done = useCallback(() => {
    setMorph(m => { if (m) setCurrent(m.to); return null })
    setStatus(s => (s.startsWith('Translating') ? '' : s))
  }, [])

  const choose = (art: Artwork) => {
    if (morph || art.id === current?.key) return
    setArtwork(art)
    morphTo(current, art)
  }

  async function castLive(e: React.FormEvent) {
    e.preventDefault()
    const a = words.a.trim().toUpperCase(), b = words.b.trim().toUpperCase()
    if (!WORD_PATTERN.test(a) || !WORD_PATTERN.test(b)) { setStatus('Use 1 to 12 letters A–Z in each word.'); return }
    setStatus('Casting…')
    try {
      const live = await buildLive(index, a, b)
      setArtwork(null)
      const gap = live.uncoverable.a + live.uncoverable.b
      await morphTo(current, live.set)
      setStatus(`Built in your browser in ${Math.round(live.ms)} ms.` + (gap ? ` ${gap} pixels cannot be cast: some letters rise above or below every letter of the other word.` : ''))
    } catch (err) { setStatus(String(err)) }
  }

  const title = artwork ? artwork.title : current?.key.startsWith('live:') ? current.key.slice(5).replace('/', ' / ') : ''
  const [wordA, wordB] = title.split(' / ')
  const viewFromCollection = (art: Artwork) => {
    document.getElementById('exhibition')?.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth' })
    choose(art)
  }
  const still = (artwork ?? index.artworks[0]).stills.both
  return (
    <>
      <a className="skip" href="#exhibition">Skip to the exhibition</a>
      <header className="top">
        <a className="mark" href="#top">LuLa</a>
        <nav aria-label="Sections">
          <a href="#exhibition">Exhibition</a>
          <a href="#collection">Collection</a>
          <a href="#process">Process</a>
          <a href="#research">Research</a>
          <a href="#about">About</a>
        </nav>
      </header>
      <main id="top">
        <section className="hero">
          <h1>LuLa</h1>
          <p className="tagline">One form. Two languages.</p>
          <p className="intro">{INTRO}</p>
        </section>
        <section id="exhibition" className="stage" aria-labelledby="exhibition-h">
          <h2 id="exhibition-h" className="visually-hidden">Exhibition</h2>
          <div className="viewport">
            {WEBGL ? (
              <Gallery ref={gallery} room={room} set={current} morph={morph} onMorphDone={done} lights={lights}
                rays={rays} animate={!reducedMotion}
                label={`A sculpture of dark crystal pieces in the corner of a room. ${lights === 'b' ? '' : `Light from the left casts the Swahili word ${wordA} on the right wall. `}${lights === 'a' ? '' : `Light from the right casts the English word ${wordB} on the left wall.`}${rays ? ' Parallel rays of light are drawn: bright ones stop at the sculpture, faint ones reach the wall.' : ''}`} />
            ) : still ? (
              <img src={still.src} width={still.width} height={still.height}
                alt={`Rendered gallery corner: the sculpture casts ${wordA} and ${wordB}. Your browser does not support WebGL, so this is a still image.`} />
            ) : <p>Your browser does not support WebGL.</p>}
          </div>
        <div className="panel">
          <h2 className="work-title">{title}</h2>
          {artwork && <p className="note">Verified in Blender: shadow IoU {artwork.verified.rendered_iou.a.toFixed(4)} (Swahili), {artwork.verified.rendered_iou.b.toFixed(4)} (English).</p>}
          {!artwork && current && <p className="note">Generated live in this browser. Not verified in Blender.</p>}
          <fieldset>
            <legend>Light</legend>
            {(['both', 'a', 'b'] as const).map(m => (
              <button key={m} type="button" aria-pressed={lights === m} onClick={() => setLights(m)}>
                {m === 'both' ? 'Both' : m === 'a' ? 'Swahili' : 'English'}
              </button>
            ))}
            <button type="button" aria-pressed={rays} onClick={() => setRays(r => !r)} disabled={!WEBGL}>Rays</button>
          </fieldset>
          {rays && <p className="note">Rays are traced against the real pieces. Bright rays are stopped by the sculpture and make the letters; faint rays reach the wall. The light is parallel, like sunlight.</p>}
          <fieldset>
            <legend>Collection</legend>
            {index.artworks.map(art => (
              <button key={art.id} type="button" aria-pressed={current?.key === art.id} disabled={!!morph} onClick={() => choose(art)}>
                {art.title}
              </button>
            ))}
          </fieldset>
          <form onSubmit={castLive}>
            <fieldset>
              <legend>Your words</legend>
              <label>Swahili <input value={words.a} onChange={e => setWords({ ...words, a: e.target.value })} maxLength={12} autoComplete="off" /></label>
              <label>English <input value={words.b} onChange={e => setWords({ ...words, b: e.target.value })} maxLength={12} autoComplete="off" /></label>
              <button type="submit" disabled={!!morph}>Cast</button>
            </fieldset>
          </form>
          <button type="button" onClick={() => gallery.current?.resetView()} disabled={!WEBGL}>Reset view</button>
          <p className="status" role="status" aria-live="polite">{status}</p>
          <p className="hint">Drag to walk around the sculpture, scroll to come closer. Moving the camera never changes the shadows: only the lights make them.</p>
        </div>
        </section>
        <Collection index={index} onView={viewFromCollection} />
        <Process index={index} />
        <Research index={index} />
        <About />
      </main>
      <footer className="foot">
        <p>LuLa · Luminous Language</p>
      </footer>
    </>
  )
}
