// The solutions, projects and packages of a folder, read from their files.
import { readFileSync, readdirSync } from 'node:fs'
import { basename, join, posix } from 'node:path'

const SKIPPED = new Set(['bin', 'obj', 'node_modules', 'packages', 'artifacts'])
const DEPTH = 8
const MOST = 500

/** Paths of the solutions and projects below `root`, with `/`, solutions first and, among them, those
 * closest to `root`. */
export function projects(root) {
  const found = []
  const visit = (folder, depth) => {
    let entries
    try {
      entries = readdirSync(join(root, folder), { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      if (found.length >= MOST) return
      const path = folder ? `${folder}/${entry.name}` : entry.name
      if (entry.isFile() && /\.(?:slnx?|csproj)$/.test(entry.name)) found.push(path)
      else if (entry.isDirectory() && depth < DEPTH) {
        if (!SKIPPED.has(entry.name) && !entry.name.startsWith('.')) visit(path, depth + 1)
      }
    }
  }
  visit('', 0)
  const isProject = (path) => path.endsWith('.csproj')
  const deep = (path) => path.split('/').length
  return found.sort((a, b) => isProject(a) - isProject(b) || deep(a) - deep(b) || a.localeCompare(b))
}

const uncommented = (text) => text.replace(/<!--[\s\S]*?-->/g, '')
const read = (file) => {
  try {
    return readFileSync(file, 'utf8')
  } catch {
    return ''
  }
}

/** The C# projects of a solution, in the order of their names; of a project, only itself. */
export function projectsOf(root, path) {
  if (path.endsWith('.csproj')) return [path]
  const named = uncommented(read(join(root, path))).matchAll(/"([^"\r\n]+\.csproj)"/g)
  const from = posix.dirname(path)
  const all = new Set([...named].map(([, to]) => posix.join(from, to.replace(/\\/g, '/'))))
  return [...all].sort((a, b) => basename(a).localeCompare(basename(b)))
}

/** What a project is. `classic` is one of .NET Framework in its old format, which `dotnet` alone
 * cannot build. */
export function about(root, path) {
  const text = uncommented(read(join(root, path)))
  const sdk = /<Project\s[^>]*?\bSdk="([^"]+)"/.exec(text)?.[1] ?? /<(?:Sdk\s[^>]*?Name|Import\s[^>]*?Sdk)="([^"]+)"/.exec(text)?.[1]
  return {
    path,
    name: basename(path, '.csproj'),
    missing: text === '',
    classic: text !== '' && sdk === undefined,
    web: /^Microsoft\.NET\.Sdk\.(?:Web|BlazorWebAssembly)\b/.test(sdk ?? ''),
    runs: /^Microsoft\.NET\.Sdk\.(?:Web|BlazorWebAssembly|Worker)\b/.test(sdk ?? '') || /<OutputType>\s*(?:win)?exe\s*</i.test(text),
    tests: /Include="(?:Microsoft\.NET\.Test\.Sdk|MSTest|xunit(?:\.v3)?|NUnit)"|\bMSTest\.Sdk\b|<IsTestProject>\s*true/i.test(text),
  }
}

/** The packages a project file names, with their version when it is written there. */
export function packages(text) {
  const found = []
  const clean = uncommented(text)
  const references = /<PackageReference\s([^>]*?)(?:\/>|>([\s\S]*?)<\/PackageReference>)/g
  for (const [, tag, body = ''] of clean.matchAll(references)) {
    const id = /\bInclude="([^"]+)"/.exec(tag)?.[1]
    const version = /\bVersion="([^"]+)"/.exec(tag) ?? /<Version>([^<]+)</.exec(body)
    if (id) found.push({ id, version: version?.[1] ?? '' })
  }
  return found
}

export function packagesOf(file) {
  return packages(read(file))
}
