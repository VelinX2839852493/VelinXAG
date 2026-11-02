import { Context, Service } from '@deepseek-ai/cordis'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import type { SandboxPolicy, SandboxService } from './type.ts'

export type { SandboxPolicy, SandboxService } from './type.ts'

declare module '@deepseek-ai/cordis' {
    interface Context {
        sandbox: SandboxService
    }
}

/** 为命令生成 Windows 沙箱启动参数。 */
export default class SandboxServiceImpl extends Service implements SandboxService {
    constructor(ctx: Context) {
        super(ctx, 'sandbox')
    }

    confine(argv: readonly string[], policy: SandboxPolicy): string[] {
        return [
            process.execPath,
            '--import', import.meta.resolve('tsx'),
            fileURLToPath(
                import.meta.resolve('@deepseek-ai/dsh-sandbox-windows-acl/runner'),
            ),
            '--workspace', policy.workspaceRoot,
            '--temp', tmpdir(),
            '--mode', policy.mode,
            '--', ...argv,
        ]
    }
}