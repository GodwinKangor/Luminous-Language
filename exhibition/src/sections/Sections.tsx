import { ARTIST_NAME, ARTIST_STATEMENT, CREDITS } from '../content'
import type { Artwork, Index, WebImage } from '../data'

const f4 = (v: number | null | undefined) => (v === null || v === undefined ? '–' : v.toFixed(4))
const pct = (v: number | null | undefined) => (v === null || v === undefined ? '–' : `${(v * 100).toFixed(2)}%`)

function Img({ img, alt, className }: { img?: WebImage; alt: string; className?: string }) {
  if (!img) return null
  return <img src={img.src} width={img.width} height={img.height} alt={alt} loading="lazy" decoding="async" className={className} />
}

export function Collection({ index, onView }: { index: Index; onView: (a: Artwork) => void }) {
  return (
    <section id="collection" aria-labelledby="collection-h">
      <h2 id="collection-h">Collection</h2>
      <ul className="cards">
        {index.artworks.map(a => (
          <li key={a.id} className="card">
            <Img img={a.stills.both} alt={`Rendered gallery corner: dark crystal pieces cast ${a.words.a} on the right wall and ${a.words.b} on the left.`} />
            <h3><span lang="sw">{a.words.a}</span> <span aria-hidden="true">/</span> <span lang="en">{a.words.b}</span></h3>
            <p className="meta">{a.pieces_count} pieces · {a.triangles.toLocaleString('en')} triangles</p>
            <button type="button" onClick={() => onView(a)}>View in the exhibition</button>
          </li>
        ))}
      </ul>
    </section>
  )
}

export function Process({ index }: { index: Index }) {
  const a = index.artworks[0]
  const p = a.process
  return (
    <section id="process" aria-labelledby="process-h">
      <h2 id="process-h">Process</h2>
      <p className="lede">Every image here is output of the actual pipeline for <span lang="sw">{a.words.a}</span> / {a.words.b}, not an illustration.</p>
      <ol className="steps">
        <li>
          <h3>1. Words become masks</h3>
          <p>Both words are set in the same typeface at the same size on a shared baseline, then reduced to a grid: each cell either blocks light or does not. Shared rows are what make the two words compatible.</p>
          <div className="pair">
            <Img img={p.mask_a} alt={`Binary mask of ${a.words.a}`} className="pixel" />
            <Img img={p.mask_b} alt={`Binary mask of ${a.words.b}`} className="pixel" />
          </div>
        </li>
        <li>
          <h3>2. The space both shadows allow</h3>
          <p>Light A travels across the room in one direction, light B at a right angle. A point may hold material only if it lies in front of ink in both words: V[x, y, z] = A[x, z] AND B[y, z]. This is the visual hull, a standard construction; everything outside it would spoil one of the words.</p>
        </li>
        <li>
          <h3>3. Crystal pieces</h3>
          <p>Only a small part of that space is needed. The room is cut into bands; in each, strokes of one word are paired with strokes of the other until every row of every stroke is covered. Each pair becomes a flat slanted slab from corner to corner, so each piece casts exactly its part of both words. Pieces are separate objects, which is what lets them fly between translations.</p>
          <Img img={p.clay} alt="Clay render of the crystal pieces from above, without walls" />
        </li>
        <li>
          <h3>4. Measuring the light</h3>
          <p>The sculpture is rendered with physically based light in Blender, one light at a time, with and without the sculpture. Dividing the two gives how much light each point of the wall keeps; the word is wherever less than half remains.</p>
          <Img img={p.shadow_a} alt={`Measured shadow of the sculpture on wall A, reading ${a.words.a}`} />
          <Img img={p.compare_a} alt="Comparison of the measured shadow with the target: grey matches, red would be extra shadow, blue missing shadow" className="pixel" />
        </li>
      </ol>
    </section>
  )
}

export function Research({ index }: { index: Index }) {
  return (
    <section id="research" aria-labelledby="research-h">
      <h2 id="research-h">Research</h2>
      <p className="lede">Measured, not asserted. Intersection over union (IoU) compares the shadow with the word: 1 is a perfect match.</p>
      <div className="table-wrap">
        <table>
          <caption>Rendered shadows in Blender Cycles (sun 0.1°), scored against the target words</caption>
          <thead>
            <tr><th scope="col">Artwork</th><th scope="col">Swahili IoU</th><th scope="col">English IoU</th><th scope="col">Light seams</th><th scope="col">Control: turned half round</th><th scope="col">Control: removed</th></tr>
          </thead>
          <tbody>
            {index.artworks.map(a => (
              <tr key={a.id}>
                <th scope="row">{a.title}</th>
                <td>{f4(a.verified.rendered_iou.a)}</td>
                <td>{f4(a.verified.rendered_iou.b)}</td>
                <td>{pct(Math.max(a.rendered_seams.a ?? 0, a.rendered_seams.b ?? 0))}</td>
                <td>{f4(a.shadow_controls.control_mirror.a)} / {f4(a.shadow_controls.control_mirror.b)}</td>
                <td>{f4(a.shadow_controls.control_absent.a)} / {f4(a.shadow_controls.control_absent.b)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h3>What is new here, and what is not</h3>
      <p>Visual hulls, voxel meshing and shadow mapping are standard techniques. The work here is in combining them for bilingual typography: covering both words with separate, movable crystal pieces made of exact flat slabs; pieces that can be matched and moved between translations; and checking every result against the words in rendered light, including deliberately wrong sculptures that must fail. No claim of research novelty is made without a literature review.</p>
      <h3>Limits</h3>
      <ul>
        <li>Some pairs cannot be matched completely: where a round letter rises above or dips below every letter of the other word, no material can cast it without spoiling the other wall. The engine reports these pixels instead of hiding them.</li>
        <li>The lights are parallel, like sunlight. Lamps that spread light would need a different construction.</li>
        <li>Softer light blurs the words. Above about 0.25° of apparent light size, thin seams of light start to appear between pieces.</li>
        <li>Sculptures typed into the exhibition are generated in the browser and are not verified in Blender.</li>
        <li>This is a digital work; the pieces float and are not designed to be built.</li>
      </ul>
    </section>
  )
}

export function About() {
  return (
    <section id="about" aria-labelledby="about-h">
      <h2 id="about-h">About</h2>
      {ARTIST_STATEMENT.length > 0 && (
        <div className="statement">
          {ARTIST_STATEMENT.map((para, i) => <p key={i}>{para}</p>)}
          {ARTIST_NAME && <p className="signature">{ARTIST_NAME}</p>}
        </div>
      )}
      <p>LuLa (Luminous Language) is a study of translation through computational geometry, light and shadow. The engine, renders, validation and this website are open and reproducible.</p>
      <h3>Credits</h3>
      <ul className="credits">
        {CREDITS.map(c => (
          <li key={c.what}>{c.what}: {c.who}. {c.url ? <a href={c.url}>{c.licence}</a> : c.licence}.</li>
        ))}
      </ul>
    </section>
  )
}
