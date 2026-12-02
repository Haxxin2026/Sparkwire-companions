// electron-builder afterPack hook: ad-hoc sign the Mac app.
// Without a valid signature, Apple Silicon Macs call a downloaded app "damaged".
// Ad-hoc signed, macOS shows the normal "can't verify the developer" prompt with an "Open Anyway" button instead.
const { execFileSync } = require('child_process');
const path = require('path');
exports.default = async function (ctx) {
  if (ctx.electronPlatformName !== 'darwin') return;
  if (process.env.CSC_LINK || process.env.GLOO_SIGNED) return;
  if (/-temp$/.test(ctx.appOutDir)) return; // the Intel and Apple Silicon halves of the universal app; only the merged app gets signed // a real Developer ID certificate is set up: electron-builder signs and notarizes instead
  const app = path.join(ctx.appOutDir, `${ctx.packager.appInfo.productFilename}.app`);
  execFileSync('codesign', ['--force', '--deep', '--sign', '-', app], { stdio: 'inherit' });
  execFileSync('codesign', ['--verify', '--deep', '--strict', '--verbose=2', app], { stdio: 'inherit' });
  console.log('Ad-hoc signed', app);
};
