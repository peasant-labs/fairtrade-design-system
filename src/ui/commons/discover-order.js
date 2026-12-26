// @ts-check
/* discover-order: the closed set of orders a list of public transcripts offers. The wire value is
   the one a host sends to its server; the label is the word the filters menu shows. */

import { closed } from '../closed-value.js'

const DiscoverOrderValues = Object.freeze({
  Newest: closed('recent', 'newest'),
  MostTurns: closed('turns', 'most turns'),
  MostTokens: closed('tokens', 'most tokens'),
})

/** `Newest` is by the day a transcript was published, which is the date its row shows. */
export const DiscoverOrder = DiscoverOrderValues

/** @typedef {(typeof DiscoverOrderValues)[keyof typeof DiscoverOrderValues]} DiscoverOrder */

/** Every order, as the menu lists them. */
export const ALL_DISCOVER_ORDERS = Object.freeze([DiscoverOrder.Newest, DiscoverOrder.MostTurns, DiscoverOrder.MostTokens])

const BY_WIRE = new Map(ALL_DISCOVER_ORDERS.map((order) => /** @type {const} */ ([String(order), order])))

/**
 * The order a stored or typed wire value names. One this version does not know reads as `Newest`,
 * the order a list has when nobody chose one.
 *
 * @param {string | null | undefined} raw
 * @returns {DiscoverOrder}
 */
export function parseDiscoverOrder(raw) {
  return BY_WIRE.get(raw ?? '') ?? DiscoverOrder.Newest
}
