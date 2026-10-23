/**
 * 定义插件管理器的对外接口，供启动层和具体管理器实现共同使用。
 * 当前接口仅提供启动提示方法，尚未包含插件动态增删能力。
 * @author VelinX
 * @date 2026-10-23
 */

/** 插件管理器接口，由 PluginManagerServiceImpl 实现。 */
export interface PluginManagerService {
  /**
   * 输出插件管理器的启动提示。
   * @returns 无返回值；当前实现不接收插件，也不执行实际注册。
   */
  registerPlugin(): void
}
