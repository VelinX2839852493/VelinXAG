export interface SandboxPolicy {
    mode: 'read-only' | 'workspace-write'
    workspaceRoot: string
}

export interface SandboxService {
    confine(argv: readonly string[], policy: SandboxPolicy): string[]
}