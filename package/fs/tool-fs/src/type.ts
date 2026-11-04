/**
 * 文件工具的配置和调用参数，支持按行区域读取和精确文本编辑。
 * @author VelinX
 * @date 2026-11-04
 */
export interface Config {
    workspaceRoot?: string
}

export interface ReadArgs {
    file_path: string
    /** 起始行号，从 1 开始，默认 1。 */
    offset?: number
    /** 最多读取的行数，默认且最多为 2000。 */
    limit?: number
}

export interface WriteArgs {
    file_path: string
    /** 要替换的非空旧文本，默认必须唯一匹配。 */
    old_string: string
    /** 替换后的文本，空字符串表示删除。 */
    new_string: string
    /** 是否替换全部匹配，默认 false。 */
    replace_all?: boolean
}
