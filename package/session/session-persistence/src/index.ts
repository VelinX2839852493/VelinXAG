
import { Context, Service } from '@deepseek-ai/cordis'
import type { SessionPersistenceService } from './type.ts'
import type { Message } from 'llm'
import { mkdir, appendFile, readFile, writeFile } from 'node:fs/promises'
import { resolve, join } from 'node:path'


declare module '@deepseek-ai/cordis' {
    /** 为 Cordis 上下文补充模型服务接口。 */
    interface Context {
        sessionPersistence: SessionPersistenceService
    }
    interface Events {

        'session/append'(payload: {
            sessionId: string
            seq: number
            message: Message
        }): void

    }
}

export default class SessionPersistenceServiceImpl extends Service implements SessionPersistenceService {

    private writes = new Map<string, Promise<void>>()

    constructor(ctx: Context) {
        super(ctx, 'sessionPersistence')

        ctx.on('session/append', ({ sessionId, message }) => {
            void this.save(sessionId, message).catch(error => {
                console.error(`会话 ${sessionId} 保存失败`, error)
            })
        })
        // ctx.on('session/append', (payload) => {

        //     const sessionId = payload.sessionId
        //     const message = payload.message

        //     void this.save(sessionId, message).catch(error => {
        //         console.error(`会话 ${sessionId} 保存失败`, error)
        //     })
        // })
    }

    async save(sessionId: string, message: Message): Promise<void> {
        const directory = resolve('data/sessions', encodeURIComponent(sessionId))
        const filename = 'session.jsonl'
        const line = JSON.stringify(message) + '\n'

        // 乱序
        // await mkdir(directory, { recursive: true })
        // await appendFile(join(directory, filename), line, 'utf8')

        const previousWrite = this.writes.get(sessionId) ?? Promise.resolve()

        async function writeInOrder(): Promise<void> {
            try {
                await previousWrite
            } catch {
                // 上一次写入失败，也继续执行本次写入
            }

            await mkdir(directory, { recursive: true })
            await appendFile(join(directory, 'history.jsonl'), line, 'utf8')
            await appendFile(join(directory, filename), line, 'utf8')
        }

        const currentWrite = writeInOrder()
        this.writes.set(sessionId, currentWrite)

        return currentWrite

        // const previous = this.writes.get(sessionId) ?? Promise.resolve()
        // const current = previous.catch(() => { }).then(async () => {
        //     await mkdir(directory, { recursive: true })
        //     await appendFile(join(directory, filename), line, 'utf8')
        // })

        // this.writes.set(sessionId, current)
        // return current
    }

    async overwrite(sessionId: string, messages: Message[]): Promise<void> {
        const directory = resolve('data/sessions', encodeURIComponent(sessionId))
        const filename = 'session.jsonl'
        const content = messages.map(message => JSON.stringify(message) + '\n').join('')

        const previousWrite = this.writes.get(sessionId) ?? Promise.resolve()
        const currentWrite = previousWrite.catch(() => {}).then(async () => {
            await mkdir(directory, { recursive: true })
            await writeFile(join(directory, filename), content, 'utf8')
        })

        this.writes.set(sessionId, currentWrite)
        return currentWrite
    }

    async read(sessionId: string): Promise<Message[]> {
        const directory = resolve('data/sessions', encodeURIComponent(sessionId))
        const filename = 'session.jsonl'

        const filepath = join(directory, filename)

        await mkdir(directory, { recursive: true })
        await appendFile(filepath, '', 'utf8')

        const content = await readFile(filepath, 'utf8')


        return content
            .split(/\r?\n/)
            .filter(line => line.trim().length > 0)
            .map(line => JSON.parse(line) as Message)

    }

}
