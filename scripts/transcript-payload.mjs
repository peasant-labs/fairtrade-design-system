/* A wire transcript from the compact turns a fixture writes: {user | assistant | system: text, at,
   thinking, depth, tools: [{tool, command | file, failed | exit, output}]}. The gates cook it
   through the real adapter, so a fixture never spells out a view model. */

const START = Date.parse('2026-02-03T10:00:00Z')

function toolCall(row, id) {
  const args = row.command !== undefined ? { command: row.command }
    : row.tool === 'Edit' ? { file_path: row.file, old_string: 'a', new_string: 'b' }
      : row.tool === 'Write' ? { file_path: row.file, content: 'b' }
        : { file_path: row.file }
  return {
    id, name: row.tool, arguments: JSON.stringify(args), result: row.output ?? 'ok',
    ...(row.failed ? { isError: true } : {}),
    ...(row.exit !== undefined ? { exitCode: row.exit } : {}),
  }
}

export function transcriptPayload(rows, extra = {}) {
  const turns = rows.map((row, index) => {
    const role = ['user', 'assistant', 'system'].find((name) => name in row)
    return {
      index, role, depth: row.depth ?? 0,
      timestamp: new Date(START + (row.at ?? index) * 1000).toISOString(),
      content: row.thinking ? `<thinking>${row.thinking}</thinking>\n${row[role]}` : row[role],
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
