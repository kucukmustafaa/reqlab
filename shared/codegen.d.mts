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
