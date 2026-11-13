/**
 * 定义模型服务错误，保留错误码与原始原因。
 * @author VelinX
 * @date 2026-11-13
 */
export class HarnessError extends Error {
  readonly code: string

  /** 按错误码和原因构造模型服务错误。 */
  constructor(message: string, code: string, options?: ErrorOptions) {
    super(message, options)
    this.code = code
    this.name = new.target.name
  }
}
