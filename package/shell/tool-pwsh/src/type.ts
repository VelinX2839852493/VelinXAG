/**
 * 定义终端工具配置和权限升级申请参数，申请参数本身不构成授权。
 * @author VelinX
 * @date 2026-11-06
 */
/** 终端工具配置。 */
export interface Config {
    workspaceRoot?: string
}

/** 执行命令的参数。 */
export interface PwshArgs {
    command: string
    /** 默认 workspace-write；请求 danger-full-access 必须通过本次审批。 */
    sandbox_permissions?: 'workspace-write' | 'danger-full-access'
    /** 申请更宽权限的具体理由。 */
    justification?: string
}
