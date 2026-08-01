const fs = require('fs')
const path = require('path')

const defaultEvidenceRoot = path.resolve(__dirname, '..', 'dist', 'data', 'evidence', 'schools')
const evidenceAssetPattern = /^data\/evidence\/schools\/([a-z0-9.-]+\.json)$/

const resolveEvidenceAsset = (assetPath, evidenceRoot = defaultEvidenceRoot) => {
  const match = typeof assetPath === 'string' && assetPath.match(evidenceAssetPattern)
  if (!match) throw new Error('Evidence asset path is not allowed')
  const root = path.resolve(evidenceRoot)
  const resolved = path.resolve(root, match[1])
  if (path.dirname(resolved) !== root) throw new Error('Evidence asset path is not allowed')
  return resolved
}

const readEvidenceAsset = async (assetPath, evidenceRoot) => {
  const filePath = resolveEvidenceAsset(assetPath, evidenceRoot)
  return fs.promises.readFile(filePath, 'utf8')
}

module.exports = { readEvidenceAsset, resolveEvidenceAsset }
