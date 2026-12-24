#!/usr/bin/env node
// Reports what `dotnet format` would change in one file: layout, code style and analyzers.
// It never writes to the file.
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative, resolve } from 'node:path'
import { findings } from './findings.mjs'

function dotnet(args) {
  const env = {
    ...process.env,
    DOTNET_CLI_UI_LANGUAGE: 'en',
    DOTNET_NOLOGO: '1',
    MSBUILDDISABLENODEREUSE: '1',
  }
  return new Promise((done) => {
    const child = spawn('dotnet', args, { env, stdio: ['ignore', 'pipe', 'pipe'] })
    let said = ''
    const add = (part) => {
      said = (said + part).slice(-20_000)
    }
    child.stdout.setEncoding('utf8').on('data', add)
    child.stderr.setEncoding('utf8').on('data', add)
    child.on('error', (error) => done({ code: -1, said: `dotnet could not start: ${error.message}` }))
    child.on('close', (code) => done({ code, said }))
  })
}

function projectOf(workspace, file) {
  for (let folder = dirname(file); !relative(workspace, folder).startsWith('..'); ) {
    const project = readdirSync(folder).find((name) => name.endsWith('.csproj'))
    if (project) return join(folder, project)
    if (folder === dirname(folder)) return null
    folder = dirname(folder)
  }
  return null
}

async function lint({ file }) {
  const workspace = process.cwd()
  const full = resolve(workspace, file)
  const project = projectOf(workspace, full)
  if (!project) return { error: `no .csproj in the folders above ${file}` }
  if (!existsSync(join(dirname(project), 'obj', 'project.assets.json'))) {
    const { code, said } = await dotnet(['restore', project])
    if (code !== 0) return { error: said.trim().slice(-500) }
  }
  const folder = mkdtempSync(join(tmpdir(), 'pr00fview-csharp-'))
  try {
    // Apart, because each pass counts its lines after what the one before would change.
    const passes = ['whitespace', 'style', 'analyzers'].map(async (pass) => {
      const report = join(folder, pass)
      const severity = pass === 'whitespace' ? [] : ['--severity', 'info']
      const { code, said } = await dotnet([
        ...['format', pass, project, '--no-restore', '--verify-no-changes'],
        ...['--include', relative(workspace, full), '--report', report, ...severity],
      ])
      const written = join(report, 'format-report.json')
      // 2 is how it says that there is something to change.
      if (![0, 2].includes(code) || !existsSync(written)) {
        throw new Error(`dotnet format ${pass}: ${said.trim().slice(-500)}`)
      }
      return JSON.parse(readFileSync(written, 'utf8'))
    })
    const reports = await Promise.allSettled(passes)
    const broken = reports.find((report) => report.status === 'rejected')
    if (broken) return { error: broken.reason.message }
    return { diagnostics: findings(reports.flatMap((report) => report.value), full) }
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
}

const told = await lint(JSON.parse(readFileSync(0, 'utf8')))
process.stdout.write(JSON.stringify({ protocol: 1, ...told }))
