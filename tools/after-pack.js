// electron-builder afterPack hook:
// 1. Electron fuses (every platform): turn off the ways another program could run its own code inside Gloo and so
//    borrow Gloo's macOS permissions (Screen Recording, Automation, Accessibility): ELECTRON_RUN_AS_NODE,
//    NODE_OPTIONS and --inspect. See docs/SECURITY.md.
// 2. Mac: ad-hoc sign the app. Without a valid signature, Apple Silicon Macs call a downloaded app "damaged".
//    Ad-hoc signed, macOS shows the normal "can't verify the developer" prompt with an "Open Anyway" button instead.
// @electron/fuses 2 is ESM-only and needs Node 22.12+, where require() loads ES modules (CI and releases use Node 22).
// Not set here, on purpose: ASAR integrity and OnlyLoadAppFromAsar wait for real signing (docs/SECURITY.md, row 15);
// WasmTrapHandlers (new in fuses 2.1) stays at Electron's default.
const { execFileSync } = require('child_process');
const path = require('path');
const FUSES = {
  RunAsNode: false,
  EnableNodeOptionsEnvironmentVariable: false,
  EnableNodeCliInspectArguments: false,
};
exports.FUSES = FUSES;
exports.default = async function (ctx) {
  const name = ctx.packager.appInfo.productFilename;
  const universal = ctx.electronPlatformName === 'darwin' && !/-temp$/.test(ctx.appOutDir) && /universal/.test(ctx.appOutDir);
  // a universal app is merged from two halves that already got their fuses
  if (!universal) {
    const { flipFuses, FuseVersion, FuseV1Options } = require('@electron/fuses');
    const exe =
      ctx.electronPlatformName === 'darwin'
        ? path.join(ctx.appOutDir, `${name}.app`)
        : ctx.electronPlatformName === 'win32'
          ? path.join(ctx.appOutDir, `${name}.exe`)
          : path.join(ctx.appOutDir, ctx.packager.executableName);
    // The Intel and Apple Silicon halves of a universal build (-temp) must keep identical non-binary files, or
    // @electron/universal refuses to merge them; re-signing each half rewrites its _CodeSignature/CodeResources.
    // So only re-sign a standalone Mac build here: the merged universal app is signed afterwards (below, or by
    // electron-builder with the Developer ID).
    const half = /-temp$/.test(ctx.appOutDir);
    const opts = { version: FuseVersion.V1, resetAdHocDarwinSignature: ctx.electronPlatformName === 'darwin' && !half };
    for (const [k, v] of Object.entries(FUSES)) opts[FuseV1Options[k]] = v;
    await flipFuses(exe, opts);
    console.log('Fuses set', exe);
  }
  if (ctx.electronPlatformName !== 'darwin') return;
  if (process.env.CSC_LINK || process.env.GLOO_SIGNED) return;
  if (/-temp$/.test(ctx.appOutDir)) return; // the Intel and Apple Silicon halves of the universal app; only the merged app gets signed // a real Developer ID certificate is set up: electron-builder signs and notarizes instead
  const app = path.join(ctx.appOutDir, `${name}.app`);
  execFileSync('codesign', ['--force', '--deep', '--sign', '-', app], { stdio: 'inherit' });
  execFileSync('codesign', ['--verify', '--deep', '--strict', '--verbose=2', app], { stdio: 'inherit' });
  console.log('Ad-hoc signed', app);
};
