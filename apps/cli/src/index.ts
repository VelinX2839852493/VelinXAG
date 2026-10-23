import boot from 'app-boot'
import { createInterface } from 'node:readline/promises'

const terminal = createInterface({
  input: process.stdin,
  output: process.stdout
})

const ctx = await boot('cli')
const input = await terminal.question('请输入问题：')
const reply = await ctx.agentLoop.chat(input)

console.log(`\n助手：${reply}\n`)

await ctx.fiber.dispose()

