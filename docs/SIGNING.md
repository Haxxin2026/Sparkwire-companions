# Signing the desktop apps

Right now the Mac and Windows apps are unsigned. That's why macOS says the app "can't be opened" until you click
**Open Anyway**, and Windows shows **Windows protected your PC**. Signing removes both warnings.

The release workflow (`.github/workflows/release.yml`) already knows how to sign. It turns signing on by itself as
soon as the secrets below exist in the repository (GitHub → Settings → Secrets and variables → Actions → New
repository secret). Until then it keeps building unsigned apps, exactly as before.

## Mac (removes the "Open Anyway" step)

Cost: Apple Developer Program, $99 a year. Takes a day or two for Apple to approve a new account.

1. Join at https://developer.apple.com/programs/ (an individual account is fine).
2. In Xcode → Settings → Accounts, or at https://developer.apple.com/account/resources/certificates, create a
   **Developer ID Application** certificate.
3. In Keychain Access, find the certificate, right-click → **Export**, save it as `goo.p12` with a password.
4. Turn the file into text: `base64 -i goo.p12 | pbcopy` (it's now on your clipboard).
5. Make an app-specific password at https://account.apple.com → Sign-In and Security → App-Specific Passwords.
6. Add these repository secrets:

| Secret | Value |
| --- | --- |
| `MAC_CERT_P12_BASE64` | the base64 text from step 4 |
| `MAC_CERT_PASSWORD` | the password from step 3 |
| `APPLE_ID` | your Apple ID email |
| `APPLE_APP_SPECIFIC_PASSWORD` | the password from step 5 |
| `APPLE_TEAM_ID` | the 10-character Team ID shown at https://developer.apple.com/account |

The next release is then signed with your Developer ID, runs with Apple's hardened runtime
(`desktop/entitlements.mac.plist` keeps Gloo's browser-tab feature working), and is notarized by Apple.

## Windows (removes "Windows protected your PC")

Any code-signing certificate that comes as a `.pfx`/`.p12` file works. Options:

- **Microsoft Trusted Signing / Azure Artifact Signing** (about $10 a month, cheapest, but needs an Azure account and
  identity check; it doesn't give you a `.pfx`, so it needs a different workflow step: ask and it can be added).
- **A standard OV code-signing certificate** from a reseller (roughly $100–300 a year). SmartScreen warnings fade as
  more people install it.

With a `.pfx` file:

| Secret | Value |
| --- | --- |
| `WIN_CERT_P12_BASE64` | `base64 -i goo.pfx` output |
| `WIN_CERT_PASSWORD` | the certificate's password |

## After signing

Gloo already updates itself from GitHub releases (Settings → General → Check for updates), so once signed versions are
out, people get them without downloading anything again.

On a Mac, a signed Gloo updates through Squirrel.Mac (built into Electron): the release's `Gloo-mac-universal.zip`
is swapped in place and Gloo reopens by itself, with no clicks and no "App Management" prompt. Squirrel only installs
an app signed by the same Developer ID as the running one, so this works from the first signed release onward and
never for unsigned or dev builds (they fall back to copying the app, then to opening the disk image). The release
workflow checks that the zip holds the signed, notarized and stapled app. The same `MAC_CERT_*` and `APPLE_*`
secrets cover the zip; nothing new is needed.
