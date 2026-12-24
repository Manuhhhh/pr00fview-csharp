// Finds the tests a C# file declares, without compiling it.

/** `text` with comments, strings and preprocessor lines blanked. Every line keeps its number. */
export function blank(text) {
  let out = ''
  let at = 0
  const hide = (to) => {
    out += text.slice(at, to).replace(/[^\n]/g, ' ')
    at = to
  }
  const past = (mark, from) => {
    const found = text.indexOf(mark, from)
    return found < 0 ? text.length : found + mark.length
  }
  while (at < text.length) {
    const rest = text.slice(at, at + 2)
    if (rest === '//') hide(endOfLine(text, at))
    else if (rest === '/*') hide(past('*/', at + 2))
    else if (text[at] === '#' && /(^|\n)[ \t]*$/.test(text.slice(Math.max(0, at - 200), at))) {
      hide(endOfLine(text, at))
    } else if (text[at] === "'") hide(character(text, at))
    else if (/["$@]/.test(text[at]) && string(text, at) > at) hide(string(text, at))
    else out += text[at++]
  }
  return out
}

function endOfLine(text, from) {
  const found = text.indexOf('\n', from)
  return found < 0 ? text.length : found
}

function character(text, from) {
  const found = /'(?:\\[^\n]|[^'\\\n])[^'\n]{0,8}'/y
  found.lastIndex = from
  return found.test(text) ? found.lastIndex : from + 1
}

/** Where the string that starts at `from` ends; `from` itself when none starts there. */
function string(text, from) {
  const opening = /([$@]*)("+)/y
  opening.lastIndex = from
  const found = opening.exec(text)
  if (!found) return from
  const [, prefix, quotes] = found
  if (quotes.length >= 3) {
    const end = text.indexOf(quotes, opening.lastIndex)
    return end < 0 ? text.length : end + quotes.length
  }
  const verbatim = prefix.includes('@')
  let at = from + prefix.length + 1
  while (at < text.length) {
    const char = text[at]
    if (char === '"') {
      if (!verbatim || text[at + 1] !== '"') return at + 1
      at += 2
    } else if (char === '\\' && !verbatim) at += 2
    else if (char === '\n' && !verbatim) return at
    else if (char === '{' && prefix.includes('$')) {
      at = text[at + 1] === '{' ? at + 2 : hole(text, at + 1)
    } else at += 1
  }
  return text.length
}

/** Past the `}` of an interpolation, which may hold strings of its own. */
function hole(text, from) {
  let depth = 1
  let at = from
  while (at < text.length && depth > 0) {
    const inner = string(text, at)
    if (inner > at) at = inner
    else {
      if (text[at] === "'") {
        at = character(text, at)
        continue
      }
      if (text[at] === '{') depth += 1
      if (text[at] === '}') depth -= 1
      at += 1
    }
  }
  return at
}

const NAME = '@?[\\p{L}_][\\p{L}\\p{N}_]*'
const TEST = /^(?:Test|TestCase|TestCaseSource|\w*TestMethod|\w*Fact|\w*Theory)(?:Attribute)?$/
const TOKEN = new RegExp(
  [
    `\\bnamespace\\s+(?<space>${NAME}(?:\\s*\\.\\s*${NAME})*)\\s*(?<scope>[;{])`,
    `\\b(?:class|struct|record(?:\\s+(?:class|struct))?)\\s+(?<type>${NAME})`,
    '(?<attribute>\\[)',
    `(?<method>${NAME})\\s*(?:<[^<>()]*>\\s*)?\\(`,
    '(?<mark>[{};])',
  ].join('|'),
  'gu',
)

/** The names of the attributes in the brackets that open at `from`, and where they close. */
function attributes(code, from) {
  const names = []
  let depth = 0
  let at = from
  for (; at < code.length; at += 1) {
    if ('[('.includes(code[at])) depth += 1
    if ('])'.includes(code[at])) depth -= 1
    if (depth === 0) break
    if (depth === 1 && '[,'.includes(code[at])) {
      const name = /^\s*(?:\w+\s*:\s*)?([\w.]+)/.exec(code.slice(at + 1, at + 200))
      if (name) names.push(name[1].split('.').at(-1))
    }
  }
  return { names, end: at + 1 }
}

/** The tests of a file: `Namespace.Class+Nested.Method`, as the test platform names them. */
export function tests(text) {
  if (!/Fact|Theory|Test/.test(text)) return []
  const code = blank(text)
  const found = []
  // One entry per open brace: the type or namespace it belongs to, if any.
  const open = []
  let fileSpace = ''
  let pending = null
  let marked = false
  let line = 1
  let counted = 0
  TOKEN.lastIndex = 0
  for (let token = TOKEN.exec(code); token; token = TOKEN.exec(code)) {
    const { space, scope, type, attribute, method, mark } = token.groups
    if (space) {
      const name = space.replace(/[\s@]/g, '')
      if (scope === '{') open.push({ space: name })
      else fileSpace = name
    } else if (type) {
      pending = { type: type.replace('@', '') }
      marked = false
    } else if (attribute) {
      const { names, end } = attributes(code, token.index)
      marked ||= names.some((name) => TEST.test(name))
      TOKEN.lastIndex = end
    } else if (method) {
      const types = open.filter((o) => o.type).map((o) => o.type)
      if (marked && types.length > 0 && open.at(-1).type) {
        const spaces = [fileSpace, ...open.filter((o) => o.space).map((o) => o.space)]
        const place = [...spaces.filter(Boolean), types.join('+')].join('.')
        const name = method.replace('@', '')
        line += code.slice(counted, token.index).split('\n').length - 1
        counted = token.index
        found.push({
          type: place,
          key: `${place}.${name}`,
          label: `${types.join('.')}.${name}`,
          line,
        })
      }
      marked = false
    } else if (mark === '{') {
      open.push(pending ?? {})
      pending = null
    } else {
      if (mark === '}') open.pop()
      // `record Point(int X);` has no braces.
      pending = null
      marked = false
    }
  }
  return found
}
