// Reads the results the .NET test platform writes (TRX, an XML file).

const ENTITIES = { lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' }

function decode(text) {
  return text.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (whole, hex, number, name) => {
    if (name) return ENTITIES[name] ?? whole
    return String.fromCodePoint(hex ? Number.parseInt(hex, 16) : Number(number))
  })
}

function attribute(tag, name) {
  const found = new RegExp(`\\s${name}="([^"]*)"`).exec(tag)
  return found ? decode(found[1]) : ''
}

/** One entry per execution: its class, method, outcome and message. */
export function executions(trx) {
  const methods = new Map()
  for (const [, tag, body] of trx.matchAll(/<UnitTest(\s[^>]*)>([\s\S]*?)<\/UnitTest>/g)) {
    const method = /<TestMethod\s[^>]*>/.exec(body)?.[0] ?? ''
    // A row of NUnit carries its arguments, and a generic class how many it takes.
    const type = attribute(method, 'className').replace(/[(<,].*$/s, '').replace(/`\d+/g, '')
    const name = attribute(method, 'name').replace(/[(<].*$/s, '').trim()
    methods.set(attribute(tag, 'id'), { type, method: name.split('.').at(-1) })
  }
  const found = []
  const results = /<UnitTestResult(\s[^>]*?)(?:\/>|>([\s\S]*?)<\/UnitTestResult>)/g
  for (const [, tag, body = ''] of trx.matchAll(results)) {
    const { type, method } = methods.get(attribute(tag, 'testId')) ?? {}
    if (!method) continue
    const message = decode(/<Message>([\s\S]*?)<\/Message>/.exec(body)?.[1] ?? '')
    const outcome = attribute(tag, 'outcome')
    found.push({ key: `${type}.${method}`, type, name: attribute(tag, 'testName'), outcome, message })
  }
  return found
}

const STATUS = { Passed: 'passed', Failed: 'failed', NotExecuted: 'skipped', Inconclusive: 'pending' }

/**
 * The answer for the tests asked for. A method with several rows passes only when every row
 * that ran did. Nothing is said of a test without a result, nor of an outcome not known here.
 */
export function answer(asked, found) {
  const keys = new Set(asked)
  const types = new Set(asked.map((key) => key.slice(0, key.lastIndexOf('.'))))
  const rows = new Map()
  const warnings = []
  for (const one of found) {
    if (keys.has(one.key)) rows.set(one.key, [...(rows.get(one.key) ?? []), one])
    else if (one.outcome === 'Failed' && types.has(one.type)) {
      warnings.push(`${one.name}: ${one.message}`)
    }
  }
  const failed = warnings.length > 0
  const results = []
  for (const [key, all] of rows) {
    const unknown = all.find((row) => !STATUS[row.outcome])
    if (unknown) {
      warnings.push(`${unknown.name}: ended as "${unknown.outcome}"`)
      continue
    }
    const of = (outcome) => all.filter((row) => row.outcome === outcome)
    const [bad, pending, skipped, good] = [
      of('Failed'),
      of('Inconclusive'),
      of('NotExecuted'),
      of('Passed'),
    ]
    const said = (list) =>
      list.map((row) => (all.length > 1 ? `${row.name}: ${row.message}` : row.message)).join('\n')
    if (bad.length > 0) results.push({ key, status: 'failed', detail: said(bad) })
    else if (pending.length > 0) results.push({ key, status: 'pending', detail: said(pending) })
    else if (good.length === 0) results.push({ key, status: 'skipped', detail: said(skipped) })
    else {
      const detail = skipped.length > 0 ? `${skipped.length} of ${all.length} rows skipped` : ''
      results.push({ key, status: 'passed', detail })
    }
  }
  return { results, failed, warnings }
}
