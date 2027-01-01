import { spawnSync } from 'node:child_process'
import { resolveOxlintInvocation } from '../../tool-invocation/oxlint-cli-invocation.mjs'
import { threadArguments } from '../../tool-invocation/few-files-threads.mjs'

function parseOxlintOutput(stdout, label) {
  const start = stdout.indexOf('{')
  const end = stdout.lastIndexOf('}')
  if (start === -1 || end === -1) {
    throw new Error(`${label} did not return Oxlint JSON output.`)
  }
  return JSON.parse(stdout.slice(start, end + 1))
}

export function runOxlintScan(root, scan, files, cwd = root, env = process.env) {
  const { command, prefixArgs } = resolveOxlintInvocation(root)
  const result = spawnSync(
    command,
    [...prefixArgs, ...scan.args, ...threadArguments(files.length), '--format', 'json', ...files],
    { cwd, env, encoding: 'utf8', maxBuffer: 128 * 1024 * 1024, windowsHide: true }
  )
  if (files.length > 1 && ['ENAMETOOLONG', 'E2BIG'].includes(result.error?.code)) {
    const middle = Math.ceil(files.length / 2)
    return [
      ...runOxlintScan(root, scan, files.slice(0, middle), cwd, env),
      ...runOxlintScan(root, scan, files.slice(middle), cwd, env)
    ]
  }
  if (result.error) {
    throw result.error
  }
  if (!result.stdout.trim()) {
    process.stderr.write(result.stderr)
    throw new Error(`${scan.label} failed before producing diagnostics.`)
  }
  return parseOxlintOutput(result.stdout, scan.label).diagnostics ?? []
}
