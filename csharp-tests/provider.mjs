#!/usr/bin/env node
// Lists the xUnit, NUnit and MSTest tests of the C# files, and runs those of one file with
// `dotnet test`. One request arrives on stdin and one answer leaves on stdout, both as JSON.
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative, resolve } from 'node:path'
import { answer, executions } from './results.mjs'
import { tests } from './scan.mjs'

function discover({ files }) {
  const declarations = files.flatMap(({ path, text }) =>
    tests(text).map(({ key, label, line }) => ({ path, key, label, line })),
  )
  return { declarations, warnings: [] }
}

/** The project of `file`: the one in the closest folder above it, inside the workspace. */
function projectOf(workspace, file) {
  for (let folder = dirname(file); ; folder = dirname(folder)) {
    const inside = !relative(workspace, folder).startsWith('..')
    if (!inside) return null
    const project = readdirSync(folder).find((name) => name.endsWith('.csproj'))
    if (project) return join(folder, project)
    if (folder === dirname(folder)) return null
  }
}

/** Whether `global.json` chose the other test platform, which takes other arguments. */
function otherPlatform(folder) {
  for (let at = folder; ; at = dirname(at)) {
    const file = join(at, 'global.json')
    if (existsSync(file)) return readFileSync(file, 'utf8').includes('Microsoft.Testing.Platform')
    if (at === dirname(at)) return false
  }
}

function dotnet(args, cwd) {
  const env = {
    ...process.env,
    DOTNET_CLI_UI_LANGUAGE: 'en',
    DOTNET_NOLOGO: '1',
    // What outlives the build would keep the output open.
    MSBUILDDISABLENODEREUSE: '1',
  }
  return new Promise((done) => {
    const child = spawn('dotnet', args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] })
    let said = ''
    const add = (part) => {
      said = (said + part).slice(-200_000)
    }
    child.stdout.setEncoding('utf8').on('data', add)
    child.stderr.setEncoding('utf8').on('data', add)
    child.on('error', (error) => done({ code: 1, said: `dotnet could not start: ${error.message}` }))
    child.on('close', (code) => done({ code, said }))
  })
}

/** The errors of a build, once each, or else the end of what was said. */
function reason(said) {
  const lines = said.split('\n').map((line) => line.trim()).filter(Boolean)
  const errors = [...new Set(lines.filter((line) => /\berror\b/i.test(line)))]
  return (errors.length > 0 ? errors.slice(0, 5) : lines.slice(-5)).join('\n') || 'no output'
}

async function run({ root, file, tests: asked }) {
  const workspace = process.cwd()
  const project = projectOf(workspace, resolve(workspace, root, file))
  if (!project) return { error: `no .csproj in the folders above ${file}` }
  if (otherPlatform(dirname(project))) {
    return { error: 'global.json chooses Microsoft.Testing.Platform, which is not supported yet' }
  }
  const types = [...new Set(asked.map((key) => key.slice(0, key.lastIndexOf('.'))))]
  const filter = types.map((type) => `FullyQualifiedName~${type}`).join('|')
  const folder = mkdtempSync(join(tmpdir(), 'pr00fview-csharp-'))
  try {
    const args = ['test', project, '--filter', filter, '--results-directory', folder]
    // A project for several frameworks writes one file for each.
    const { code, said } = await dotnet([...args, '--logger', 'trx;LogFilePrefix=run'], workspace)
    const files = readdirSync(folder).filter((name) => name.endsWith('.trx'))
    if (files.length === 0) return { error: reason(said) }
    const found = files.flatMap((name) => executions(readFileSync(join(folder, name), 'utf8')))
    const told = answer(asked, found)
    // It failed and no test says why: a crash, or a framework that did not build.
    if (code !== 0 && !found.some((one) => one.outcome === 'Failed')) {
      told.failed = true
      told.warnings.push(reason(said))
    }
    return told
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
}

const request = JSON.parse(readFileSync(0, 'utf8'))
const told = request.method === 'run' ? await run(request) : discover(request)
process.stdout.write(JSON.stringify({ protocol: 1, ...told }))
