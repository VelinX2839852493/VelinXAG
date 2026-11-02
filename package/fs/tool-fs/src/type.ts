export interface Config {
    workspaceRoot?: string
}

export interface ReadArgs {
    file_path: string
}

export interface WriteArgs extends ReadArgs {
    content: string
}