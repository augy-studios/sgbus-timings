# sgbus on winget

How `winget install UwuApps.SGBus` and `winget upgrade UwuApps.SGBus` get sgbus.exe, the
command line for Windows (`../README.md`), and what to do each release so the upgrade finds the
new version.

winget doesn't download from this repository by itself. It reads a package's **manifests** from
Microsoft's community repository, [microsoft/winget-pkgs](https://github.com/microsoft/winget-pkgs),
where each version is a folder of three YAML files that say where its `.exe` is and what its
SHA-256 is. So every release needs a pull request there with the new version's manifests.
Once Microsoft's checks pass and it's merged (usually within a day or two), `winget upgrade`
offers it.

| | |
| --- | --- |
| Identifier | `UwuApps.SGBus` (permanent: it can't change once the first version is merged) |
| Installer type | `portable`: winget puts `sgbus.exe` in `%LOCALAPPDATA%\Microsoft\WinGet\Packages\` and makes `sgbus` a command |
| File | `sgbus.exe` on the GitHub release, `https://github.com/augy-studios/sgbus-timings/releases/download/android-v<version>/sgbus.exe` |
| Manifests | `release/<version>/winget/`, made by `cli/build-exe.mjs`, and on the Actions run as `sg-bus-timings-cli` |
| In winget-pkgs | `manifests/u/UwuApps/SGBus/<version>/` |

`sgbus update` knows when it was installed by winget (it runs from under
`Microsoft\WinGet\`) and says to run `winget upgrade UwuApps.SGBus` instead of replacing itself.

## Each release

The release has to be published, with `sgbus.exe` on it, before the manifests go to winget:
Microsoft's checks download it and compare its SHA-256.

1. Publish the release as `release/README.md` says. The **Build desktop apps** workflow builds
   `sgbus.exe` (`node cli/build-exe.mjs`), runs it on Windows, and attaches it to the release.
2. Take the manifests for that exact build. The SHA-256 in them has to match the `sgbus.exe` on
   the release, so use the ones from the same Actions run (the `sg-bus-timings-cli` artifact,
   folder `winget/`), not ones built on your own computer, whose `sgbus.exe` differs byte for
   byte.
3. Send them to winget-pkgs, either way:

   **With wingetcreate** (Windows; `winget install Microsoft.WingetCreate`), which makes the
   manifests from the release's link itself and opens the pull request:

   ```powershell
   wingetcreate update UwuApps.SGBus --version 2.10.0 `
     --urls https://github.com/augy-studios/sgbus-timings/releases/download/android-v2.10.0/sgbus.exe `
     --submit
   ```

   It asks for a GitHub token the first time (classic, `public_repo` scope), and opens the pull
   request from your fork of winget-pkgs.

   **By hand**, with the artifact's three files:

   1. Fork [microsoft/winget-pkgs](https://github.com/microsoft/winget-pkgs) (once).
   2. Put the three files in `manifests/u/UwuApps/SGBus/<version>/` on a new branch.
   3. On Windows, check them: `winget validate --manifest manifests\u\UwuApps\SGBus\<version>`,
      then try an install from them: `winget settings --enable LocalManifestFiles`, then
      `winget install --manifest manifests\u\UwuApps\SGBus\<version>`, and `sgbus --version`.
   4. Open the pull request. Its title is usually `New version: UwuApps.SGBus version <version>`.

4. Watch the pull request: a bot runs Microsoft's validation (it installs the package in a
   sandbox and scans it). If it labels the PR `Needs-Author-Feedback`, its comment says what to
   fix. Once merged, `winget upgrade UwuApps.SGBus` finds it within a few hours.

## The first version

The first submission is the same as above, with `wingetcreate new` instead of `update` (it asks
for each field; the answers are in `release/<version>/winget/UwuApps.SGBus.locale.en-US.yaml`),
or by hand with the artifact's files. A new package gets a closer look from a moderator, so it
can take a few days. After that, each version is an update.

`wingetcreate new` takes the identifier and version from `sgbus.exe`'s file details, which are
Node's: it offers `Node.js.Node.js` and Node's version. Type `UwuApps.SGBus` and the release's
version over them. It saves the manifests in `manifests/` where it's run (ignored by git); check
them before submitting (`winget validate --manifest <folder>`, then `wingetcreate submit <folder>`).

## Doing it automatically

Once the package exists, updates can be sent from the release workflow instead of by hand, with
[wingetcreate](https://github.com/microsoft/winget-create) on a Windows runner. Add a job after
`cli-windows` in `.github/workflows/build-desktop.yml`:

```yaml
  winget:
    needs: [release, cli-windows]
    if: github.event_name == 'release'
    runs-on: windows-latest
    steps:
      - name: Send the new version to winget-pkgs
        env:
          WINGET_TOKEN: ${{ secrets.WINGET_TOKEN }}
        run: |
          $version = '${{ env.RELEASE_TAG }}' -replace '^android-v', ''
          iwr https://aka.ms/wingetcreate/latest -OutFile wingetcreate.exe
          .\wingetcreate.exe update UwuApps.SGBus --version $version `
            --urls "https://github.com/augy-studios/sgbus-timings/releases/download/android-v$version/sgbus.exe" `
            --submit --token $env:WINGET_TOKEN
```

`WINGET_TOKEN` is a classic GitHub token with the `public_repo` scope, from an account with a fork
of winget-pkgs, saved as a repository secret. It isn't in the workflow yet: add it once the first
version has been merged.

## Things that make winget's checks fail

- **The SHA-256 doesn't match.** The file on the release was replaced after the manifests were
  made (a re-run of the workflow builds a new `sgbus.exe`). Make the manifests again from the
  file that's there now: `wingetcreate update` does, or `certutil -hashfile sgbus.exe SHA256`.
- **The version's already there.** Each version can be submitted once; a fix is a new version.
- **The scan flags it.** sgbus.exe isn't signed: Node's own signature is taken off when sgbus is
  put inside it (`cli/build-exe.mjs`, `unsign`), as it would no longer match. Unsigned portable
  packages are accepted, but a new one can be held for a moderator. Signing it with a code-signing
  certificate after the build (`signtool sign`) avoids that, and SmartScreen's warning too.
- **The link's wrong.** The release tag is `android-v<version>`, as for every file on the release.
