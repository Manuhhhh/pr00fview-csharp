#!/usr/bin/env node
// The .NET panel: builds, runs and tests the chosen solution or project, and manages the NuGet
// packages of a project. Each message is one line of JSON; logs go to stderr.
import { spawn, spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { about, packagesOf, projects, projectsOf } from './projects.mjs'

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
  if (state.all.length === 0) {
    const text = tr('No hay soluciones ni proyectos de C# acá.', 'No C# solutions or projects here.')
    return render('side', { title, blocks: [{ kind: 'center', blocks: [{ kind: 'text', text, tone: 'muted' }] }] })
  }
  const idle = !running()
  const inside = projectsOf(state.workspace, state.chosen).map((path) => about(state.workspace, path))
  const classic = inside.some((one) => one.classic)
  const able = idle && !classic
  const button = (id, label, more = {}) => ({ kind: 'button', id, label, enabled: able, ...more })
  const row = (layout, blocks) => ({ kind: 'row', layout, blocks })
  // What runs takes the place of what would start: only one thing goes at a time.
  const starts = isProject() && inside[0].runs
  const first = idle
    ? button('run', tr('Ejecutar', 'Run'), { icon: 'play', primary: true })
    : { kind: 'button', id: 'stop', label: tr('Detener', 'Stop'), icon: 'close', primary: true }
  const blocks = [
    {
      kind: 'select',
      id: 'project',
      label: '',
      options: state.all.map((path) => ({ value: path, label: path })),
      value: state.chosen,
    },
    row('fill', [
      ...(starts || !idle ? [first] : []),
      button('build', tr('Compilar', 'Build'), { primary: idle && !starts }),
      button('test', tr('Probar', 'Test')),
    ]),
    row('quiet', [button('restore', tr('Restaurar', 'Restore')), button('clean', tr('Limpiar', 'Clean'))]),
  ]
  if (classic) {
    const text = tr(
      'Tiene proyectos de .NET Framework en su formato viejo. Usá el panel de la extensión .NET solution (pr00fview-dotnet).',
      'It has projects of .NET Framework in their old format. Use the panel of the extension .NET solution (pr00fview-dotnet).',
    )
    blocks.push({ kind: 'text', text, tone: 'muted' })
  }
  if (state.job) {
    blocks.push(row('quiet', [...status(), { kind: 'button', id: 'output', label: tr('Salida', 'Output') }]))
  }
  if (isProject()) blocks.push(...(classic ? [] : packageBlocks(idle)))
  else if (inside.length) {
    blocks.push(
      { kind: 'heading', text: tr('Proyectos', 'Projects') },
      { kind: 'list', id: 'projects', items: inside.map((one) => projectItem(one, idle)) },
    )
  }
  render('side', { title, blocks })
}

/** A project of the chosen solution, with what can be done with it alone. */
function projectItem({ path, name, missing, classic, web, runs, tests }, idle) {
  const act = (kind, label, icon) => ({ id: `${kind}:${path}`, label, icon, enabled: idle })
  return {
    id: path,
    label: name,
    detail: missing ? tr('no se encontró', 'not found') : classic ? '.NET Framework' : '',
    dim: missing || classic,
    icon: tests ? 'check' : web ? 'server' : runs ? 'console' : 'file',
    actions:
      missing || classic
        ? []
        : [
            act('build', tr('Compilar', 'Build'), 'check'),
            ...(runs && !tests ? [act('run', tr('Ejecutar', 'Run'), 'play')] : []),
            ...(tests ? [act('test', tr('Probar', 'Test'), 'play')] : []),
          ],
  }
}

function packageBlocks(idle) {
  const found = packagesOf(join(state.workspace, state.chosen))
  const button = (id, label) => ({ kind: 'button', id, label, enabled: idle })
  const items = found.map(({ id, version }) => ({
    id,
    label: id,
    detail: version,
    icon: 'database',
    actions: [
      {
        id: `remove-${id}`,
        label: tr('Quitar', 'Remove'),
        icon: 'trash',
        enabled: idle,
        confirm: tr(`¿Quitar ${id} de ${state.chosen}?`, `Remove ${id} from ${state.chosen}?`),
      },
    ],
  }))
  return [
    { kind: 'heading', text: tr('Paquetes NuGet', 'NuGet packages') },
    items.length ? { kind: 'list', id: 'packages', items } : { kind: 'text', text: tr('Ninguno todavía.', 'None yet.'), tone: 'muted' },
    {
      kind: 'input',
      id: `package-${state.added}`,
      label: tr('Agregar paquete', 'Add package'),
      placeholder: tr('Nombre, o Nombre@versión', 'Name, or Name@version'),
    },
    { kind: 'row', layout: 'quiet', blocks: [button('add', tr('Agregar', 'Add')), ...(items.length ? [button('outdated', tr('Ver desactualizados', 'Show outdated'))] : [])] },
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
    find()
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

function on({ place, id, action, value, item: chosenItem, fields = {} }) {
  if (place === 'main') {
    if (action === 'close') state.showing = false
    return
  }
  const { chosen } = state
  if (action === 'choose' && id === 'project') {
    if (state.all.includes(value)) state.chosen = value
    return side()
  }
  if (action === 'item' && id === 'projects') {
    if (state.all.includes(chosenItem)) state.chosen = chosenItem
    return side()
  }
  if (action === 'submit' && id.startsWith('package-')) return running() ? undefined : addPackage(fields)
  if (action !== 'press') return
  if (id.startsWith('remove-')) {
    const name = id.slice('remove-'.length)
    return start(`${tr('Quitar', 'Remove')} ${name}`, ['remove', chosen, 'package', name])
  }
  // `build` is about what is chosen and `build:path` about a project of the solution.
  const [, what, path = chosen] = /^(build|run|test)(?::(.+))?$/.exec(id) ?? []
  if (what) {
    if (path !== chosen && !projectsOf(state.workspace, chosen).includes(path)) return
    const label = { build: tr('Compilar', 'Build'), run: tr('Ejecutar', 'Run'), test: tr('Probar', 'Test') }[what]
    return start(path === chosen ? label : `${label} ${about(state.workspace, path).name}`, what === 'run' ? ['run', '--project', path] : [what, path])
  }
  switch (id) {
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
