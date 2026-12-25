// @ts-check
/* Where the graphs put things. Pure, in CSS pixels, and the same every time for the same session: a
   reader who comes back finds everything where it was. */

import { fileEffort } from './topics.js'

/** @typedef {import('../insight.js').SessionStep} SessionStep */
/** @typedef {import('./topics.js').Topic} Topic */
/** @typedef {import('./topics.js').SessionTopics} SessionTopics */

/** The advance of one character of the 14px mono label. */
const CHAR = 8.6
/** @param {string} text */
export const textWidth = (text) => Math.ceil(text.length * CHAR)

/** @param {string} text @param {number} width */
export function fit(text, width) {
  const most = Math.max(3, Math.floor(width / CHAR))
  return text.length <= most ? text : `${text.slice(0, most - 1)}…`
}

/** A path says most at its end. @param {string} text @param {number} width */
export function fitEnd(text, width) {
  const most = Math.max(3, Math.floor(width / CHAR))
  return text.length <= most ? text : `…${text.slice(1 - most)}`
}

/**
 * @template T, K
 * @param {readonly T[]} list @param {(entry: T) => K} keyOf @returns {Map<K, T[]>}
 */
function groupBy(list, keyOf) {
  /** @type {Map<K, T[]>} */
  const groups = new Map()
  for (const entry of list) {
    const key = keyOf(entry), group = groups.get(key)
    if (group) group.push(entry)
    else groups.set(key, [entry])
  }
  return groups
}

/* ── effort: files in their folders ─────────────────────────────────────────── */

const CELL = { width: 148, height: 112, pad: 16, head: 32, gap: 16 }

/**
 * @typedef {object} FolderBox
 * @property {string} folder
 * @property {string} name  the folder as it is drawn
 * @property {number} x
 * @property {number} y
 * @property {number} width
 * @property {number} height
 * @property {{ topic: Topic, x: number, y: number, size: number }[]} files  x and y are the square's centre
 */

/** @param {Topic} topic */
const folderOf = (topic) => topic.title.split('/').slice(0, -1).join('/')

/**
 * How many leading parts every folder shares when the paths are absolute: the place the project sits
 * in on one computer. A single folder keeps its own name.
 * @param {string[]} folders
 */
function sharedParts(folders) {
  if (!folders.every((folder) => folder.startsWith('/'))) return 0
  const split = folders.map((folder) => folder.split('/'))
  let shared = 0
  while (split[0]?.[shared] !== undefined && split.every((parts) => parts[shared] === split[0][shared])) shared += 1
  return split.length === 1 ? shared - 1 : shared
}

/**
 * The folders as boxes on shelves, the busiest first; a square's area is the time of its prompts,
 * or their number when a prompt has no time.
 * @param {Topic[]} files @param {number} width
 * @param {(file: Topic) => number} [weigh]
 * @returns {{ boxes: FolderBox[], height: number }}
 */
export function packFolders(files, width, weigh = fileEffort(files).of) {
  const most = Math.max(1, ...files.map(weigh))
  const folders = [...groupBy(files, folderOf)]
    .map(([folder, members]) => ({ folder, members: [...members].sort((a, b) => weigh(b) - weigh(a)) }))
    .sort((a, b) => b.members.reduce((sum, file) => sum + weigh(file), 0) - a.members.reduce((sum, file) => sum + weigh(file), 0))
  const fits = Math.max(1, Math.floor((width - CELL.pad * 2) / CELL.width))
  const shared = sharedParts(folders.map(({ folder }) => folder))
  /** @type {FolderBox[]} */
  const boxes = []
  let x = 0, y = 0, shelf = 0
  for (const { folder, members } of folders) {
    const columns = Math.min(fits, members.length, members.length > 4 ? 3 : 2)
    const box = { width: columns * CELL.width + CELL.pad * 2, height: Math.ceil(members.length / columns) * CELL.height + CELL.head + CELL.pad }
    if (x > 0 && x + box.width > width) { x = 0; y += shelf + CELL.gap; shelf = 0 }
    boxes.push({
      folder, x, y, ...box,
      name: fitEnd(`${folder.split('/').slice(shared).join('/') || '.'}/`, box.width - CELL.pad * 2),
      files: members.map((topic, index) => ({
        topic,
        x: x + CELL.pad + (index % columns + 0.5) * CELL.width,
        // the names sit under the squares, so a line between two squares crosses neither
        y: y + CELL.head + Math.floor(index / columns) * CELL.height + 36,
        size: Math.max(12, Math.sqrt(weigh(topic) / most) * 48),
      })),
    })
    x += box.width + CELL.gap
    shelf = Math.max(shelf, box.height)
  }
  return { boxes, height: y + shelf }
}

/** @param {Topic} a @param {Topic} b */
export const sharedSteps = (a, b) => a.steps.reduce((sum, step) => sum + (b.uses.has(step.id) ? 1 : 0), 0)

/**
 * The strongest pairs that came up in the same prompts.
 * @param {Topic[]} topics @param {number} limit
 * @returns {{ from: Topic, to: Topic, shared: number }[]}
 */
export function pairs(topics, limit) {
  const found = topics.flatMap((from, index) => topics.slice(index + 1).map((to) => ({ from, to, shared: sharedSteps(from, to) })))
  return found.filter((pair) => pair.shared > 0).sort((a, b) => b.shared - a.shared).slice(0, limit)
}

/* ── words: each one near the words it is used with ─────────────────────────── */

/**
 * Each topic linked to its two closest: the ones it shares the largest part of its prompts with.
 * @param {Topic[]} topics
 * @returns {{ from: Topic, to: Topic, shared: number }[]}
 */
export function closestPairs(topics) {
  /** @type {Map<string, { from: Topic, to: Topic, shared: number }>} */
  const links = new Map()
  for (const from of topics) {
    topics.filter((to) => to !== from)
      .map((to) => ({ to, shared: sharedSteps(from, to) }))
      .filter((entry) => entry.shared > 0)
      .sort((a, b) => b.shared / (from.steps.length + b.to.steps.length) - a.shared / (from.steps.length + a.to.steps.length))
      .slice(0, 2)
      .forEach(({ to, shared }) => {
        const key = [from.id, to.id].sort().join('\n')
        if (!links.has(key)) links.set(key, { from, to, shared })
      })
  }
  return [...links.values()]
}

/**
 * Places labelled marks so linked ones sit close and no two labels touch. A fixed start and a fixed
 * number of rounds, so it never wobbles and never differs between visits.
 * @param {{ id: string, width: number, height: number }[]} marks
 * @param {{ from: string, to: string }[]} links
 * @param {number} width
 * @returns {{ at: Map<string, { x: number, y: number }>, height: number }}
 */
export function settle(marks, links, width) {
  const area = marks.reduce((sum, mark) => sum + (mark.width + 32) * (mark.height + 28), 0)
  const height = Math.max(240, Math.round((area * 3) / width))
  const points = marks.map((mark, index) => {
    const turn = index * 2.39996, reach = Math.sqrt((index + 0.5) / marks.length)
    return { mark, x: width / 2 + Math.cos(turn) * reach * width * 0.46, y: height / 2 + Math.sin(turn) * reach * height * 0.46 }
  })
  const byId = new Map(points.map((point) => [point.mark.id, point]))
  const rounds = 240
  for (let round = 0; round < rounds; round++) {
    // the pull fades out, so the last rounds only separate what still touches
    const pull = 0.02 * (1 - round / rounds)
    for (const link of links) {
      const a = byId.get(link.from), b = byId.get(link.to)
      if (!a || !b) continue
      const dx = (b.x - a.x) * pull, dy = (b.y - a.y) * pull
      a.x += dx; a.y += dy; b.x -= dx; b.y -= dy
    }
    points.forEach((a, index) => {
      for (const b of points.slice(index + 1)) {
        const overX = (a.mark.width + b.mark.width) / 2 + 40 - Math.abs(a.x - b.x)
        const overY = (a.mark.height + b.mark.height) / 2 + 20 - Math.abs(a.y - b.y)
        if (overX <= 0 || overY <= 0) continue
        if (overX < overY * 2) { const push = (a.x < b.x ? -overX : overX) / 2; a.x += push; b.x -= push }
        else { const push = (a.y < b.y ? -overY : overY) / 2; a.y += push; b.y -= push }
      }
    })
    for (const point of points) {
      point.x = Math.min(width - point.mark.width / 2, Math.max(point.mark.width / 2, point.x))
      point.y = Math.min(height - point.mark.height / 2, Math.max(point.mark.height / 2, point.y))
    }
  }
  // what the marks left empty around them is not part of the drawing
  const least = (/** @type {(point: typeof points[number]) => number} */ edge) => Math.min(...points.map(edge))
  const top = points.length ? least(({ mark, y }) => y - mark.height / 2) : 0
  const bottom = points.length ? -least(({ mark, y }) => -(y + mark.height / 2)) : 0
  return { at: new Map(points.map(({ mark, x, y }) => [mark.id, { x: Math.round(x), y: Math.round(y - top) }])), height: bottom - top }
}

/* ── tools: what ran, in rows that turn back like a page read both ways ─────── */

const BOX = { height: 36, row: 128, top: 84 }

/**
 * @param {Topic[]} tools  in the order they first ran
 * @param {number} width
 * @param {(topic: Topic) => string} label
 */
export function layTools(tools, width, label) {
  const columns = Math.max(1, Math.min(4, Math.floor(width / 220)))
  const column = width / columns
  const boxes = tools.map((topic, index) => {
    const row = Math.floor(index / columns), place = index % columns
    const text = fit(label(topic), column - 72)
    // odd rows run right to left, so each box is next to the one that ran before it
    return { topic, row, text, width: textWidth(text) + 24, height: BOX.height, x: ((row % 2 ? columns - 1 - place : place) + 0.5) * column, y: BOX.top + row * BOX.row }
  })
  return { boxes, column, height: BOX.top * 2 + (Math.ceil(tools.length / columns) - 1) * BOX.row }
}
/** @typedef {ReturnType<typeof layTools>['boxes'][number]} ToolBox */

/**
 * A place along a curve between two points whose handles are straight above or below them.
 * @param {number} x1 @param {number} y1 @param {number} x2 @param {number} y2
 * @param {number} handle1 @param {number} handle2 @param {number} t
 */
function along(x1, y1, x2, y2, handle1, handle2, t) {
  const u = 1 - t
  return { x: x1 * (u ** 3 + 3 * u * u * t) + x2 * (3 * u * t * t + t ** 3), y: y1 * u ** 3 + handle1 * 3 * u * u * t + handle2 * 3 * u * t * t + y2 * t ** 3 }
}

/**
 * The line from one box to another, and the places its label may sit, the best one first. No two
 * lines share a path: there runs over the boxes and back runs under them, and a line after a failure
 * always bends.
 * @param {ToolBox} from @param {ToolBox} to @param {number} column the width of one column
 * @param {boolean} [afterFailure]
 * @returns {{ path: string, spots: { x: number, y: number }[] }}
 */
export function toolLine(from, to, column, afterFailure = false) {
  const right = to.x > from.x
  const side = right ? -1 : 1
  const apart = Math.round(Math.abs(to.x - from.x) / column)
  if (from.row === to.row && apart === 1 && !afterFailure) {
    const y = from.y + 7 * side, x1 = from.x - (side * from.width) / 2, x2 = to.x + (side * to.width) / 2
    return { path: `M${x1},${y} L${x2 + 2 * side},${y}`, spots: [{ x: (x1 + x2) / 2, y: y + (right ? -8 : 20) }] }
  }
  if (from.row === to.row) {
    const shift = afterFailure ? 12 : 0
    const x1 = from.x - side * shift, x2 = to.x + side * shift
    const edge = from.y + (side * from.height) / 2, handle = edge + side * 1.6 * (20 + 5 * (apart - 1) + (afterFailure ? 8 : 0))
    return {
      path: `M${x1},${edge} C${x1},${handle} ${x2},${handle} ${x2},${edge + 2 * side}`,
      spots: [0.5, 0.35, 0.65, 0.22, 0.78].map((t) => { const place = along(x1, edge, x2, edge, handle, handle, t); return { x: place.x, y: place.y + (right ? -6 : 16) } }),
    }
  }
  const down = to.y > from.y, aside = afterFailure ? 9 : 0, shift = down ? -10 - aside : 10 + aside
  const y1 = from.y + (down ? 1 : -1) * from.height / 2, y2 = to.y - (down ? 1 : -1) * (to.height / 2 + 2), middle = (y1 + y2) / 2
  const x1 = from.x + shift, x2 = to.x + shift
  return {
    path: `M${x1},${y1} C${x1},${middle} ${x2},${middle} ${x2},${y2}`,
    spots: [0.5, 0.35, 0.65, 0.25, 0.75, 0.15, 0.85].map((t) => { const place = along(x1, y1, x2, y2, middle, middle, t); return { x: place.x, y: place.y + 5 } }),
  }
}

/** The room a label takes around its baseline, and the space between it and the next one. */
const LABEL = { up: 12, height: 16, gap: 8 }
/** @typedef {{ x: number, y: number, width: number, height: number }} Area */
/** @param {{ x: number, y: number }} spot @param {string} text @returns {Area} */
export const labelArea = (spot, text) => { const width = textWidth(text); return { x: spot.x - width / 2, y: spot.y - LABEL.up, width, height: LABEL.height } }
/** How much of two areas is shared, in square pixels. @param {Area} a @param {Area} b */
const shared = (a, b) => Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y))

/**
 * Gives every line's label a place where it covers no box and no other label. A line with one place
 * goes first; where nothing is free, a label takes the place that covers least.
 * @param {{ spots: { x: number, y: number }[], text: string }[]} lines
 * @param {ToolBox[]} boxes
 * @returns {{ x: number, y: number }[]} one place per line, in the order given
 */
export function placeLabels(lines, boxes) {
  /** @type {Area[]} */
  const taken = boxes.map((box) => ({ x: box.x - box.width / 2, y: box.y - box.height / 2, width: box.width, height: box.height }))
  /** @type {{ x: number, y: number }[]} */
  const places = []
  const order = lines.map((_, index) => index).sort((a, b) => lines[a].spots.length - lines[b].spots.length || a - b)
  for (const index of order) {
    const { spots, text } = lines[index]
    const covers = spots.map((spot) => taken.reduce((sum, area) => sum + shared(labelArea(spot, text), area), 0))
    const place = spots[covers.indexOf(Math.min(...covers))]
    places[index] = place
    const area = labelArea(place, text)
    taken.push({ ...area, x: area.x - LABEL.gap, width: area.width + LABEL.gap * 2 })
  }
  return places
}

/* ── network: phases, files and words, joined by bands ──────────────────────── */

/**
 * @typedef {object} FlowNode
 * @property {string} id
 * @property {string} label
 * @property {string} [note]
 * @property {Topic | null} topic  null for the row that holds the rest
 * @property {number} column
 * @property {SessionStep[]} steps
 */
/** How two nodes are joined. */
export const FlowLinkKind = Object.freeze(/** @type {const} */ ({ Edited: 'edited', Read: 'read', Failed: 'failed', Mentioned: 'mentioned' }))
/** @typedef {{ from: string, to: string, kind: (typeof FlowLinkKind)[keyof typeof FlowLinkKind], steps: SessionStep[] }} FlowLink */

/**
 * Stacks the nodes of each column and the bands inside each node. Heights share one scale, so a
 * band is as thick at one end as at the other and as any band of the same number of prompts.
 * @param {FlowNode[]} nodes @param {FlowLink[]} links @param {number} height
 */
export function layFlow(nodes, links, height) {
  const gap = 18
  const sum = (/** @type {FlowLink[]} */ list) => list.reduce((total, link) => total + link.steps.length, 0)
  const sized = nodes.map((node) => {
    const inward = links.filter((link) => link.to === node.id), outward = links.filter((link) => link.from === node.id)
    return { ...node, inward, outward, value: Math.max(sum(inward), sum(outward), 1) }
  })
  const columns = groupBy(sized, (node) => node.column)
  const scale = Math.min(...[...columns.values()].map((column) => (height - gap * (column.length - 1)) / column.reduce((total, node) => total + node.value, 0)))
  /** @type {Map<string, { y: number, height: number, column: number }>} */
  const at = new Map()
  for (const [index, column] of columns) {
    let y = (height - column.reduce((total, node) => total + node.value * scale, 0) - gap * (column.length - 1)) / 2
    for (const node of column) {
      at.set(node.id, { y, height: node.value * scale, column: index })
      y += node.value * scale + gap
    }
  }
  /** @param {(node: (typeof sized)[number]) => FlowLink[]} linksOf @param {(link: FlowLink) => string} otherEnd */
  const offsets = (linksOf, otherEnd) => {
    /** @type {Map<FlowLink, number>} */
    const found = new Map()
    for (const node of sized) {
      let y = at.get(node.id)?.y ?? 0
      const list = [...linksOf(node)].sort((a, b) => (at.get(otherEnd(a))?.y ?? 0) - (at.get(otherEnd(b))?.y ?? 0))
      for (const link of list) { found.set(link, y); y += link.steps.length * scale }
    }
    return found
  }
  const starts = offsets((node) => node.outward, (link) => link.to), ends = offsets((node) => node.inward, (link) => link.from)
  return { at, bands: links.map((link) => ({ link, thick: link.steps.length * scale, y1: starts.get(link) ?? 0, y2: ends.get(link) ?? 0 })) }
}

/**
 * The outline of a band between two columns.
 * @param {number} x1 @param {number} x2 @param {{ y1: number, y2: number, thick: number }} band
 */
export function bandPath(x1, x2, { y1, y2, thick }) {
  const middle = (x1 + x2) / 2
  return `M${x1},${y1} C${middle},${y1} ${middle},${y2} ${x2},${y2} L${x2},${y2 + thick} C${middle},${y2 + thick} ${middle},${y1 + thick} ${x1},${y1 + thick} Z`
}
