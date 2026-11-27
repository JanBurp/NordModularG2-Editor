// electron-builder only offers DMG formats up to ULFO; LZMA (ULMO, macOS 10.15+) makes the DMG ~25% smaller.
// Electron 33 already needs macOS 11, so re-compress the finished DMG with hdiutil.
const { execFileSync } = require('child_process')
const { renameSync } = require('fs')

exports.default = async function artifactBuildCompleted({ file }) {
	if (!file.endsWith('.dmg')) return
	const tmp = file.replace(/\.dmg$/, '.ulmo.dmg')
	execFileSync('hdiutil', ['convert', file, '-format', 'ULMO', '-o', tmp, '-ov', '-quiet'])
	renameSync(tmp, file)
}
