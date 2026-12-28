# The C# extensions

Four extensions, one per folder. Each is installed, switched on and allowed by itself. To install them,
see the [README](../README.md#install).

| Extension | Folder | Kind | Needs |
| --- | --- | --- | --- |
| C# colors, icons and commands | `csharp` | Data | .NET SDK, for the commands only |
| [dotnet format](#dotnet-format-csharp-format) | `csharp-format` | Linter | .NET SDK, Node.js 20 or later |
| [csharp-ls](#language-server-csharp-lsp) | `csharp-lsp` | Language server | .NET SDK, Node.js 20 or later, `csharp-ls` |
| [C# tests](#tests-csharp-tests) | `csharp-tests` | Tests | .NET SDK, Node.js 20 or later |

## Colors, icons and commands (`csharp`)

| Syntax | Files |
| --- | --- |
| C# | `.cs`, `.csx` |
| Razor | `.razor`, `.cshtml` |
| MSBuild and XAML | `.csproj`, `.props`, `.targets`, `.slnx`, `.nuspec`, `.resx`, `.xaml`, `.axaml` |

It also gives icons to C#, project, solution, Razor and XAML files.

Each command runs in a terminal, in the folder opened in Pr00fview:

| Command | Runs | Offered on |
| --- | --- | --- |
| Run | `dotnet run` | `.cs`, `.csproj`, `.razor`, `.cshtml` |
| Watch | `dotnet watch` | `.cs`, `.csproj`, `.razor`, `.cshtml` |
| This file alone | `dotnet run --file {file}` | `.cs` files that contain `#:` |
| Build | `dotnet build` | `.cs`, `.csproj`, `.sln`, `.slnx`, `.razor`, `.cshtml` |
| All tests | `dotnet test` | `.cs`, `.csproj`, `.sln`, `.slnx` |
| Watch (tests) | `dotnet watch test` | `.cs`, `.csproj`, `.sln`, `.slnx` |
| Check format | `dotnet format --verify-no-changes` | `.cs`, `.csproj`, `.sln`, `.slnx` |
| Fix format | `dotnet format` | `.cs`, `.csproj`, `.sln`, `.slnx` |

**Fix format** is the only one of these that rewrites your source files.

## dotnet format (`csharp-format`)

Press **Lint** on a `.cs` file to see what `dotnet format` would change. It does not change the file.

1. It takes the `.csproj` of the closest folder above the file.
2. If the project was never restored, it runs `dotnet restore`.
3. It runs three passes at once: `whitespace`, `style` and `analyzers`. The last two include
   informational messages.

Layout changes of one line are shown as one finding. At most 1000 findings are shown.

## Language server (`csharp-lsp`)

Errors as you type, hover, completion, go to definition and rename, while a `.cs` file is open.

The extension only starts [csharp-ls](https://github.com/razzmatazz/csharp-language-server), which you
install yourself:

    dotnet tool install --global csharp-ls                    # .NET 11 SDK
    dotnet tool install --global csharp-ls --version 0.28.0   # .NET 10 SDK

It looks for `csharp-ls` in `PATH` and in `~/.dotnet/tools`.

## Tests (`csharp-tests`)

Lists xUnit, NUnit and MSTest tests in the **Tests** panel and runs them with `dotnet test`.

- **Finding them:** it reads the text of each `.cs` file, without compiling. A method counts when its
  attribute is `Test`, `TestCase`, `TestCaseSource`, or ends in `TestMethod`, `Fact` or `Theory`.
- **Running them:** it runs the closest `.csproj` above the file, filtered to the classes of the tests
  you asked for, so other tests of those classes run too. A failure among them is reported as a warning.
- **Results:** a test with several rows fails when any row fails.

## Problems

| You see | What to do |
| --- | --- |
| `csharp-ls was not found` | Install it with the command above |
| `no .csproj in the folders above …` | Open a folder that holds the project of that file |
| `global.json chooses Microsoft.Testing.Platform` | That test platform is not supported yet |
| A test is missing from the panel | Its attribute does not match the names above, or the class inherits it |

The extensions run with your permissions, not in a sandbox. Building a project can run its code.
