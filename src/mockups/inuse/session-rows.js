/* A wire transcript from compact rows, for the demo, the stories and the gates that need a session
   with some length: {user | assistant | system: text, at (seconds from the start), thinking, depth,
   tools: [{tool, command | file, failed | exit, output}]}. The real adapter cooks the result. */

const START = Date.parse('2026-02-03T10:00:00Z')

function toolCall(row, id) {
  const args = row.command !== undefined ? { command: row.command }
    : row.tool === 'Edit' ? { file_path: row.file, old_string: row.from ?? 'a', new_string: row.to ?? 'b' }
      : row.tool === 'Write' ? { file_path: row.file, content: row.to ?? 'b' }
        : { file_path: row.file }
  return {
    id, name: row.tool, arguments: JSON.stringify(args), result: row.output ?? 'ok',
    ...(row.failed ? { isError: true } : {}),
    ...(row.exit !== undefined ? { exitCode: row.exit } : {}),
    ...(row.ms !== undefined ? { durationMs: row.ms } : {}),
  }
}

export function transcriptPayload(rows, extra = {}) {
  const turns = rows.map((row, index) => {
    const role = ['user', 'assistant', 'system'].find((name) => name in row)
    return {
      index, role, entryType: 'text', depth: row.depth ?? 0,
      content: row.thinking ? `<thinking>${row.thinking}</thinking>\n${row[role]}` : row[role],
      timestamp: new Date(START + (row.at ?? index) * 1000).toISOString(),
      ...(row.tools ? { toolCalls: row.tools.map((tool, position) => toolCall(tool, `call-${index}-${position}`)) } : {}),
    }
  })
  return {
    id: 'fixture-session', harness: 'claude-code', startTime: turns[0].timestamp, endTime: turns[turns.length - 1].timestamp,
    durationMins: 3, totalTokens: 1200, tokensIn: 800, tokensOut: 400, turnCount: turns.length,
    toolCallCount: turns.reduce((sum, turn) => sum + (turn.toolCalls?.length ?? 0), 0), outcome: 'resolved', turns,
    ...extra,
  }
}
