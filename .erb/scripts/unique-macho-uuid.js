/* eslint-disable no-bitwise, no-console */
// electron-builder afterPack hook: give this app's executables their own Mach-O UUID.
//
// Every Electron app ships the same prebuilt binary, so apps on the same Electron
// version share an LC_UUID. macOS Local Network privacy identifies an app by that
// UUID, so two such apps collapse into one entry in System Settings, shown under
// whichever name macOS saw first, and allowing one allows the other. Each UUID here
// is derived from the appId, so it stays the same across releases and Electron
// upgrades, keeping the user's Local Network choice through updates.
//
// Runs before signing, which re-signs the patched files. Each one is also ad-hoc
// signed here so a build without a signing identity still launches on arm64.

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const LC_UUID = 0x1b;
const MH_MAGIC = 0xfeedface;
const MH_MAGIC_64 = 0xfeedfacf;
const FAT_MAGIC = 0xcafebabe;
const FAT_MAGIC_64 = 0xcafebabf;

const formatUuid = (b) => {
  const h = b.toString('hex').toUpperCase();
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
};

// A name-based (version 5 style) UUID from the appId, file and architecture.
const derivedUuid = (seed) => {
  const b = crypto.createHash('sha256').update(seed).digest().subarray(0, 16);
  b[6] = (b[6] & 0x0f) | 0x50;
  b[8] = (b[8] & 0x3f) | 0x80;
  return b;
};

// Replace the LC_UUID of the thin Mach-O image at `offset`; returns the old and new UUIDs.
const patchImage = (buf, offset, seedPrefix) => {
  const magic = buf.readUInt32LE(offset);
  if (magic !== MH_MAGIC && magic !== MH_MAGIC_64) {
    throw new Error(`not a little-endian Mach-O image at offset ${offset}`);
  }
  const cputype = buf.readUInt32LE(offset + 4);
  const ncmds = buf.readUInt32LE(offset + 16);
  let cmd = offset + (magic === MH_MAGIC_64 ? 32 : 28);
  for (let i = 0; i < ncmds; i += 1) {
    const type = buf.readUInt32LE(cmd);
    const size = buf.readUInt32LE(cmd + 4);
    if (type === LC_UUID) {
      const old = formatUuid(buf.subarray(cmd + 8, cmd + 24));
      const uuid = derivedUuid(`${seedPrefix}:${cputype}`);
      uuid.copy(buf, cmd + 8);
      return `${old} -> ${formatUuid(uuid)}`;
    }
    cmd += size;
  }
  throw new Error('no LC_UUID load command');
};

const patchFile = (file, seedPrefix) => {
  const buf = fs.readFileSync(file);
  const magic = buf.readUInt32BE(0);
  const changes = [];
  if (magic === FAT_MAGIC || magic === FAT_MAGIC_64) {
    const count = buf.readUInt32BE(4);
    const entrySize = magic === FAT_MAGIC_64 ? 32 : 20;
    for (let i = 0; i < count; i += 1) {
      const entry = 8 + i * entrySize;
      const offset =
        magic === FAT_MAGIC_64
          ? Number(buf.readBigUInt64BE(entry + 8))
          : buf.readUInt32BE(entry + 8);
      changes.push(patchImage(buf, offset, seedPrefix));
    }
  } else {
    changes.push(patchImage(buf, 0, seedPrefix));
  }
  fs.writeFileSync(file, buf);
  execFileSync('codesign', ['--force', '--sign', '-', file], { stdio: 'pipe' });
  return changes;
};

// The app's main executable and each helper app's executable.
const executables = (appPath) => {
  const inDir = (dir) =>
    fs.existsSync(dir)
      ? fs.readdirSync(dir).map((name) => path.join(dir, name))
      : [];
  const frameworks = path.join(appPath, 'Contents', 'Frameworks');
  const helpers = inDir(frameworks)
    .filter((p) => p.endsWith('.app'))
    .flatMap((helper) => inDir(path.join(helper, 'Contents', 'MacOS')));
  return [...inDir(path.join(appPath, 'Contents', 'MacOS')), ...helpers];
};

exports.default = async function uniqueMachOUuid(context) {
  if (context.electronPlatformName !== 'darwin') {
    return;
  }
  const { appInfo } = context.packager;
  const appPath = path.join(
    context.appOutDir,
    `${appInfo.productFilename}.app`,
  );
  executables(appPath).forEach((file) => {
    const rel = path.relative(appPath, file);
    patchFile(file, `${appInfo.id}:${rel}`).forEach((change) =>
      console.log(`  • Mach-O UUID ${rel}: ${change}`),
    );
  });
};
