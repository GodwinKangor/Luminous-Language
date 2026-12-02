import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ANGLE_LIMIT, fitSpacing, STRAIGHT, type Aim, type Room } from './engine/aim'
import { feasibleTurn, MIRROR_TURN_LIMIT, placeMirror, reflectedAngle, type MirrorPlacement } from './engine/mirror'
import { aimFor, buildMirrorPieces, chooseShadowSide } from './engine/mirrorPieces'
import { plan } from './engine/morph'
import { loadFont, rasterizePair, WORD_PATTERN } from './engine/rasterize'
import { DEFAULTS, hullShadows, sculpt, type Mask } from './engine/sculpt'
import { liveSet, loadArtworkSet, mirrorPieceSet, loadIndex, loadJSON, loadMask, type Artwork, type Index, type MorphFile, type PieceSet } from './data'
import { Gallery, type GalleryHandle, type LightMode, type LightStyle, type Setup } from './scene/Gallery'
import { MATERIAL_INFO, type MaterialKind } from './scene/materials'
import type { Morph } from './scene/Sculpture'
import { ValidateView } from './validate/ValidateView'
import { INTRO } from './content'
import { About, Collection, Process, Research } from './sections/Sections'

const params = new URLSearchParams(location.search)
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches
const MORPH_SECONDS = reducedMotion ? 0 : 4.5
const REBUILD_DELAY = 400 // ms after the last change of angle
const WEBGL = (() => {
  try {
    const c = document.createElement('canvas')
    return !!(c.getContext('webgl2') || c.getContext('webgl')) && params.get('webgl') !== '0'
  } catch { return false }
})()
const DEFAULT_STYLES: { a: LightStyle; b: LightStyle } = { a: { color: '#ffdcae', intensity: 2.6 }, b: { color: '#bcd8ff', intensity: 2.6 } }

type Source =
  | { kind: 'curated'; art: Artwork }
  | { kind: 'live'; a: string; b: string; masks: { a: Mask; b: Mask } }

const sameAim = (p: Aim, q: Aim) => p.a === q.a && p.b === q.b
const isStraight = (aim: Aim) => sameAim(aim, STRAIGHT)

function parseAim(s: string | null): Aim {
  const [a, b] = (s ?? '0,0').split(',').map(Number)
  return { a: a || 0, b: b || 0 }
}

function roomOf(index: Index): Room {
  const p = index.artworks[0].projections
  return { wallA: p.a.wall.point[1], wallB: p.b.wall.point[0] }
}

const maskCache = new Map<string, Promise<{ a: Mask; b: Mask }>>()
function masksOf(src: Source): Promise<{ a: Mask; b: Mask }> {
  if (src.kind === 'live') return Promise.resolve(src.masks)
  if (!maskCache.has(src.art.id)) {
    maskCache.set(src.art.id, Promise.all([loadMask(src.art.masks.a), loadMask(src.art.masks.b)]).then(([a, b]) => ({ a, b })))
  }
  return maskCache.get(src.art.id)!
}

function titleOf(src: Source | null) {
  if (!src) return { a: '', b: '' }
  return src.kind === 'curated' ? src.art.words : { a: src.a, b: src.b }
}

/**
 * The sculpture for some words and light angles. Curated words with straight
 * lights use the Blender-verified build; everything else is built here.
 */
async function buildFor(index: Index, room: Room, src: Source, aim: Aim, turn: number | null = null, withMirrorPieces = false): Promise<{ set: PieceSet; uncoverable: { a: number; b: number }; ms: number; turn: number | null; unlit?: number }> {
  const t0 = performance.now()
  const masks = await masksOf(src)
  const S = hullShadows(masks.a, masks.b)
  if (withMirrorPieces) {
    // One source, mirror pieces: the physics decides which word can be made of light.
    const side = chooseShadowSide(masks.a, masks.b).side
    const grid0 = index.artworks[0].grid
    const res = buildMirrorPieces(masks.a, masks.b, { nominal: grid0.spacing_m, zMin: grid0.bounds_min_m[2], room, sourceAngle: aim[side], side })
    const words = titleOf(src)
    const set = mirrorPieceSet(`mirrors:${words.a}/${words.b}@${aim[side]}`, res, masks)
    return { set, uncoverable: side === 'a' ? { a: res.uncoverable, b: 0 } : { a: 0, b: res.uncoverable }, ms: performance.now() - t0, turn: null, unlit: res.unlit }
  }
  if (turn !== null) {
    // One source: light B is the source reflected by the mirror; the mount turns it if it must.
    const grid0 = index.artworks[0].grid
    const t = feasibleTurn({ nx: S.nx, ny: S.ny, nz: S.nz }, grid0.spacing_m, grid0.bounds_min_m[2], room, aim.a, turn)
    const built = await buildFor(index, room, src, { a: aim.a, b: reflectedAngle(aim.a, t) })
    return { ...built, turn: t }
  }
  if (src.kind === 'curated' && isStraight(aim)) {
    return { set: await loadArtworkSet(src.art, room), uncoverable: S.uncoverable, ms: performance.now() - t0, turn: null }
  }
  const grid = index.artworks[0].grid
  const spacing = fitSpacing(S.nx, S.ny, S.nz, grid.spacing_m, grid.bounds_min_m[2], aim, room)
  const { pieces, frame } = sculpt(masks.a, masks.b, { ...DEFAULTS, spacing, zMin: grid.bounds_min_m[2], aim, room })
  const words = titleOf(src)
  const set = liveSet(`built:${words.a}/${words.b}@${aim.a},${aim.b}`, pieces, frame, masks)
  return { set, uncoverable: S.uncoverable, ms: performance.now() - t0, turn: null }
}

function mirrorFor(set: PieceSet | null): MirrorPlacement | null {
  if (!set) return null
  try { return placeMirror(set.frame) } catch { return null }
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
  const [state, setState] = useState<{ set: PieceSet; mask: Mask; mirror: MirrorPlacement | null } | null>(null)
  const kind = params.get('wall') === 'b' ? 'b' : 'a'
  const room = useMemo(() => roomOf(index), [index])
  useEffect(() => {
    const id = params.get('validate')!
    const run = async () => {
      let src: Source
      if (id === 'live') {
        const [a, b] = (params.get('words') ?? '').split(',')
        await loadFont(index.font)
        src = { kind: 'live', a, b, masks: rasterizePair(a, b) }
      } else {
        const art = index.artworks.find(x => x.id === id)
        if (!art) throw new Error(`unknown artwork ${id}`)
        src = { kind: 'curated', art }
      }
      const one = params.get('setup') === 'one', pieces = params.get('setup') === 'pieces'
      const aim = parseAim(params.get('aim'))
      const { set } = await buildFor(index, room, src, aim, one ? Number(params.get('turn') ?? 0) : null, pieces)
      const mirror = one ? placeMirror(set.frame) : null
      return { set, mask: (await masksOf(src))[kind], mirror }
    }
    run().then(setState, e => { window.__lula = { status: 'error', error: String(e) } })
  }, [index, kind, room])
  if (!state) return <p>Preparing measurement…</p>
  return <ValidateView set={state.set} mask={state.mask} kind={kind} room={room} mirror={state.mirror} control={params.get('control') ?? 'none'} />
}

function LightControls({ kind, label, aim, style, onAngle, onStyle, onHold }: {
  kind: 'a' | 'b'; label: string; aim: Aim; style: LightStyle
  onAngle: (v: number) => void; onStyle: (s: LightStyle) => void; onHold: (held: boolean) => void
}) {
  const angle = aim[kind]
  const id = `angle-${kind}`
  return (
    <fieldset className="light">
      <legend>{label}</legend>
      {/* <output> is itself labellable, so it must stay outside the slider's <label>. */}
      <div className="row">
        <label htmlFor={id}>Angle</label>
        <input id={id} type="range" min={-ANGLE_LIMIT} max={ANGLE_LIMIT} step={1} value={angle}
          aria-valuetext={`${angle} degrees`}
          onChange={e => onAngle(Number(e.target.value))}
          onPointerDown={() => onHold(true)} onPointerUp={() => onHold(false)} onBlur={() => onHold(false)} />
        <output htmlFor={id}>{angle > 0 ? '+' : ''}{angle}°</output>
      </div>
      <label className="row">
        <span>Colour</span>
        <input type="color" value={style.color} onChange={e => onStyle({ ...style, color: e.target.value })} />
      </label>
      <label className="row">
        <span>Brightness</span>
        <input type="range" min={0.4} max={5} step={0.1} value={style.intensity} onChange={e => onStyle({ ...style, intensity: Number(e.target.value) })} />
      </label>
    </fieldset>
  )
}

function Exhibition({ index }: { index: Index }) {
  const room = useMemo(() => roomOf(index), [index])
  const gallery = useRef<GalleryHandle>(null)
  const [source, setSource] = useState<Source>({ kind: 'curated', art: index.artworks[0] })
  const [current, setCurrent] = useState<PieceSet | null>(null)
  const [morph, setMorph] = useState<Morph | null>(null)
  const [lights, setLights] = useState<LightMode>((['a', 'b'] as const).find(k => params.get('light') === k) ?? 'both')
  const [setup, setSetup] = useState<Setup>((['one', 'pieces'] as const).find(k => params.get('setup') === k) ?? 'two')
  const [turn, setTurn] = useState(Number(params.get('turn') ?? 0))
  const [aim, setAim] = useState<Aim>(() => {
    const a = parseAim(params.get('aim'))
    return params.get('setup') === 'one' ? { a: a.a, b: reflectedAngle(a.a, Number(params.get('turn') ?? 0)) } : a
  })
  const [held, setHeld] = useState(false)
  const [styles, setStyles] = useState(DEFAULT_STYLES)
  const [material, setMaterial] = useState<MaterialKind>((params.get('material') as MaterialKind) in MATERIAL_INFO ? params.get('material') as MaterialKind : 'matte')
  const [rays, setRays] = useState(params.get('rays') === '1')
  const [words, setWords] = useState({ a: '', b: '' })
  const [status, setStatus] = useState('')
  const request = useRef(0)

  const morphTo = useCallback(async (from: PieceSet | null, target: PieceSet, frozenAt?: number) => {
    if (!from) { setCurrent(target); return }
    let moves: { from: number; to: number }[] | null = null
    const entry = index.morphs.find(m => m.from === from.key && m.to === target.key)
    if (entry) {
      const file = await loadJSON<MorphFile>(entry.file)
      moves = file.moves.map(mv => ({ from: from.names.indexOf(mv.from), to: target.names.indexOf(mv.to) }))
    }
    moves ??= plan(from.centres.map(c => c.toArray()), target.centres.map(c => c.toArray()))
    setMorph({ from, to: target, moves, seconds: MORPH_SECONDS, frozenAt })
  }, [index])

  /** Build the sculpture for these words at this angle and morph into it. */
  const rebuild = useCallback(async (src: Source, at: Aim, from: PieceSet | null, why: string, mirrorTurn: number | null, pieces = false) => {
    const id = ++request.current
    setStatus(why)
    try {
      const built = await buildFor(index, room, src, at, mirrorTurn, pieces)
      if (id !== request.current) return // a newer request superseded this one
      setSource(src)
      const turned = built.turn !== null && mirrorTurn !== null && built.turn !== mirrorTurn
      if (built.turn !== null || pieces) { if (built.turn !== null) setTurn(built.turn); setAim(built.set.frame.aim) }
      await morphTo(from, built.set)
      const lost = built.uncoverable.a + built.uncoverable.b
      const dark = Math.round(built.unlit ?? 0)
      setStatus((turned ? `The mirror turned itself to ${built.turn}° so its beam still fits the room. ` : '') + (built.set.verified ? '' :
        `Built in your browser in ${Math.round(built.ms)} ms.` + (lost ? ` ${lost} ${lost === 1 ? 'pixel' : 'pixels'} cannot be cast: some letters rise above or below every letter of the other word.` : '') +
        (dark ? ` ${dark} ${dark === 1 ? 'pixel' : 'pixels'} of the word of light ${dark === 1 ? 'stays' : 'stay'} dark: in those rows the shadow word has too little ink to catch enough light.` : '')))
    } catch (e) { if (id === request.current) setStatus(String(e)) }
  }, [index, room, morphTo])

  useEffect(() => { // first view, or a frozen morph for still images: ?morph=a,b&t=0.5
    const m = params.get('morph')?.split(',')
    if (m) {
      const [from, to] = m.map(id => index.artworks.find(x => x.id === id)!)
      Promise.all([loadArtworkSet(from, room), loadArtworkSet(to, room)]).then(([f, t]) => {
        setSource({ kind: 'curated', art: to })
        morphTo(f, t, Number(params.get('t') ?? '0.5'))
      })
    } else rebuild({ kind: 'curated', art: index.artworks[0] }, aim, null, '', setup === 'one' ? turn : null, setup === 'pieces')
  }, [index]) // eslint-disable-line react-hooks/exhaustive-deps

  const mirror = useMemo(() => (setup === 'one' ? mirrorFor(morph ? morph.to : current) : null), [setup, morph, current])

  // When a light has moved and is let go, rebuild the sculpture for the new angle.
  useEffect(() => {
    if (held || morph || !current) return
    const needsMirror = setup === 'one' && !mirror
    const wrongKind = (setup === 'pieces') !== !!current.mirrorPieces
    if (sameAim(current.frame.aim, aim) && !needsMirror && !wrongKind) return
    const t = setTimeout(() => rebuild(source, aim, current, wrongKind ? 'Rebuilding the sculpture for this setup…' : 'The light moved: rebuilding the sculpture for the new angle…', setup === 'one' ? turn : null, setup === 'pieces'), REBUILD_DELAY)
    return () => clearTimeout(t)
  }, [aim, held, morph, current, source, rebuild, setup, mirror, turn])

  const done = useCallback(() => {
    setMorph(m => { if (m) setCurrent(m.to); return null })
  }, [])

  const choose = (art: Artwork) => {
    if (morph || (source.kind === 'curated' && source.art.id === art.id)) return
    rebuild({ kind: 'curated', art }, aim, current, `Translating into ${art.title}…`, setup === 'one' ? turn : null, setup === 'pieces')
  }

  async function castLive(e: React.FormEvent) {
    e.preventDefault()
    const a = words.a.trim().toUpperCase(), b = words.b.trim().toUpperCase()
    if (!WORD_PATTERN.test(a) || !WORD_PATTERN.test(b)) { setStatus('Use 1 to 12 letters A–Z in each word.'); return }
    try {
      await loadFont(index.font)
      rebuild({ kind: 'live', a, b, masks: rasterizePair(a, b) }, aim, current, 'Casting…', setup === 'one' ? turn : null, setup === 'pieces')
    } catch (err) { setStatus(String(err)) }
  }

  /** In one-light mode the mirror reflects the source, so light B follows light A. */
  const steerSource = useCallback((a: number, t: number) => {
    const lo = Math.max(-ANGLE_LIMIT, -ANGLE_LIMIT - 2 * t), hi = Math.min(ANGLE_LIMIT, ANGLE_LIMIT - 2 * t)
    const ac = Math.max(lo, Math.min(hi, a))
    setAim({ a: ac, b: reflectedAngle(ac, t) })
  }, [])
  const onDrag = useCallback((k: 'a' | 'b', v: number) => {
    if (setup === 'one') { if (k === 'a') steerSource(v, turn); return }
    if (setup === 'pieces') { const side = current?.mirrorPieces?.shadowSide ?? 'a'; if (k === side) setAim(aimFor(side, v)); return }
    setAim(p => ({ ...p, [k]: v }))
  }, [setup, turn, steerSource, current])
  const turnMirror = (t: number) => {
    const lo = Math.ceil((-ANGLE_LIMIT - aim.a) / 2), hi = Math.floor((ANGLE_LIMIT - aim.a) / 2)
    const tc = Math.max(Math.max(-MIRROR_TURN_LIMIT, lo), Math.min(Math.min(MIRROR_TURN_LIMIT, hi), t))
    setTurn(tc)
    setAim({ a: aim.a, b: reflectedAngle(aim.a, tc) })
  }
  const chooseSetup = (next: Setup) => {
    if (next === setup) return
    setSetup(next)
    if (next === 'pieces') setAim(STRAIGHT)
    if (next === 'one') {
      const t = Math.max(-MIRROR_TURN_LIMIT, Math.min(MIRROR_TURN_LIMIT, Math.round((-aim.a - aim.b) / 2)))
      setTurn(t)
      steerSource(aim.a, t)
    }
  }
  const onDragState = useCallback((k: 'a' | 'b' | null) => setHeld(k !== null), [])

  const { a: wordA, b: wordB } = titleOf(source)
  const shown = current && !morph ? current : null
  const verified = !!shown?.verified && material === 'matte'
  const moving = !!current && !sameAim(current.frame.aim, aim)
  const viewFromCollection = (art: Artwork) => {
    document.getElementById('exhibition')?.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth' })
    choose(art)
  }
  const still = (source.kind === 'curated' ? source.art : index.artworks[0]).stills.both
  const describe = setup === 'pieces'
    ? `A sculpture of silver mirror pieces and black pieces in the corner of a room, lit by one large flashlight. One word appears in shadow on one wall; the mirrors reflect light onto the other wall, where the other word appears in light.`
    : `A sculpture of crystal pieces in the corner of a room, lit by ${setup === 'one' ? 'one large flashlight and a mirror that reflects part of its beam' : 'two large flashlights'}. ` +
    `${lights === 'b' ? '' : `The Swahili light, turned ${aim.a}°, casts ${wordA} on the right wall. `}` +
    `${lights === 'a' ? '' : `The English light, turned ${aim.b}°, casts ${wordB} on the left wall. `}` +
    `${moving ? 'The light has just moved, so the words are broken until the sculpture rebuilds. ' : ''}` +
    `${rays ? 'Parallel rays are drawn: bright ones stop at the sculpture, faint ones reach the wall.' : ''}`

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
                setup={setup} aim={aim} mirror={mirror} styles={styles} material={material} onDrag={onDrag} onDragState={onDragState}
                rays={rays} animate={!reducedMotion} label={describe} />
            ) : still ? (
              <img src={still.src} width={still.width} height={still.height}
                alt={`Rendered gallery corner: the sculpture casts ${wordA} and ${wordB}. Your browser does not support WebGL, so this is a still image.`} />
            ) : <p>Your browser does not support WebGL.</p>}
          </div>
          <div className="panel">
            <h2 className="work-title"><span lang="sw">{wordA}</span> / <span lang="en">{wordB}</span></h2>
            <p className="note">
              {verified && source.kind === 'curated'
                ? `Verified in Blender: shadow IoU ${source.art.verified.rendered_iou.a.toFixed(4)} (Swahili), ${source.art.verified.rendered_iou.b.toFixed(4)} (English).`
                : shown ? 'Built in this browser for these lights. Not verified in Blender.' : ''}
            </p>
            <fieldset>
              <legend>Lights on</legend>
              {(['both', 'a', 'b'] as const).map(m => (
                <button key={m} type="button" aria-pressed={lights === m} onClick={() => setLights(m)}>
                  {m === 'both' ? 'Both' : m === 'a' ? 'Swahili' : 'English'}
                </button>
              ))}
              <button type="button" aria-pressed={rays} onClick={() => setRays(r => !r)} disabled={!WEBGL}>Rays</button>
            </fieldset>
            <fieldset>
              <legend>Setup</legend>
              <button type="button" aria-pressed={setup === 'two'} onClick={() => chooseSetup('two')}>Two lights</button>
              <button type="button" aria-pressed={setup === 'one'} onClick={() => chooseSetup('one')}>One light + mirror</button>
              <button type="button" aria-pressed={setup === 'pieces'} onClick={() => chooseSetup('pieces')}>One light, mirror pieces</button>
            </fieldset>
            {setup === 'pieces' ? (() => {
              const side = current?.mirrorPieces?.shadowSide ?? 'a'
              const [shadowWord, lightWord] = side === 'a' ? [wordA, wordB] : [wordB, wordA]
              return (
                <>
                  <p className="note">One flashlight, no separate mirror. Every piece blocks the light, casting <strong>{shadowWord}</strong> in shadow. The silver pieces are mirrors: each sends its slice of the beam to the other wall, where the reflections spell <strong>{lightWord}</strong> in light. A mirror cannot make a beam narrower, so the word of light must be the one with less ink in each row; the engine picks the side.</p>
                  <div className="light-controls">
                    <div className="row">
                      <label htmlFor="angle-src">Angle</label>
                      <input id="angle-src" type="range" min={-35} max={35} step={1} value={aim[side]} aria-valuetext={`${aim[side]} degrees`}
                        onChange={e => setAim(aimFor(side, Number(e.target.value)))}
                        onPointerDown={() => setHeld(true)} onPointerUp={() => setHeld(false)} onBlur={() => setHeld(false)} />
                      <output htmlFor="angle-src">{aim[side] > 0 ? '+' : ''}{aim[side]}°</output>
                    </div>
                    <div className="row">
                      <label htmlFor="colour-src">Colour</label>
                      <input id="colour-src" type="color" value={styles.a.color} onChange={e => setStyles(p => ({ ...p, a: { ...p.a, color: e.target.value } }))} />
                    </div>
                    <div className="row">
                      <label htmlFor="bright-src">Brightness</label>
                      <input id="bright-src" type="range" min={0.4} max={5} step={0.1} value={styles.a.intensity} onChange={e => setStyles(p => ({ ...p, a: { ...p.a, intensity: Number(e.target.value) } }))} />
                    </div>
                  </div>
                </>
              )
            })() : setup === 'two' ? (
              <>
                <LightControls kind="a" label="Swahili flashlight" aim={aim} style={styles.a}
                  onAngle={v => setAim(p => ({ ...p, a: v }))} onStyle={s => setStyles(p => ({ ...p, a: s }))} onHold={setHeld} />
                <LightControls kind="b" label="English flashlight" aim={aim} style={styles.b}
                  onAngle={v => setAim(p => ({ ...p, b: v }))} onStyle={s => setStyles(p => ({ ...p, b: s }))} onHold={setHeld} />
              </>
            ) : (
              <>
                <p className="note">One flashlight casts both words. Its beam passes the sculpture to cast the Swahili word; a mirror sends part of the same beam back through the same pieces to cast the English word. Swing the flashlight and both words move.</p>
                <LightControls kind="a" label="Flashlight" aim={aim} style={styles.a}
                  onAngle={v => steerSource(v, turn)} onStyle={s => setStyles(p => ({ ...p, a: s }))} onHold={setHeld} />
                <fieldset className="light">
                  <legend>Mirror</legend>
                  <div className="row">
                    <label htmlFor="mirror-turn">Turn</label>
                    <input id="mirror-turn" type="range" min={-MIRROR_TURN_LIMIT} max={MIRROR_TURN_LIMIT} step={1} value={turn}
                      aria-valuetext={`${turn} degrees`} onChange={e => turnMirror(Number(e.target.value))}
                      onPointerDown={() => setHeld(true)} onPointerUp={() => setHeld(false)} onBlur={() => setHeld(false)} />
                    <output htmlFor="mirror-turn">{turn > 0 ? '+' : ''}{turn}°</output>
                  </div>
                  <p className="note">Turning a mirror by an angle turns its reflection by twice that angle. Reflected beam: {aim.b > 0 ? '+' : ''}{aim.b}°.</p>
                </fieldset>
              </>
            )}
            <button type="button" className="small" onClick={() => { setStyles(DEFAULT_STYLES); setTurn(0); setAim(STRAIGHT) }}>Reset lights</button>
            <fieldset>
              <legend>Material</legend>
              {(Object.keys(MATERIAL_INFO) as MaterialKind[]).map(k => (
                <button key={k} type="button" aria-pressed={material === k} disabled={setup === 'pieces'} onClick={() => setMaterial(k)}>{MATERIAL_INFO[k].label}</button>
              ))}
            </fieldset>
            <p className="note">{setup === 'pieces' ? 'With mirror pieces the materials are fixed: polished silver mirrors and matte black blockers.' : MATERIAL_INFO[material].note}</p>
            <fieldset>
              <legend>Collection</legend>
              {index.artworks.map(art => (
                <button key={art.id} type="button" aria-pressed={source.kind === 'curated' && source.art.id === art.id} disabled={!!morph} onClick={() => choose(art)}>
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
            <p className="hint">Drag a flashlight, or use its angle slider, to swing the beam. While it moves the words break; let go and the pieces rebuild themselves for the new light. Moving the camera never changes the shadows.</p>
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
