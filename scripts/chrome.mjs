// Abre o Chrome for Testing (aceita --load-extension, ao contrário do Chrome oficial 137+)
// com dist/extension/ carregada, perfil próprio da worktree e porta de depuração local.
// Uso: npm run chrome [-- <url>] [-- --port=N]
//
// - Navegador: baixado uma vez por máquina em ~/.cache/helper-sghx/chrome
//   (ou HELPER_SGHX_CHROME_CACHE). Não guarda dados de ninguém.
// - Perfil: <worktree>/.chrome/profile (cookies e sessão do SGHx; ignorado pelo git,
//   apagado junto com a worktree).
import {
  Browser,
  BrowserTag,
  computeExecutablePath,
  detectBrowserPlatform,
  getInstalledBrowsers,
  getVersionComparator,
  install,
  resolveBuildId,
} from '@puppeteer/browsers';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createServer } from 'node:net';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from './build.mjs';

export const DEFAULT_URL = 'https://upajacana.smsprefeiturasp.com.br/sistema';
export const DEFAULT_DEBUG_PORT = 9333;
/** Quantas portas tentar a partir da padrão (uma por worktree aberta ao mesmo tempo). */
export const PORT_ATTEMPTS = 20;
const MIN_PORT = 1024;
const MAX_PORT = 65535;
const LOOPBACK = '127.0.0.1';
const ALLOWED_PROTOCOLS = new Set(['http:', 'https:']);

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));

/**
 * @param {{ root: string, home: string, env: Record<string, string | undefined> }} input
 * @returns {{ browserCacheDir: string, profileDir: string, extensionDir: string }}
 */
export function resolvePaths({ root, home, env }) {
  return {
    browserCacheDir: env.HELPER_SGHX_CHROME_CACHE || join(home, '.cache', 'helper-sghx', 'chrome'),
    profileDir: join(root, '.chrome', 'profile'),
    extensionDir: join(root, 'dist', 'extension'),
  };
}

/** @param {string} value @returns {string} */
function parseUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`URL inválida: "${value}". Use um endereço http:// ou https://.`);
  }
  if (!ALLOWED_PROTOCOLS.has(url.protocol)) {
    throw new Error(`URL inválida: "${value}". Só http:// e https:// são aceitos.`);
  }
  return value;
}

/** @param {string | undefined} value @returns {number} */
function parsePort(value) {
  const port = Number(value);
  if (!/^\d+$/.test(value ?? '') || port < MIN_PORT || port > MAX_PORT) {
    throw new Error(`Porta inválida: "${value ?? ''}". Use um número entre ${MIN_PORT} e ${MAX_PORT}.`);
  }
  return port;
}

/**
 * Lê os argumentos de `npm run chrome -- [url] [--port=N | --port N]`.
 * @param {ReadonlyArray<string>} argv
 * @returns {{ url: string, port: number | null }}
 */
export function parseArgs(argv) {
  const urls = [];
  let port = null;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--port') {
      i += 1;
      port = parsePort(argv[i]);
    } else if (arg.startsWith('--port=')) {
      port = parsePort(arg.slice('--port='.length));
    } else if (arg.startsWith('--')) {
      throw new Error(`Opção desconhecida: ${arg}. Uso: npm run chrome -- [url] [--port=N]`);
    } else {
      urls.push(parseUrl(arg));
    }
  }
  if (urls.length > 1) throw new Error('Informe no máximo uma URL.');
  return { url: urls[0] ?? DEFAULT_URL, port };
}

/**
 * A depuração remota fica só em 127.0.0.1 (padrão do Chrome): nunca exposta à rede.
 * @param {{ profileDir: string, extensionDir: string, url: string, debugPort: number }} input
 * @returns {string[]}
 */
export function buildChromeArgs({ profileDir, extensionDir, url, debugPort }) {
  return [
    `--user-data-dir=${profileDir}`,
    `--load-extension=${extensionDir}`,
    `--remote-debugging-port=${debugPort}`,
    '--no-first-run',
    '--no-default-browser-check',
    url,
  ];
}

/**
 * @param {() => string | undefined} detect
 * @returns {string}
 */
export function resolvePlatform(detect) {
  const platform = detect();
  if (!platform) {
    throw new Error('Plataforma não suportada pelo Chrome for Testing (use macOS, Linux ou Windows x64/arm64).');
  }
  return platform;
}

/** @param {number} port @returns {Promise<boolean>} */
export function isPortFree(port) {
  return new Promise((done) => {
    const server = createServer();
    server.once('error', () => done(false));
    server.listen(port, LOOPBACK, () => server.close(() => done(true)));
  });
}

/**
 * @param {{ start: number, isFree: (port: number) => Promise<boolean>, attempts?: number }} input
 * @returns {Promise<number>}
 */
export async function findFreePort({ start, isFree, attempts = PORT_ATTEMPTS }) {
  for (let port = start; port < start + attempts; port += 1) {
    if (await isFree(port)) return port;
  }
  throw new Error(`Nenhuma porta livre entre ${start} e ${start + attempts - 1}. Feche outro Chrome for Testing ou use --port=N.`);
}

/** Versão mais nova do Chrome já baixada para esta plataforma (uso offline). */
async function newestInstalled({ cacheDir, platform }, deps) {
  const installed = await deps.getInstalledBrowsers({ cacheDir });
  const compare = deps.compareVersions ?? getVersionComparator(Browser.CHROME);
  const candidates = installed
    .filter((b) => b.browser === Browser.CHROME && b.platform === platform)
    .toSorted((a, b) => compare(a.buildId, b.buildId));
  return candidates.at(-1)?.executablePath ?? null;
}

/**
 * Garante o Chrome for Testing estável no cache da máquina e devolve o executável.
 * @param {{ cacheDir: string, platform: string }} target
 * @param {object} deps funções de @puppeteer/browsers e do fs (injetadas nos testes)
 * @returns {Promise<string>}
 */
export async function ensureBrowser({ cacheDir, platform }, deps) {
  let buildId;
  try {
    buildId = await deps.resolveBuildId(Browser.CHROME, platform, BrowserTag.STABLE);
  } catch (error) {
    const fallback = await newestInstalled({ cacheDir, platform }, deps);
    if (fallback) return fallback;
    throw new Error(`Não foi possível baixar o Chrome for Testing (sem internet?): ${error.message}`);
  }
  const options = { browser: Browser.CHROME, buildId, cacheDir, platform };
  const executablePath = deps.computeExecutablePath(options);
  if (deps.exists(executablePath)) return executablePath;
  deps.log(`Baixando Chrome for Testing ${buildId} em ${cacheDir} (só na 1ª vez)...`);
  const installed = await deps.install(options);
  return installed.executablePath;
}

/** @returns {Promise<void>} resolve quando o processo do Chrome sobe; rejeita se não abrir. */
function launch(executablePath, args) {
  return new Promise((done, fail) => {
    const child = spawn(executablePath, args, { detached: true, stdio: 'ignore' });
    child.once('error', (error) => fail(new Error(`Não foi possível abrir o Chrome for Testing: ${error.message}`)));
    child.once('spawn', () => {
      child.unref();
      done();
    });
  });
}

async function main() {
  const { url, port } = parseArgs(process.argv.slice(2));
  const paths = resolvePaths({ root: ROOT, home: homedir(), env: process.env });
  const debugPort = port ?? (await findFreePort({ start: DEFAULT_DEBUG_PORT, isFree: isPortFree }));
  if (port && !(await isPortFree(port))) throw new Error(`Porta ${port} ocupada. Escolha outra com --port=N.`);

  await build();
  const platform = resolvePlatform(detectBrowserPlatform);
  const executablePath = await ensureBrowser(
    { cacheDir: paths.browserCacheDir, platform },
    { resolveBuildId, computeExecutablePath, install, getInstalledBrowsers, exists: existsSync, log: console.log },
  );
  await launch(executablePath, buildChromeArgs({ ...paths, url, debugPort }));
  console.log(
    [
      `Chrome for Testing aberto com a extensão (${paths.extensionDir}).`,
      `Perfil:   ${paths.profileDir}`,
      `DevTools: http://${LOOPBACK}:${debugPort}`,
      'Se este perfil já estava aberto, a extensão NÃO recarrega: use chrome://extensions → recarregar.',
    ].join('\n'),
  );
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    await main();
  } catch (error) {
    console.error(`npm run chrome: ${error.message}`);
    process.exitCode = 1;
  }
}
