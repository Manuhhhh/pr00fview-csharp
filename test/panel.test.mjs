import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { createInterface } from 'node:readline'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { packages, projects } from '../csharp-projects/projects.mjs'

function folder(t, files) {
  const root = mkdtempSync(join(tmpdir(), 'pr00fview-csharp-test-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), text)
  }
  return root
}

const PROJECT = `<Project><ItemGroup>
  <!-- <PackageReference Include="Old" Version="1" /> -->
  <PackageReference Include="One" Version="1.2.3" />
  <PackageReference Include="Two"><Version>4.0</Version></PackageReference>
  <PackageReference Include="Central" />
</ItemGroup></Project>`

test('finds solutions first and skips what a build leaves', (t) => {
  const root = folder(t, { 'src/A/A.csproj': '', 'Z.slnx': '', 'src/A/obj/B.csproj': '', '.x/C.csproj': '' })
  assert.deepEqual(projects(root), ['Z.slnx', 'src/A/A.csproj'])
})

test('the solution closest to the folder comes before those inside it', (t) => {
  assert.deepEqual(projects(folder(t, { 'old/A.sln': '', 'Z.slnx': '' })), ['Z.slnx', 'old/A.sln'])
})

test('reads the packages of a project', () => {
  assert.deepEqual(packages(PROJECT), [
    { id: 'One', version: '1.2.3' },
    { id: 'Two', version: '4.0' },
    { id: 'Central', version: '' },
  ])
})

/** Starts the panel on `files`; `next` gives what it says and `tell` answers. */
async function opened(t, files) {
  // Ended before its folder is removed: Windows keeps the one where a program runs.
  t.after(async () => {
    child.kill()
    await ended
  })
  const root = folder(t, files)
  const program = fileURLToPath(new URL('../csharp-projects/panel.mjs', import.meta.url))
  const child = spawn(process.execPath, [program], { cwd: root, stdio: ['pipe', 'pipe', 'inherit'] })
  const ended = new Promise((done) => child.on('exit', done))
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]()
  const next = async () => JSON.parse((await lines.next()).value)
  const tell = (message) => child.stdin.write(`${JSON.stringify(message)}\n`)
  tell({ protocol: 1, type: 'open', workspace: root, language: 'en' })
  return { child, ended, next, tell, first: await next() }
}
const inRows = (view, layout) => view.blocks.find((block) => block.layout === layout).blocks
const APP = '<Project Sdk="Microsoft.NET.Sdk"><PropertyGroup><OutputType>Exe</OutputType></PropertyGroup></Project>'
const LIB = '<Project Sdk="Microsoft.NET.Sdk" />'
const TESTS = '<Project Sdk="Microsoft.NET.Sdk"><ItemGroup><PackageReference Include="xunit" Version="2" /></ItemGroup></Project>'

test('a solution shows its projects, each with what it can do', async (t) => {
  const { first, next, tell } = await opened(t, {
    'S.sln': 'Project("{1}") = "Tests", "t\\Tests.csproj", "{2}"\nProject("{1}") = "App", "a\\App.csproj", "{3}"\nProject("{1}") = "Gone", "Gone.csproj", "{4}"\n',
    'a/App.csproj': APP,
    't/Tests.csproj': TESTS,
  })
  assert.deepEqual(inRows(first, 'fill').map(({ id, primary }) => [id, Boolean(primary)]), [['build', true], ['test', false]])
  const { items } = first.blocks.find(({ id }) => id === 'projects')
  assert.deepEqual(items.map(({ label, actions }) => [label, ...actions.map(({ id }) => id.split(':')[0])]), [['App', 'build', 'run'], ['Gone'], ['Tests', 'build', 'test']])

  tell({ type: 'event', place: 'side', id: 'projects', action: 'item', item: 'a/App.csproj', revision: first.revision })
  const app = await next()
  assert.equal(app.blocks[0].value, 'a/App.csproj')
  assert.deepEqual(inRows(app, 'fill').map(({ id, primary }) => [id, Boolean(primary)]), [['run', true], ['build', false], ['test', false]])
})

test('a library offers nothing to run', async (t) => {
  const { first } = await opened(t, { 'L.csproj': LIB })
  assert.deepEqual(inRows(first, 'fill').map(({ id }) => id), ['build', 'test'])
})

test('projects of .NET Framework say where they can be built, and are not tried', async (t) => {
  const { first } = await opened(t, {
    'S.slnx': '<Solution><Project Path="O.csproj" /></Solution>',
    'O.csproj': '<Project ToolsVersion="15.0" />',
  })
  assert.ok(inRows(first, 'fill').every(({ enabled }) => !enabled))
  assert.match(JSON.stringify(first.blocks), /pr00fview-dotnet/)
})

test('the panel lists the packages of the chosen project and drops old events', async (t) => {
  const { child, ended, first, next, tell } = await opened(t, { 'A.slnx': '', 'src/A.csproj': PROJECT.replace('<Project>', '<Project Sdk="Microsoft.NET.Sdk">') })
  const choose = { type: 'event', place: 'side', id: 'project', action: 'choose', value: 'src/A.csproj' }
  assert.equal(first.blocks[0].value, 'A.slnx')
  assert.ok(!first.blocks.some((block) => block.id === 'packages'))

  tell({ ...choose, revision: first.revision - 1 })
  tell({ ...choose, revision: first.revision })
  const second = await next()
  assert.equal(second.revision, first.revision + 1)
  const list = second.blocks.find((block) => block.id === 'packages')
  assert.deepEqual(list.items.map((item) => item.label), ['One', 'Two', 'Central'])

  // Anything that could read as an option never reaches dotnet.
  const fields = { 'package-0': '--source=https://example.org' }
  tell({ type: 'event', place: 'side', id: 'add', action: 'press', revision: second.revision, fields })
  assert.equal((await next()).type, 'notice')
  child.stdin.end()
  assert.equal(await ended, 0)
})
