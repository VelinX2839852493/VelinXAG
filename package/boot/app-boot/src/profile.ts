import { readFileSync } from 'node:fs'
import { parse } from 'yaml'

export interface DesktopPlugin {
    id: string
    name: string
}

interface PluginPatch {
  insert: DesktopPlugin[]
}

export function readDesktopPlugins(path: string): DesktopPlugin[] {
  const content = readFileSync(path, 'utf8')
  const patches = parse(content) as PluginPatch[]

  return patches.flatMap(patch => patch.insert)


}