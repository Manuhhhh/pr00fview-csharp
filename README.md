# C# for Pr00fview

Extensions that add C# and .NET to [Pr00fview](https://github.com/Manuhhhh/pr00fview): colors, icons,
commands, tests, a language server, a linter and a panel for projects and packages.

## Install

In Pr00fview, open **Extensions**, press **+**, choose **Install from GitHub…** and paste:

    https://github.com/Manuhhhh/pr00fview-csharp

Or from a terminal:

    pr00fview --install https://github.com/Manuhhhh/pr00fview-csharp

Then restart Pr00fview, switch on the extensions you want and press **Allow…** on those that run a
program. Installing from a link needs a Pr00fview later than 0.6.0; with an earlier one, clone this
repository and install each folder with `pr00fview --install <folder>`.

To install only one, use the link of its folder, such as
`https://github.com/Manuhhhh/pr00fview-csharp/tree/main/csharp-tests`.

## What it needs

| Tool | For |
| --- | --- |
| [.NET SDK](https://dotnet.microsoft.com/download) in `PATH`; tested with version 10 | Everything but colors and icons |
| [Node.js](https://nodejs.org) 20 or later, in `PATH` | Everything but colors, icons and commands |
| [Git](https://git-scm.com) | Installing from the link |
| [csharp-ls](https://github.com/razzmatazz/csharp-language-server) | The language server |

csharp-ls is not included. With the .NET 11 SDK:

    dotnet tool install --global csharp-ls

With the .NET 10 SDK, add `--version 0.28.0`, the last one made for it.

## What each folder adds

| Folder | Adds | Runs a program |
| --- | --- | --- |
| `csharp` | Colors for C# up to version 14, Razor, project files and XAML; icons; the commands **Run**, **Watch**, **Build**, **All tests**, **Check format** and **Fix format** | Only the command you press, in a terminal |
| `csharp-tests` | xUnit, NUnit and MSTest tests in the **Tests** panel, with their results | `dotnet test`, when you run them |
| `csharp-lsp` | Errors as you type, hover, completion, go to definition and rename | `csharp-ls`, while a `.cs` file is open |
| `csharp-format` | What `dotnet format` would change (layout, style and analyzers), without changing it | `dotnet format`, when you press **Lint** |
| `csharp-projects` | A **.NET** panel to build, run, test, restore and clean a solution, each of its projects or one alone, and to add, remove and check NuGet packages. Projects of .NET Framework in their old format need the panel of [pr00fview-dotnet](https://github.com/Manuhhhh/pr00fview-dotnet) | `dotnet`, when you press a button |

These programs run with your permissions and are not in a sandbox. Building a project can run code
of that project, so allow them only where you trust it.

## Limits

- The commands of `csharp` run in the folder opened in Pr00fview, which must hold the solution or
  project. For a project in a subfolder, use the **.NET** panel.
- Tests are found by reading the text: those a class inherits, or whose attribute has a name of its
  own that does not end in `Fact`, `Theory` or `TestMethod`, are not listed. Overloads share a name,
  so they get no result.
- A test with several rows has one result: it passes when every row that ran passed.
- Projects whose `global.json` chooses Microsoft.Testing.Platform are not supported yet.
- What you run from the panel cannot read from the keyboard. Use **Run**, in a terminal, for that.
- There is no debugger: Pr00fview has no way for an extension to add one.

## Development

    npm test

There are no dependencies. Each folder is installed by itself, so none can use files of another.

## License

[MIT](LICENSE)
