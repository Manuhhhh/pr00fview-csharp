import assert from 'node:assert/strict'
import { test } from 'node:test'
import { blank, tests } from '../csharp-tests/scan.mjs'

const keys = (text) => tests(text).map((found) => found.key)

test('lists xUnit, NUnit and MSTest tests by the name the platform gives them', () => {
  const found = tests(`using Xunit;
namespace A.B;

public class First
{
    [Fact]
    public async Task One() { await Go(); }

    [Theory, InlineData(1)]
    [InlineData(2)]
    public void Two<T>(int x) { }

    [Xunit.FactAttribute(Skip = "x")] void Three() { }
}

[TestClass]
public sealed class Second(int x) : Base(x)
{
    [TestInitialize] public void Before() { }
    [TestMethod] public void Four() { }
    [Test] public void Five() { }
    [TestCase(1, new[] { 1 })] public void Six(int x, int[] y) { }
}`)
  assert.deepEqual(
    found.map(({ key, line }) => [key, line]),
    [
      ['A.B.First.One', 7],
      ['A.B.First.Two', 11],
      ['A.B.First.Three', 13],
      ['A.B.Second.Four', 20],
      ['A.B.Second.Five', 21],
      ['A.B.Second.Six', 22],
    ],
  )
})

test('names nested classes and namespaces as the platform does', () => {
  const text = `namespace A { namespace B { class C {
    class D { [Fact] void X() { } }
    record Point(int X);
    [Fact] void Y() { if (true) { } }
  } } }
  class Alone { [Fact] void Z() { } }`
  assert.deepEqual(keys(text), ['A.B.C+D.X', 'A.B.C.Y', 'Alone.Z'])
})

test('what is in a comment, a string or a directive is not a test', () => {
  const text = `class C {
    // [Fact] void A() { }
    /* [Fact] void B() { } } */
    #region don't "stop
    string s = "} [Fact] void C()"; string v = @"} "" \\"; char c = '}';
    string i = $"{(x ? "}" : "{")} }}"; string r = """ } " [Fact] void D() """;
    #endregion
    [Fact] void Real() { }
  }`
  assert.deepEqual(keys(text), ['C.Real'])
})

test('blanking keeps every line in its place', () => {
  const text = 'a /* x\ny */ b\n"q" c'
  const out = blank(text)
  assert.equal(out.length, text.length)
  assert.equal(out, 'a     \n     b\n    c')
})

test('an unfinished file does not hang or fail', () => {
  for (const text of ['class C { [Fact', 'class C { [Fact] void "', '[Test] $"{', "'", '/* Test']) {
    assert.deepEqual(keys(text), [])
  }
})
