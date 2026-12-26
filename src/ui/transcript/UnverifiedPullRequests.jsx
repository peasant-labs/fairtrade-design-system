import { ExternalLink, ScrollText } from 'lucide-react'
import Menu from '../Menu.jsx'

/** @typedef {import('@peasant-labs/schema').UnverifiedPullRequest} UnverifiedPullRequest */
/** @typedef {import('@peasant-labs/schema').UnverifiedPullRequestSource} UnverifiedPullRequestSource */

/** The pull request's own page, or null when the recorded address is not that page. */
const pageOf = (/** @type {UnverifiedPullRequest} */ pull) => {
  const page = `https://github.com/${encodeURIComponent(pull.owner)}/${encodeURIComponent(pull.repo)}/pull/${pull.number}`
  return pull.url === page ? page : null
}

/**
 * Recorded command evidence, not an attached or independently verified pull request: one link in the
 * line under the title, with what is known about it one press away.
 * @param {{pullRequests: readonly UnverifiedPullRequest[], onSourceSelect: (source: UnverifiedPullRequestSource) => void}} props
 */
export default function UnverifiedPullRequests({ pullRequests, onSourceSelect }) {
  if (!pullRequests.length) return null
  const [first] = pullRequests
  const one = pullRequests.length === 1
  const page = pageOf(first)
  const name = `${first.owner}/${first.repo}#${first.number}`
  return (
    <span className="txn-pulls">
      {one && (page
        ? <a className="link tnum" href={page} target="_blank" rel="noopener noreferrer" aria-label={`pull request ${name}`} title={name}>#{first.number}</a>
        : <span className="tnum" title={name}>#{first.number}</span>)}
      <Menu
        label={one ? 'not verified' : `${pullRequests.length} pull requests, not verified`}
        triggerClassName="txn-pulls-more"
        caption={`${one ? 'this link was' : 'these links were'} recorded in the session. nobody has checked ${one ? 'it' : 'them'}.`}
        items={pullRequests.flatMap((pull) => {
          const address = pageOf(pull), title = `${pull.owner}/${pull.repo}#${pull.number}`
          return [
            { label: address ? `open ${title}` : title, icon: ExternalLink, disabled: !address, onSelect: () => window.open(address, '_blank', 'noopener,noreferrer') },
            { label: 'show where it was recorded', icon: ScrollText, onSelect: () => onSourceSelect(pull.source) },
          ]
        })}
      />
    </span>
  )
}
