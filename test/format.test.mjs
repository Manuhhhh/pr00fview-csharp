import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { findings } from '../csharp-format/findings.mjs'

test('one finding per line and message, only about the file asked for', () => {
  const change = (LineNumber, DiagnosticId, FormatDescription) => ({
    LineNumber,
    DiagnosticId,
    FormatDescription,
  })
  const report = [
    {
      FilePath: resolve('a.cs'),
      FileChanges: [
        change(2, 'WHITESPACE', "Fix whitespace formatting. Insert '\\n'."),
        change(2, 'WHITESPACE', "Fix whitespace formatting. Insert '\\s'."),
        change(3, 'IDE0044', 'warning IDE0044: Make field readonly'),
      ],
    },
    { FilePath: resolve('b.cs'), FileChanges: [change(1, 'X', 'error X: y')] },
  ]
  assert.deepEqual(findings(report, resolve('a.cs')), [
    { line: 2, severity: 'info', message: 'WHITESPACE: formatting' },
    { line: 3, severity: 'warning', message: 'IDE0044: Make field readonly' },
  ])
})

test('every manifest is JSON and names its folder', () => {
  for (const id of ['csharp-tests', 'csharp-lsp', 'csharp-format', 'csharp-projects']) {
    const manifest = JSON.parse(readFileSync(new URL(`../${id}/pr00fview-extension.json`, import.meta.url)))
    assert.equal(manifest.id, id)
  }
  for (const name of ['actions', 'icons']) {
    JSON.parse(readFileSync(new URL(`../csharp/${name}.json`, import.meta.url)))
  }
})
