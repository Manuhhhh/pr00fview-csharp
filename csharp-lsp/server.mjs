#!/usr/bin/env node
// Starts csharp-ls, which speaks LSP over this program's own stdin and stdout.
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { delimiter, join } from 'node:path'

const file = process.platform === 'win32' ? 'csharp-ls.exe' : 'csharp-ls'
// The folder of global tools is often missing from the PATH of an app opened from the desktop.
const folders = [...(process.env.PATH ?? '').split(delimiter), join(homedir(), '.dotnet', 'tools')]
const server = folders.filter(Boolean).map((folder) => join(folder, file)).find(existsSync)

if (!server) {
  console.error(
    'csharp-ls was not found. Install it with "dotnet tool install --global csharp-ls" ' +
      '(.NET 11) or add "--version 0.28.0" (.NET 10).',
  )
  process.exit(1)
}

const child = spawn(server, process.argv.slice(2), { stdio: 'inherit' })
for (const signal of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(signal, () => child.kill(signal))
child.on('error', (error) => {
  console.error(`csharp-ls could not start: ${error.message}`)
  process.exit(1)
})
child.on('exit', (code) => process.exit(code ?? 1))
