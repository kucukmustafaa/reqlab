/**
 * Veridian Code Snippet, CI/CD Pipeline & Interactive API Docs Generator
 */
import { prepareRequestPayload, flattenCollectionItems } from './engine.mjs';

export function generateCodeSnippet(req, language, vars = {}, inheritedAuth = null) {
  const prepared = prepareRequestPayload(req, vars, inheritedAuth);
  const { method, url, headers, body } = prepared;
  const headerEntries = Object.entries(headers);
  const bodyStr = typeof body === 'string' ? body : body?.__formData ? JSON.stringify(body.fields) : '';

  switch (language) {
    case 'curl': {
      const parts = [`curl -X ${method} '${url}'`];
      for (const [k, v] of headerEntries) {
        parts.push(`  -H '${k}: ${String(v).replace(/'/g, "'\\''")}'`);
      }
      if (body?.__formData) {
        for (const f of body.fields) {
          parts.push(`  -F '${f.key}=${String(f.value).replace(/'/g, "'\\''")}'`);
        }
      } else if (bodyStr) {
        parts.push(`  -d '${bodyStr.replace(/'/g, "'\\''")}'`);
      }
      return parts.join(' \\\n');
    }

    case 'javascript-fetch': {
      const opts = { method };
      if (headerEntries.length > 0) opts.headers = headers;
      const lines = [
        `const response = await fetch(${JSON.stringify(url)}, {`,
        `  method: ${JSON.stringify(method)},`,
      ];
      if (headerEntries.length > 0) {
        lines.push(`  headers: ${JSON.stringify(headers, null, 2).replace(/\n/g, '\n  ')},`);
      }
      if (bodyStr) {
        lines.push(`  body: ${JSON.stringify(bodyStr)},`);
      }
      lines.push(`});`);
      lines.push(`const data = await response.json();`);
      lines.push(`console.log(response.status, data);`);
      return lines.join('\n');
    }

    case 'nodejs-axios': {
      const lines = [
        `import axios from 'axios';`,
        ``,
        `const { status, data } = await axios({`,
        `  method: ${JSON.stringify(method.toLowerCase())},`,
        `  url: ${JSON.stringify(url)},`,
      ];
      if (headerEntries.length > 0) {
        lines.push(`  headers: ${JSON.stringify(headers, null, 2).replace(/\n/g, '\n  ')},`);
      }
      if (bodyStr) {
        lines.push(`  data: ${bodyStr.startsWith('{') || bodyStr.startsWith('[') ? bodyStr : JSON.stringify(bodyStr)},`);
      }
      lines.push(`});`);
      lines.push(`console.log(status, data);`);
      return lines.join('\n');
    }

    case 'python-requests': {
      const lines = [`import requests`, ``, `url = ${JSON.stringify(url)}`];
      if (headerEntries.length > 0) {
        lines.push(`headers = ${JSON.stringify(headers, null, 2)}`);
      }
      if (bodyStr) {
        lines.push(`payload = ${JSON.stringify(bodyStr)}`);
      }
      const args = [`${JSON.stringify(method)}`, `url`];
      if (headerEntries.length > 0) args.push(`headers=headers`);
      if (bodyStr) args.push(`data=payload`);
      lines.push(`response = requests.request(${args.join(', ')})`);
      lines.push(`print(response.status_code, response.text)`);
      return lines.join('\n');
    }

    case 'go-http': {
      const lines = [
        `package main`,
        ``,
        `import (`,
        `  "fmt"`,
        `  "io"`,
        `  "net/http"`,
        ...(bodyStr ? [`  "strings"`] : []),
        `)`,
        ``,
        `func main() {`,
        bodyStr
          ? `  payload := strings.NewReader(${JSON.stringify(bodyStr)})\n  req, _ := http.NewRequest(${JSON.stringify(method)}, ${JSON.stringify(url)}, payload)`
          : `  req, _ := http.NewRequest(${JSON.stringify(method)}, ${JSON.stringify(url)}, nil)`,
      ];
      for (const [k, v] of headerEntries) {
        lines.push(`  req.Header.Add(${JSON.stringify(k)}, ${JSON.stringify(v)})`);
      }
      lines.push(`  res, _ := http.DefaultClient.Do(req)`);
      lines.push(`  defer res.Body.Close()`);
      lines.push(`  body, _ := io.ReadAll(res.Body)`);
      lines.push(`  fmt.Println(res.StatusCode, string(body))`);
      lines.push(`}`);
      return lines.join('\n');
    }

    case 'rust-reqwest': {
      const lines = [
        `let client = reqwest::Client::new();`,
        `let res = client.${method.toLowerCase()}(${JSON.stringify(url)})`,
      ];
      for (const [k, v] of headerEntries) {
        lines.push(`    .header(${JSON.stringify(k)}, ${JSON.stringify(v)})`);
      }
      if (bodyStr) {
        lines.push(`    .body(${JSON.stringify(bodyStr)})`);
      }
      lines.push(`    .send()`);
      lines.push(`    .await?;`);
      lines.push(`println!("{} {}", res.status(), res.text().await?);`);
      return lines.join('\n');
    }

    case 'php-curl': {
      const lines = [
        `<?php`,
        `$ch = curl_init(${JSON.stringify(url)});`,
        `curl_setopt($ch, CURLOPT_CUSTOMREQUEST, ${JSON.stringify(method)});`,
        `curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);`,
      ];
      if (headerEntries.length > 0) {
        const hdrs = headerEntries.map(([k, v]) => `  ${JSON.stringify(`${k}: ${v}`)}`).join(',\n');
        lines.push(`curl_setopt($ch, CURLOPT_HTTPHEADER, [\n${hdrs}\n]);`);
      }
      if (bodyStr) {
        lines.push(`curl_setopt($ch, CURLOPT_POSTFIELDS, ${JSON.stringify(bodyStr)});`);
      }
      lines.push(`$response = curl_exec($ch);`);
      lines.push(`curl_close($ch);`);
      lines.push(`echo $response;`);
      return lines.join('\n');
    }

    case 'java-httpclient': {
      const lines = [
        `HttpClient client = HttpClient.newHttpClient();`,
        `HttpRequest request = HttpRequest.newBuilder()`,
        `    .uri(URI.create(${JSON.stringify(url)}))`,
        `    .method(${JSON.stringify(method)}, ${bodyStr ? `HttpRequest.BodyPublishers.ofString(${JSON.stringify(bodyStr)})` : 'HttpRequest.BodyPublishers.noBody()'})`,
      ];
      for (const [k, v] of headerEntries) {
        lines.push(`    .header(${JSON.stringify(k)}, ${JSON.stringify(v)})`);
      }
      lines.push(`    .build();`);
      lines.push(`HttpResponse<String> response = client.send(request, HttpResponse.BodyHandlers.ofString());`);
      lines.push(`System.out.println(response.statusCode() + " " + response.body());`);
      return lines.join('\n');
    }

    default:
      return generateCodeSnippet(req, 'curl', vars, inheritedAuth);
  }
}

export function generatePipelineConfig({ provider, collectionFile = 'collections/api.postman_collection.json', envFile = 'environments/prod.json', iterations = 1, bail = true, scheduleCron = '0 */6 * * *' }) {
  const cliCmd = `npx veridian run ${collectionFile}${envFile ? ` -e ${envFile}` : ''} --iteration-count ${iterations} --reporters cli,junit --reporter-junit-export junit-report.xml${bail ? ' --bail' : ''}`;

  if (provider === 'cli') {
    return cliCmd;
  }

  if (provider === 'github-actions') {
    return `name: Veridian API Test Pipeline

on:
  push:
    branches: [ main ]
  pull_request:
    branches: [ main ]
  schedule:
    - cron: '${scheduleCron}'
  workflow_dispatch:

jobs:
  api-contract-tests:
    runs-on: ubuntu-latest
    steps:
      - name: Checkout repository
        uses: actions/checkout@v4

      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: '22'

      - name: Install Veridian CLI
        run: npm ci

      - name: Run API Collection & Assertions
        run: ${cliCmd}

      - name: Publish JUnit Test Report
        if: always()
        uses: actions/upload-artifact@v4
        with:
          name: veridian-junit-report
          path: junit-report.xml
`;
  }

  if (provider === 'gitlab-ci') {
    return `stages:
  - test

veridian_api_tests:
  stage: test
  image: node:22-alpine
  script:
    - npm ci
    - ${cliCmd}
  artifacts:
    when: always
    reports:
      junit: junit-report.xml
`;
  }

  if (provider === 'jenkins') {
    return `pipeline {
  agent { docker { image 'node:22-alpine' } }
  triggers {
    cron('${scheduleCron}')
  }
  stages {
    stage('Install') {
      steps {
        sh 'npm ci'
      }
    }
    stage('API Tests') {
      steps {
        sh '${cliCmd}'
      }
    }
  }
  post {
    always {
      junit 'junit-report.xml'
    }
  }
}
`;
  }

  return cliCmd;
}

export function generateMarkdownDocs(collection, vars = {}) {
  const flat = flattenCollectionItems(collection.items || []);
  const lines = [
    `# ${collection.name || 'API Documentation'}`,
    ``,
    `**Version:** \`v${collection.version || '1.0.0'}\``,
    ``,
    collection.description || 'Auto-generated interactive API reference.',
    ``,
    `---`,
    ``,
    `## Table of Contents`,
    ...flat.map((r, i) => `${i + 1}. \`${r.method}\` [${r.name}](#endpoint-${i + 1})`),
    ``,
    `---`,
    ``,
  ];

  flat.forEach((r, i) => {
    lines.push(`<a id="endpoint-${i + 1}"></a>`);
    lines.push(`## ${i + 1}. ${r.name}`);
    if (r.folderPath) lines.push(`*Folder: ${r.folderPath}*`);
    lines.push(``);
    lines.push(`\`${r.method} ${r.url}\``);
    lines.push(``);
    if (r.description) {
      lines.push(r.description);
      lines.push(``);
    }
    if (r.params?.length) {
      lines.push(`### Query Parameters`);
      lines.push(`| Parameter | Example | Enabled |`);
      lines.push(`| --- | --- | --- |`);
      for (const p of r.params) {
        lines.push(`| \`${p.key}\` | \`${p.value}\` | ${p.enabled !== false ? 'Yes' : 'No'} |`);
      }
      lines.push(``);
    }
    if (r.headers?.length) {
      lines.push(`### Headers`);
      lines.push(`| Header | Value |`);
      lines.push(`| --- | --- |`);
      for (const h of r.headers) {
        lines.push(`| \`${h.key}\` | \`${h.value}\` |`);
      }
      lines.push(``);
    }
    lines.push(`### cURL Example`);
    lines.push('```bash');
    lines.push(generateCodeSnippet(r, 'curl', vars, collection.auth));
    lines.push('```');
    lines.push(``);
  });

  return lines.join('\n');
}
