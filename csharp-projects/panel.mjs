#!/usr/bin/env node
// The .NET panel: builds, runs and tests the chosen solution or project, and manages the NuGet
// packages of a project. Each message is one line of JSON; logs go to stderr.
import { spawn, spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { packagesOf, projects } from './projects.mjs'

const KEPT = 100_000
const windows = process.platform === 'win32'

const state = {
  workspace: process.cwd(),
  spanish: false,
  all: [],
  chosen: '',
  /** What runs or ran last: its title, output, process and how it ended. */
  job: null,
  /** Changes with each added package, so that its field empties. */
  added: 0,
  showing: false,
}
const revision = { side: 0, main: 0 }

const send = (message) => process.stdout.write(`${JSON.stringify(message)}\n`)
const tr = (es, en) => (state.spanish ? es : en)
const isProject = () => state.chosen.endsWith('.csproj')
const running = () => Boolean(state.job?.child)

function render(place, view) {
  revision[place] += 1
  send({ type: 'render', place, revision: revision[place], ...view })
}

function status() {
  const { job } = state
  if (!job) return []
  if (job.child) return [{ kind: 'text', text: `${job.title}…`, tone: 'muted' }]
  if (job.stopped) return [{ kind: 'text', text: `${job.title}: ${tr('detenido', 'stopped')}`, tone: 'muted' }]
  const good = job.code === 0
  const ended = good ? tr('terminó bien', 'succeeded') : tr('falló', 'failed')
  return [{ kind: 'text', text: `${job.title}: ${ended}`, tone: good ? 'good' : 'bad' }]
}

function side() {
  const title = '.NET'
  const refresh = { id: 'refresh', label: tr('Buscar proyectos', 'Find projects'), icon: 'refresh' }
  if (state.all.length === 0) {
    const text = tr('No hay soluciones ni proyectos de C# acá.', 'No C# solutions or projects here.')
    return render('side', {
      title,
      actions: [refresh],
      blocks: [{ kind: 'center', blocks: [{ kind: 'text', text, tone: 'muted' }] }],
    })
  }
  const idle = !running()
  const button = (id, label, more = {}) => ({ kind: 'button', id, label, enabled: idle, ...more })
  const blocks = [
    {
      kind: 'select',
      id: 'project',
      label: tr('Solución o proyecto', 'Solution or project'),
      options: state.all.map((path) => ({ value: path, label: path })),
      value: state.chosen,
    },
    {
      kind: 'row',
      blocks: [
        button('build', tr('Compilar', 'Build'), { primary: true }),
        button('run', tr('Ejecutar', 'Run'), { enabled: idle && isProject() }),
        button('test', tr('Probar', 'Test')),
      ],
    },
    {
      kind: 'row',
      blocks: [button('restore', tr('Restaurar', 'Restore')), button('clean', tr('Limpiar', 'Clean'))],
    },
    ...status(),
  ]
  if (state.job) {
    const row = [{ kind: 'button', id: 'output', label: tr('Ver salida', 'Show output') }]
    if (!idle) row.push({ kind: 'button', id: 'stop', label: tr('Detener', 'Stop') })
    blocks.push({ kind: 'row', blocks: row })
  }
  if (isProject()) blocks.push(...packageBlocks(idle))
  render('side', { title, actions: [refresh], blocks })
}

function packageBlocks(idle) {
  const found = packagesOf(join(state.workspace, state.chosen))
  const field = `package-${state.added}`
  return [
    { kind: 'heading', text: tr('Paquetes NuGet', 'NuGet packages') },
    {
      kind: 'input',
      id: field,
      label: tr('Agregar paquete', 'Add package'),
      placeholder: tr('Nombre, o Nombre@versión', 'Name, or Name@version'),
    },
    {
      kind: 'row',
      blocks: [
        { kind: 'button', id: 'add', label: tr('Agregar', 'Add'), enabled: idle },
        {
          kind: 'button',
          id: 'outdated',
          label: tr('Ver desactualizados', 'Show outdated'),
          enabled: idle,
        },
      ],
    },
    {
      kind: 'list',
      id: 'packages',
      items: found.map(({ id, version }) => ({
        id,
        label: id,
        detail: version,
        actions: [
          {
            id: `remove-${id}`,
            label: tr('Quitar', 'Remove'),
            icon: 'trash',
            enabled: idle,
            confirm: tr(`¿Quitar ${id} de ${state.chosen}?`, `Remove ${id} from ${state.chosen}?`),
          },
        ],
      })),
    },
  ]
}

function main() {
  const { job } = state
  if (!job || !state.showing) return
  const text = job.output.trim() || tr('Todavía no hay salida.', 'No output yet.')
  render('main', { title: job.title, blocks: [...status(), { kind: 'text', text, code: true }] })
}

// Output comes in many small parts; it is drawn a few times per second.
let waiting = null
function drawOutput() {
  waiting ??= setTimeout(() => {
    waiting = null
    main()
  }, 200)
}

/** Ends a command with everything it started: `dotnet run` leaves the app in a child. */
function kill(child) {
  if (windows) spawnSync('taskkill', ['/pid', String(child.pid), '/t', '/f'])
  else {
    try {
      process.kill(-child.pid, 'SIGTERM')
    } catch {
      // It had already ended.
    }
  }
}

function start(title, args) {
  if (running()) return
  const env = {
    ...process.env,
    DOTNET_CLI_UI_LANGUAGE: tr('es', 'en'),
    DOTNET_NOLOGO: '1',
    MSBUILDDISABLENODEREUSE: '1',
    MSBUILDTERMINALLOGGER: 'off',
  }
  const options = { cwd: state.workspace, env, stdio: ['ignore', 'pipe', 'pipe'], detached: !windows }
  const child = spawn('dotnet', args, options)
  const job = { title, child, output: `$ dotnet ${args.join(' ')}\n`, code: null, stopped: false }
  state.job = job
  state.showing = true
  const add = (part) => {
    job.output = (job.output + part).slice(-KEPT)
    drawOutput()
  }
  child.stdout.setEncoding('utf8').on('data', add)
  child.stderr.setEncoding('utf8').on('data', add)
  const end = (code) => {
    if (!job.child) return
    job.child = null
    job.code = code
    side()
    main()
  }
  child.on('error', (error) => {
    job.output += `${error.message}\n`
    end(1)
  })
  child.on('close', end)
  side()
  main()
}

/** `Name` or `Name@version`; `null` when it is anything else, such as an option. */
function wanted(text) {
  const found = /^([A-Za-z0-9_][\w.-]*)(?:@([0-9][\w.+-]*))?$/.exec(text.trim())
  return found && { id: found[1], version: found[2] }
}

function find() {
  state.all = projects(state.workspace)
  if (!state.all.includes(state.chosen)) state.chosen = state.all[0] ?? ''
}

function addPackage(fields) {
  const asked = wanted(fields[`package-${state.added}`] ?? '')
  if (!asked) {
    return send({ type: 'notice', text: tr('Escribí Nombre o Nombre@versión.', 'Write Name or Name@version.') })
  }
  state.added += 1
  const version = asked.version ? ['--version', asked.version] : []
  start(`${tr('Agregar', 'Add')} ${asked.id}`, ['add', state.chosen, 'package', asked.id, ...version])
}

function on({ place, id, action, value, fields = {} }) {
  if (place === 'main') {
    if (action === 'close') state.showing = false
    return
  }
  const { chosen } = state
  if (action === 'choose' && id === 'project') {
    if (state.all.includes(value)) state.chosen = value
    return side()
  }
  if (action === 'submit' && id.startsWith('package-')) return running() ? undefined : addPackage(fields)
  if (action !== 'press') return
  if (id.startsWith('remove-')) {
    const name = id.slice('remove-'.length)
    return start(`${tr('Quitar', 'Remove')} ${name}`, ['remove', chosen, 'package', name])
  }
  switch (id) {
    case 'refresh':
      find()
      return side()
    case 'build':
      return start(tr('Compilar', 'Build'), ['build', chosen])
    case 'run':
      return start(tr('Ejecutar', 'Run'), ['run', '--project', chosen])
    case 'test':
      return start(tr('Probar', 'Test'), ['test', chosen])
    case 'restore':
      return start(tr('Restaurar', 'Restore'), ['restore', chosen])
    case 'clean':
      return start(tr('Limpiar', 'Clean'), ['clean', chosen])
    case 'outdated':
      return start(tr('Desactualizados', 'Outdated'), ['list', chosen, 'package', '--outdated'])
    case 'add':
      return addPackage(fields)
    case 'output':
      state.showing = true
      return main()
    case 'stop':
      if (running()) {
        state.job.stopped = true
        kill(state.job.child)
      }
  }
}

function leave() {
  if (running()) kill(state.job.child)
  process.exit(0)
}
process.on('SIGTERM', leave)
process.on('SIGINT', leave)

createInterface({ input: process.stdin })
  .on('line', (line) => {
    const message = JSON.parse(line)
    if (message.type === 'open') {
      state.workspace = message.workspace
      state.spanish = message.language === 'es'
      find()
      side()
    } else if (message.type === 'event') {
      // An event about a view that is no longer there says nothing about this one.
      const closing = message.action === 'close'
      if (closing || message.revision === revision[message.place]) on(message)
    }
  })
  .on('close', leave)
