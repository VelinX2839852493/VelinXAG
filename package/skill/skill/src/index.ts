/**
 * 启动时扫描固定 skills 目录并解析摘要，通过 ctx.skills 按名称读取当前正文。
 * 只支持直接子目录内的 SKILL.md，不提供多目录合并或文件监视。
 * @author VelinX
 * @date 2026-11-10
 */
import { Context, Service } from '@deepseek-ai/cordis'
import fs from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { parse } from 'yaml'
import type { SkillDefinition, SkillService, SkillSummary } from './type.ts'

export type { SkillDefinition, SkillService, SkillSummary } from './type.ts'

declare module '@deepseek-ai/cordis' {
    interface Context {
        skills: SkillService
    }
}

/** 项目技能根目录；后续更换位置时直接修改此常量。 */
const SKILL_ROOT = resolve('data/skills')
// 行为说明：Node.js path 模块的 resolve 将相对路径解析为基于当前工作目录的绝对路径。
// 例如在项目根目录启动时，'data/skills' 会解析为项目下的 data\skills 文件夹路径。

// 匹配文件开头两个 --- 之间的 YAML 和后面的正文；结果 [1] 是 YAML，[2] 是正文。
const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)([\s\S]*)$/
// ^ 表示开头，$ 表示结尾，\r?\n 匹配换行，[\s\S] 匹配任意字符。
// 第一个括号取出 YAML，第二个括号取出正文；*? 表示尽早停在后面的分隔线。

/** 本包内部保存的技能摘要及宿主文件位置。 */
interface SkillEntry extends SkillSummary {
    path: string
}

/** 固定本地目录的 SkillService 实现。 */
export default class SkillServiceImpl extends Service implements SkillService {
    private entries = new Map<string, SkillEntry>()
    // Map 是 JavaScript 的键值表；这里键是技能名称，值是包含名称、描述、路径的对象。
    // new Map() 创建空表；例如登记后可以用 'code-review' 查询对应的技能资料。

    /**
     * 注册技能服务，扫描直接子目录并一次性校验 frontmatter。
     * @param ctx Cordis 插件上下文。
     * @returns 新建的技能服务。
     */
    constructor(ctx: Context) {
        super(ctx, 'skills')
        // super 调用父类 Service 的构造函数；传入 Cordis 上下文和服务名 'skills'。
        // 作用是注册 ctx.skills，供其他插件查询；这里不接收它的返回值。

        // 1. 确保技能根目录存在并列出目录项；withFileTypes 让每一项都能判断是否为文件夹。
        fs.mkdirSync(SKILL_ROOT, { recursive: true })
        // 行为说明：Node.js fs 模块同步创建目录；recursive: true 表示目录已存在时不报错，父目录缺失时一并创建。
        const entries = fs.readdirSync(SKILL_ROOT, { withFileTypes: true })
        // 行为说明：Node.js fs 模块同步读取指定目录，读取完成后才执行下一行。
        // 参数 SKILL_ROOT 是目录路径；withFileTypes: true 让结果包含每项的类型信息。
        // 返回目录项数组；例如 code-review 文件夹和 notes.txt 文件会对应数组中的两项。
        // 每项的 name 是名称，isDirectory() 可以判断它是不是文件夹；不会递归读取子目录。
        // 以下保留逐项读取的示意，涉及更多底层 API，并非 readdirSync 的源码展开：
        // const entries = []
        // const directory = fs.opendirSync(SKILL_ROOT)
        // 行为说明：fs.opendirSync 接收目录路径，返回用于逐项读取的目录对象。
        // try {
        //     let entry = directory.readSync()
        //     行为说明：目录对象的 readSync() 无参数，返回下一项；读完时返回 null。
        //     while (entry !== null) {
        //         entries.push(entry)
        //         行为说明：数组的 push(entry) 把当前项追加到末尾，返回新的数组长度；此处不使用返回值。
        //         entry = directory.readSync()
        //     }
        // } finally {
        //     directory.closeSync()
        //     行为说明：目录对象的 closeSync() 无参数，关闭目录并释放资源，无返回值。
        // }
        for (const entry of entries) {
            // for...of 依次取出数组中的每一项；当前这一项保存在 entry 中。
            if (!entry.isDirectory()) {
                // 行为说明：Node.js 目录项的 isDirectory() 无参数，文件夹返回 true，其他项返回 false。
                // ! 表示取反；例如 notes.txt 返回 false，取反后进入此分支，continue 跳到下一项。
                continue
            }
            const path = join(SKILL_ROOT, entry.name, 'SKILL.md')
            // 行为说明：Node.js path 模块的 join 接收多个路径片段，返回拼接后的路径字符串。
            // 例如目录项名为 code-review，结果就是技能根目录下的 code-review\SKILL.md。
            if (!fs.existsSync(path)) {
                // 行为说明：Node.js fs 模块的 existsSync 接收路径，存在返回 true，不存在返回 false。
                // 例如文件夹里没有 SKILL.md，取反后进入此分支，跳过这个文件夹。
                continue
            }

            // 2. 读取文件，取出开头两个 --- 之间的 YAML。
            const raw = fs.readFileSync(path, 'utf8')
            // 行为说明：Node.js fs 模块同步读取 path 指定的文件；'utf8' 表示把内容解码为文字。
            // 返回整个文件的字符串，例如 '---\nname: code-review\n---\n检查代码'；读取失败会抛出错误。
            const frontmatter = raw.match(FRONTMATTER)
            // 行为说明：字符串的 match 接收正则表达式，匹配成功返回匹配数组，失败返回 null。
            // 例如上述文件匹配后，[1] 是 'name: code-review'，[2] 是 '检查代码'。
            if (frontmatter === null) {
                throw new Error(`技能文件缺少 YAML frontmatter：${path}`)
            }
            const metadata: Partial<SkillSummary> | null = parse(frontmatter[1]!)
            // 行为说明：第三方 yaml 库的 parse 接收 YAML 字符串，返回解析出的值。
            // 例如 'name: code-review' 会变成 { name: 'code-review' }；空内容会得到 null。
            // Partial<SkillSummary> 等价于 { name?: string; description?: string }，字段可能缺失。
            // frontmatter[1]! 等价于 frontmatter[1] as string：匹配成功后，第一个分组一定存在。
            // ! 只向 TypeScript 声明这里有值，不会在运行时检查数据。
            const name = metadata?.name
            // 展开写法：let name; if (metadata !== null && metadata !== undefined) { name = metadata.name }
            const description = metadata?.description
            // 展开写法：let description; if (metadata !== null && metadata !== undefined) { description = metadata.description }

            // 3. 名称只允许小写字母、数字和中间的连字符；描述去掉首尾空白后不能为空。
            const validName = typeof name === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name)
            // typeof 判断数据类型；&& 表示前面的条件成立后，才继续判断后面的条件。
            // 行为说明：正则表达式的 test 接收字符串，符合规则返回 true，否则返回 false。
            // 这里 'code-review' 返回 true，'Code_Review' 返回 false。
            const validDescription = typeof description === 'string' && description.trim() !== ''
            // 行为说明：字符串的 trim() 无参数，返回去掉首尾空白的新字符串，不修改原字符串。
            // 例如 '  检查代码  ' 变为 '检查代码'；全是空白时变为 ''，因此校验不通过。
            if (!validName || !validDescription) {
                throw new Error(`技能文件需要有效的 name 和 description：${path}`)
            }
            if (this.entries.has(name)) {
                // 行为说明：Map 的 has 接收键，已登记返回 true，否则返回 false。
                // 例如 'code-review' 已存在时进入此分支，避免后面的同名技能覆盖它。
                throw new Error(`技能名称重复：${name}`)
            }

            // 4. 按名称保存摘要和文件路径，供 list() 和 get(name) 使用。
            this.entries.set(name, {
                name: name,
                description: description.trim(),
                path: path,
            })
            // 行为说明：Map 的 set 接收键和值，将技能对象登记在 name 这个键下，返回 Map 本身。
            // 例如 set('code-review', 技能对象) 后就能按这个名称查询；此处不使用返回值。
        }
    }

    /**
     * 返回与内部路径记录分离的摘要列表。
     * @returns 启动时发现的技能名称和描述。
     */
    list(): SkillSummary[] {
        const summaries: SkillSummary[] = []
        for (const entry of this.entries.values()) {
            // 行为说明：Map 的 values() 无参数，返回用于依次读取所有值的迭代器。
            // 例如表里登记了两个技能，这个循环就依次取得两个技能对象，不取它们的键。
            summaries.push({ name: entry.name, description: entry.description })
            // 行为说明：数组的 push 接收要追加的元素，返回新长度；此处不使用返回值。
            // 例如空数组追加后得到 [{ name: 'code-review', description: '检查代码' }]，不包含文件路径。
        }
        return summaries
    }

    /**
     * 按已发现的名称读取当前文件，去掉 YAML 头后返回正文。
     * @param name 技能名称；不会作为文件路径拼接。
     * @returns 技能摘要、正文和资源目录；名称不存在时返回 undefined。
     */
    async get(name: string): Promise<SkillDefinition | undefined> {
        const entry = this.entries.get(name)
        // 行为说明：Map 的 get 接收键，返回对应的值；键不存在时返回 undefined。
        // 例如 get('code-review') 返回登记的技能对象，get('unknown') 返回 undefined。
        if (entry === undefined) return undefined
        // 展开写法：if (entry === undefined) { return undefined }
        const raw = await fs.promises.readFile(entry.path, 'utf8')
        // 行为说明：Node.js fs 的异步 readFile 接收文件路径和编码，返回 Promise（异步结果）。
        // await 等待文件读取结束，得到 UTF-8 文字；例如修改正文后，这里会取得修改后的文件内容。
        // 与构造函数中的 readFileSync 不同，等待期间不会阻塞 Node.js 执行其他任务。
        // $2 表示正则的第二个捕获组，即 YAML 头之后的正文；无匹配时保留原文。
        const content = raw.replace(FRONTMATTER, '$2').trim()
        // 行为说明：字符串的 replace 接收匹配规则和替换内容，返回替换后的新字符串。
        // 这里 '$2' 取第二个分组：例如 '---\nname: code-review\n---\n检查代码' 会留下 '检查代码'。
        // 后面的 trim() 再去掉正文首尾空白；没有匹配到文件头时，replace 会保留原文。
        return {
            name: entry.name,
            description: entry.description,
            directory: dirname(entry.path),
            // 行为说明：Node.js path 模块的 dirname 接收文件路径，返回其所在目录的路径。
            // 例如 code-review\SKILL.md 对应 code-review 文件夹，供后续查找技能资源使用。
            content: content,
        }
    }
}
