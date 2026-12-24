// The solutions, projects and packages of a folder, read from their files.
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const SKIPPED = new Set(['bin', 'obj', 'node_modules', 'packages', 'artifacts'])
const DEPTH = 8
const MOST = 500

/** Paths of the solutions and projects below `root`, with `/`, solutions first. */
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
  return found.sort((a, b) => isProject(a) - isProject(b) || a.localeCompare(b))
}

/** The packages a project file names, with their version when it is written there. */
export function packages(text) {
  const found = []
  const clean = text.replace(/<!--[\s\S]*?-->/g, '')
  const references = /<PackageReference\s([^>]*?)(?:\/>|>([\s\S]*?)<\/PackageReference>)/g
  for (const [, tag, body = ''] of clean.matchAll(references)) {
    const id = /\bInclude="([^"]+)"/.exec(tag)?.[1]
    const version = /\bVersion="([^"]+)"/.exec(tag) ?? /<Version>([^<]+)</.exec(body)
    if (id) found.push({ id, version: version?.[1] ?? '' })
  }
  return found
}

export function packagesOf(file) {
  try {
    return packages(readFileSync(file, 'utf8'))
  } catch {
    return []
  }
}
