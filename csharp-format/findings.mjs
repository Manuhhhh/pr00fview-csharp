// Turns the reports of `dotnet format` into findings.
import { resolve } from 'node:path'

const MOST = 1000

/** The findings of a report about `file`, once per line and message. */
export function findings(report, file) {
  const found = new Map()
  for (const entry of report) {
    if (resolve(entry.FilePath) !== file) continue
    for (const { LineNumber, DiagnosticId, FormatDescription } of entry.FileChanges) {
      const layout = ['WHITESPACE', 'ENDOFLINE', 'FINALNEWLINE', 'CHARSET', 'IMPORTS']
      const [, level, text] = /^(?:(error|warning|info|hidden) )?([\s\S]*)$/.exec(FormatDescription)
      const one = {
        line: Math.max(1, LineNumber),
        severity: { error: 'error', warning: 'warning' }[level] ?? 'info',
        // One line of bad layout has many small changes; it is one thing to fix.
        message: layout.includes(DiagnosticId) ? `${DiagnosticId}: formatting` : text,
      }
      found.set(`${one.line} ${one.message}`, one)
    }
  }
  return [...found.values()].slice(0, MOST)
}
