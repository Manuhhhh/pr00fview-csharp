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

test('reads the packages of a project', () => {
  assert.deepEqual(packages(PROJECT), [
    { id: 'One', version: '1.2.3' },
    { id: 'Two', version: '4.0' },
    { id: 'Central', version: '' },
  ])
})

test('the panel lists the packages of the chosen project and drops old events', async (t) => {
  const root = folder(t, { 'A.slnx': '', 'src/A.csproj': PROJECT })
  const program = fileURLToPath(new URL('../csharp-projects/panel.mjs', import.meta.url))
  const child = spawn(process.execPath, [program], { cwd: root, stdio: ['pipe', 'pipe', 'inherit'] })
  t.after(() => child.kill())
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]()
  const next = async () => JSON.parse((await lines.next()).value)
  const tell = (message) => child.stdin.write(`${JSON.stringify(message)}\n`)
  const choose = { type: 'event', place: 'side', id: 'project', action: 'choose', value: 'src/A.csproj' }

  tell({ protocol: 1, type: 'open', workspace: root, language: 'en' })
  const first = await next()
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
  assert.equal(await new Promise((done) => child.on('exit', done)), 0)
})
