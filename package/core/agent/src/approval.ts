/**
 * 定义沙箱权限升级审批事件，仅在工具申请更宽执行权限时触发。
 * 监听器修改 allowed 和 reason，默认拒绝且授权只属于本次调用。
 * @author VelinX
 * @date 2026-11-06
 */
import type { Agent } from './type.ts'

/** 一次明确的沙箱权限升级请求及可修改的审批结果。 */
export interface SandboxApprovalRequest {
  readonly agent: Agent
  readonly callId: string
  readonly tool: string
  readonly command: string
  readonly workspaceRoot: string
  readonly currentMode: 'workspace-write'
  readonly requestedMode: 'danger-full-access'
  readonly justification: string
  allowed: boolean
  reason: string
}

declare module '@deepseek-ai/cordis' {
  interface Events {
    /**
     * 审批一次更宽权限请求，普通沙箱调用不触发。
     * @param payload 具体命令、目标模式、理由、用户上下文及审批结果。
     * @returns 无返回值；监听器写入 allowed 和 reason。
     */
    'sandbox/approval'(payload: SandboxApprovalRequest): void | Promise<void>
  }
}
