import assert from 'node:assert/strict'
import { test } from 'node:test'
import { answer, executions } from '../csharp-tests/results.mjs'

const row = (key, outcome, message = '', name = key) => ({
  key,
  type: key.slice(0, key.lastIndexOf('.')),
  name,
  outcome,
  message,
})

test('reads the class, method, outcome and message of each execution', () => {
  const trx = `<TestRun><Results>
    <UnitTestResult testId="1" testName="Cases(1,&quot;a&quot;)" outcome="Passed" />
    <UnitTestResult testId="2" testName="Bad" outcome="Failed"><Output><ErrorInfo>
      <Message>1 &lt; 2&#xD;</Message></ErrorInfo></Output></UnitTestResult>
  </Results><TestDefinitions>
    <UnitTest name="x" id="1"><TestMethod codeBase="a" className="N.T(5)" name="Cases(1,&quot;a&quot;)" /></UnitTest>
    <UnitTest name="y" id="2"><TestMethod codeBase="a" className="N.G\`1" name="Bad" /></UnitTest>
  </TestDefinitions></TestRun>`
  assert.deepEqual(
    executions(trx).map(({ key, outcome, message }) => [key, outcome, message]),
    [
      ['N.T.Cases', 'Passed', ''],
      ['N.G.Bad', 'Failed', '1 < 2\r'],
    ],
  )
})

test('a method with a failed row failed, and says which row', () => {
  const told = answer(['T.A'], [row('T.A', 'Passed', '', 'A(1)'), row('T.A', 'Failed', 'no', 'A(2)')])
  assert.deepEqual(told.results, [{ key: 'T.A', status: 'failed', detail: 'A(2): no' }])
  assert.equal(told.failed, false)
})

test('nothing without a known result is reported as passed', () => {
  const told = answer(['T.A', 'T.B', 'T.C'], [row('T.A', 'Aborted'), row('T.C', 'NotExecuted', 'later')])
  assert.deepEqual(told.results, [{ key: 'T.C', status: 'skipped', detail: 'later' }])
  assert.match(told.warnings[0], /Aborted/)
})

test('a failure of the same class that is not listed is told, and one of another class is not', () => {
  const told = answer(['T.A'], [row('T.A', 'Passed'), row('T.Other', 'Failed', 'x'), row('U.A', 'Failed')])
  assert.equal(told.failed, true)
  assert.deepEqual(told.warnings, ['T.Other: x'])
})
