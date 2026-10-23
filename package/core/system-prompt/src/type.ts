export interface SystemPromptService {
  append(section: string): void
  assemble(): string
}