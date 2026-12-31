import { Bot } from 'lucide-react'
import BrandMark, { resolveBrand } from './BrandMark.jsx'

/* AgentMark: the mark of the agent a session was recorded with. A known agent shows its real brand
   mark; anything else shows the plain bot icon, never another company's mark. Decorative: the words
   beside it always name the agent or say "your agent". */

/**
 * @param {object} props
 * @param {string} [props.brand] - a BrandMark name ('claude', 'openai'); unknown or missing draws the bot icon.
 */
export default function AgentMark({ brand }) {
  return resolveBrand(brand) ? <BrandMark name={brand} /> : <Bot aria-hidden="true" />
}
