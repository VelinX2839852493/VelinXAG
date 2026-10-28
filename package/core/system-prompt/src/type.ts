/** 静态提示词，或每次组装时生成最新内容的同步函数。 */
export type PromptSection = string | (() => string)

export interface SystemPromptService {
  appendSections(section: PromptSection): void
  appendContexts(section: PromptSection): void
  assemble():  { system: string; context: string[] } 
}
