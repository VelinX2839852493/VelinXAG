/**
 * 定义技能摘要、加载结果和服务接口，供工具包按名称查询技能。
 * @author VelinX
 * @date 2026-11-09
 */

/** 提示词中展示的技能目录条目。 */
export interface SkillSummary {
    name: string
    description: string
}

/** 加载后的技能正文及相对资源路径的基准目录。 */
export interface SkillDefinition extends SkillSummary {
    directory: string
    content: string
}

/** 固定文件夹中的技能服务，由 SkillServiceImpl 实现。 */
export interface SkillService {
    /**
     * 返回启动时发现的技能摘要。
     * @returns 技能名称和描述的列表，不包含正文。
     */
    list(): SkillSummary[]

    /**
     * 读取指定技能的当前正文。
     * @param name 技能 frontmatter 中声明的名称。
     * @returns 技能定义；未发现该名称时返回 undefined。
     */
    get(name: string): Promise<SkillDefinition | undefined>
}
