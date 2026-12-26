// Which processor a build is for. HOPE_ARCH=x64 or arm64 builds the Mac app for that processor
// on any Mac (Rust cross-builds it: `rustup target add x86_64-apple-darwin`); unset, it's this
// computer's. Windows and Linux build only for their own processor.
const MAC_TARGETS = { arm64: "aarch64-apple-darwin", x64: "x86_64-apple-darwin" };

export function buildArch() {
  const arch = process.env.HOPE_ARCH || process.arch;
  if (process.platform !== "darwin") {
    if (arch !== process.arch) throw new Error(`HOPE_ARCH=${arch}: only a Mac builds for another processor (this one is ${process.arch})`);
    return { arch, cross: false, cargoTarget: [], targetDir: [], env: process.env };
  }
  const triple = MAC_TARGETS[arch];
  if (!triple) throw new Error(`HOPE_ARCH must be arm64 or x64, not ${arch}`);
  const cross = arch !== process.arch;
  // Intel: the oldest macOS Electron runs on (its LSMinimumSystemVersion), so nothing is built for a
  // newer one.
  const intel = arch === "x64" ? { MACOSX_DEPLOYMENT_TARGET: "13.0" } : {};
  return {
    arch,
    cross,
    cargoTarget: cross ? ["--target", triple] : [],
    // Where cargo puts a cross build: target/<triple>/release instead of target/release.
    targetDir: cross ? [triple] : [],
    env: { ...process.env, ...intel },
  };
}
