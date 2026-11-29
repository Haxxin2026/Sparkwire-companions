// electron-builder afterPack hook: ad-hoc sign the Mac app.
// Without a valid signature, Apple Silicon Macs call a downloaded app "damaged".
// Ad-hoc signed, macOS shows the normal "can't verify the developer" prompt with an "Open Anyway" button instead.
const { execFileSync } = require('child_process');
const path = require('path');
exports.default = async function (ctx) {
  if (ctx.electronPlatformName !== 'darwin') return;
  const app = path.join(ctx.appOutDir, `${ctx.packager.appInfo.productFilename}.app`);
  execFileSync('codesign', ['--force', '--deep', '--sign', '-', app], { stdio: 'inherit' });
  execFileSync('codesign', ['--verify', '--deep', '--strict', '--verbose=2', app], { stdio: 'inherit' });
  console.log('Ad-hoc signed', app);
};
