import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, ImageOff, ShieldCheck } from 'lucide-react'
import Button from './Button.jsx'
import Checkbox from './Checkbox.jsx'
import Dialog from './Dialog.jsx'
import ReviewToggle from './review-toggle.jsx'
import { imageWords } from './privacy-review.js'
import { ReviewLabel } from './privacy-review-words.js'
import './PrivacyReview.css'

/* ReviewImages: the images of a privacy review. A strip of a few in the open step and in the
   transcript, the grid of all of them, and one image at full size. A redacted image is never shown
   by colour alone: it is struck over and says "redacted". The host gives every address; an image
   that cannot load says so. */

/** @typedef {import('./privacy-review.js').ReviewImage} ReviewImage */

function Picture({ image, number, eager = false }) {
  const [failed, setFailed] = useState(false)
  if (failed) return <span className="prv-pic-missing"><ImageOff aria-hidden="true" /> image unavailable</span>
  return <img className="prv-pic" src={image.src} alt={image.alt ?? `image ${number}`} loading={eager ? 'eager' : 'lazy'} decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
}

const Veil = ({ words = true }) => <span className="prv-veil"><span className="prv-veil-tag"><ShieldCheck aria-hidden="true" />{words ? 'redacted' : <span className="prv-sr">redacted</span>}</span></span>

/**
 * RedactedImage: what a reader sees where a person redacted an image, a marked empty box.
 * @param {object} props
 * @param {string} [props.label='image redacted']
 * @param {string} [props.className]
 */
export function RedactedImage({ label = 'image redacted', className = '', ...rest }) {
  return (
    <div className={['prv-redacted-image', className].filter(Boolean).join(' ')} role="img" aria-label={label} {...rest}>
      <span className="prv-veil-tag"><ShieldCheck aria-hidden="true" />{label}</span>
    </div>
  )
}

/**
 * A few images in a row.
 * @param {object} props
 * @param {ReadonlyArray<{ image: ReviewImage, number: number }>} props.images
 * @param {string} [props.first] - the id of an image that must be among the few.
 * @param {ReadonlySet<string>} props.redacted
 * @param {number} props.limit
 * @param {boolean} [props.current] - these are the images of the open step.
 * @param {(id: string) => void} [props.onOpen] - without it the images are not buttons.
 */
export function ReviewStrip({ images, first, redacted, limit, current = false, onOpen }) {
  const wanted = images.find(({ image }) => image.id === first)
  const few = images.slice(0, limit)
  const shown = wanted && !few.includes(wanted) ? [...few.slice(0, -1), wanted] : few
  return (
    <div className={current ? 'prv-strip is-current' : 'prv-strip'} data-review-spot={current || undefined}>
      {shown.map(({ image, number }) => {
        const off = redacted.has(image.id)
        const picture = <><Picture image={image} number={number} />{off && <Veil words={false} />}</>
        return onOpen
          ? <button type="button" key={image.id} className="prv-thumb" data-redacted={off || undefined} aria-label={`open image ${number} large${off ? ', redacted' : ''}`} onClick={() => onOpen(image.id)}>{picture}</button>
          : <span key={image.id} className="prv-thumb" data-redacted={off || undefined}>{picture}</span>
      })}
    </div>
  )
}

/* one tile, drawn again only when its own answer changes, so a tick stays quick among a thousand */
const Tile = memo(function Tile({ image, number, redacted, onRedact, onOpen }) {
  return (
    <li className="prv-tile">
      <button type="button" className="prv-thumb" data-redacted={redacted || undefined} aria-label={`open image ${number} large`} onClick={() => onOpen(image.id)}>
        <Picture image={image} number={number} />
        {redacted && <Veil />}
      </button>
      <Checkbox labelClassName="prv-tile-check" checked={redacted} aria-label={`redact image ${number}`} onChange={(checked) => onRedact(image.id, checked)}>
        <span className="prv-label tnum">image {number}</span>
      </Checkbox>
    </li>
  )
})

/* handlers that keep their identity, so a parent's new callback does not redraw every tile */
function useSteady(handler) {
  const latest = useRef(handler)
  useEffect(() => { latest.current = handler })
  return useRef((...args) => latest.current?.(...args)).current
}

/**
 * ReviewImageGrid: every image, each with a box to tick to redact it. Images load as they come near.
 *
 * @param {object} props
 * @param {ReadonlyArray<ReviewImage>} props.images
 * @param {ReadonlyArray<string>} props.redacted - the ids of the redacted ones.
 * @param {(id: string, redact: boolean) => void} props.onRedact
 * @param {(id: string) => void} props.onOpen - open one at full size.
 * @param {() => void} props.onBack
 */
export function ReviewImageGrid({ images, redacted, onRedact, onOpen, onBack }) {
  const [onlyRedacted, setOnlyRedacted] = useState(false)
  const off = useMemo(() => new Set(redacted), [redacted])
  const numbered = useMemo(() => images.map((image, index) => ({ image, number: index + 1 })), [images])
  const count = numbered.filter(({ image }) => off.has(image.id)).length
  const shown = onlyRedacted ? numbered.filter(({ image }) => off.has(image.id)) : numbered
  const redact = useSteady(onRedact)
  const open = useSteady(onOpen)
  return (
    <section className="prv-pane" aria-label="images one by one">
      <header className="prv-pane-head">
        <Button size="sm" icon={ArrowLeft} type="button" className="prv-back" onClick={onBack}>{ReviewLabel.BackToTranscript}</Button>
        <div className="prv-buttons" role="group" aria-label="which images to show">
          <ReviewToggle pressed={!onlyRedacted} onClick={() => setOnlyRedacted(false)}>all {images.length}</ReviewToggle>
          <ReviewToggle pressed={onlyRedacted} onClick={() => setOnlyRedacted(true)}>redacted {count}</ReviewToggle>
        </div>
        <p className="prv-pane-note">tick the ones to redact. {imageWords(images.length, count)}.</p>
      </header>
      <div className="prv-scroll" tabIndex={0} role="region" aria-label="images to review">
        {shown.length
          ? <ul className="prv-grid">{shown.map(({ image, number }) => <Tile key={image.id} image={image} number={number} redacted={off.has(image.id)} onRedact={redact} onOpen={open} />)}</ul>
          : <p className="prv-empty">no redacted images.</p>}
      </div>
    </section>
  )
}

/**
 * ReviewImageDialog: one image at full size, with its two answers. The left and right arrow keys
 * go through the images and round again.
 *
 * @param {object} props
 * @param {ReadonlyArray<ReviewImage>} props.images
 * @param {string | null} props.openId - null closes it.
 * @param {ReadonlyArray<string>} props.redacted
 * @param {(id: string, redact: boolean) => void} props.onRedact
 * @param {(id: string) => void} props.onOpen
 * @param {() => void} props.onClose
 */
export function ReviewImageDialog({ images, openId, redacted, onRedact, onOpen, onClose }) {
  const at = images.findIndex((image) => image.id === openId)
  const image = images[at]
  const go = (by) => onOpen(images[(at + by + images.length) % images.length].id)
  const latestGo = useSteady(go)
  const shown = !!image
  useEffect(() => {
    if (!shown) return undefined
    const onKey = (event) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return
      const by = { ArrowLeft: -1, ArrowRight: 1 }[event.key]
      if (!by) return
      event.preventDefault()
      latestGo(by)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [shown, latestGo])
  if (!image) return null
  const off = redacted.includes(image.id)
  return (
    <Dialog
      open
      size="wide"
      className="prv-dialog"
      labelId="prv-image-title"
      title={<>image <span className="tnum">{at + 1} of {images.length}</span></>}
      onClose={onClose}
      footer={(
        <div className="prv-dialog-foot">
          {images.length > 1 && (
            <span className="prv-buttons prv-foot-start">
              <Button type="button" icon={ArrowLeft} onClick={() => go(-1)}>previous</Button>
              <Button type="button" iconRight={ArrowRight} onClick={() => go(1)}>next</Button>
            </span>
          )}
          <Button type="button" onClick={onClose}>close</Button>
        </div>
      )}
    >
      <p className="prv-sr" role="status">image {at + 1} of {images.length}, {off ? 'redacted' : 'included'}</p>
      <div className="prv-large" data-redacted={off || undefined}>
        <Picture key={image.id} image={image} number={at + 1} eager />
        {off && <Veil />}
      </div>
      <div className="prv-pick" role="group" aria-label="this image">
        <Button type="button" variant="redact" pressed={off} onClick={() => onRedact(image.id, true)}>redact</Button>
        <Button type="button" variant="include" pressed={!off} onClick={() => onRedact(image.id, false)}>include</Button>
      </div>
    </Dialog>
  )
}
