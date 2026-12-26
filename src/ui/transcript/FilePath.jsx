// @ts-check

/**
 * A file's path on one line. Its own name is always whole; when the line is too narrow the folders
 * give way, from the left.
 * @param {object} props
 * @param {string} props.path
 * @param {string} [props.short] a shorter name that still tells this file from the others here (`shortNames`)
 */
export default function FilePath({ path, short }) {
  const shown = short !== undefined && short !== path ? `…/${short}` : path
  const at = shown.lastIndexOf('/') + 1
  return (
    <span className="txn-path mono" title={path}>
      {at > 0 && <span className="txn-path-folders"><bdi>{shown.slice(0, at)}</bdi></span>}
      <span className="txn-path-name">{shown.slice(at)}</span>
    </span>
  )
}
