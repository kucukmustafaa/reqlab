declare module '../shared/engine.mjs' {
  export function generateDynamicValue(token: string): string | null;
  export function interpolate(input: string, vars?: Record<string, string>): string;
  export function mergeVariables(input?: {
    globals?: Array<{ key: string; value?: string; enabled?: boolean }>;
    environment?: Array<{ key: string; value?: string; enabled?: boolean }>;
    collection?: Array<{ key: string; value?: string; enabled?: boolean }>;
    iteration?: Record<string, string>;
  }): Record<string, string>;
  export function runScript(code: string, context?: Record<string, unknown>): {
    testResults: Array<{ name: string; passed: boolean; error: string | null; durationMs: number }>;
    consoleLogs: Array<{ level: 'log' | 'info' | 'warn' | 'error'; message: string }>;
    envMutations: Record<string, string | null>;
    globalMutations: Record<string, string | null>;
    collectionMutations: Record<string, string | null>;
    error: string | null;
  };
  export function prepareRequestPayload(req: unknown, vars?: Record<string, string>, inheritedAuth?: unknown): {
    method: string;
    url: string;
    headers: Record<string, string>;
    body: unknown;
    bodyMode: string;
  };
  export function flattenCollectionItems(items?: unknown[], folderPath?: string[]): unknown[];
  export function diffCollectionSnapshots(oldItems?: unknown[], newItems?: unknown[]): {
    added: any[];
    removed: any[];
    modified: Array<{ before: any; after: any; changes: string[] }>;
    unchanged: any[];
    summary: { added: number; removed: number; modified: number; unchanged: number };
  };
  export function bumpSemver(version?: string, releaseType?: 'patch' | 'minor' | 'major'): string;
}

declare module '../../shared/engine.mjs' {
  export * from '../shared/engine.mjs';
}

declare module '../shared/importers.mjs' {
  export function parseCurl(command: string): any;
  export function importPostmanV21(input: string | object): any;
  export function exportPostmanV21(collection: any): any;
  export function importOpenApi(specInput: string | object): any;
  export function exportOpenApi(collection: any): any;
  export function parseDataFile(text: string): Record<string, string>[];
}

declare module '../../shared/importers.mjs' {
  export * from '../shared/importers.mjs';
}

declare module '../shared/codegen.mjs' {
  export function generateCodeSnippet(req: unknown, language: string, vars?: Record<string, string>, inheritedAuth?: unknown): string;
  export function generatePipelineConfig(opts: {
    provider: 'github-actions' | 'gitlab-ci' | 'jenkins' | 'cli';
    collectionFile?: string;
    envFile?: string;
    iterations?: number;
    bail?: boolean;
    scheduleCron?: string;
  }): string;
  export function generateMarkdownDocs(collection: unknown, vars?: Record<string, string>): string;
}

declare module '../../shared/codegen.mjs' {
  export * from '../shared/codegen.mjs';
}
