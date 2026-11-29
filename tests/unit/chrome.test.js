// @vitest-environment node
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createServer } from 'node:net';
import { join } from 'node:path';
import {
  DEFAULT_URL,
  DEFAULT_DEBUG_PORT,
  resolvePaths,
  parseArgs,
  buildChromeArgs,
  resolvePlatform,
  findFreePort,
  isPortFree,
  ensureBrowser,
  profileLockPid,
  isProfileInUse,
  parseSavedPort,
} from '../../scripts/chrome.mjs';

const ROOT = join('/projeto', 'worktree-74');
const HOME = join('/home', 'dev');

describe('resolvePaths', () => {
  it('guarda o perfil e a extensão dentro da worktree', () => {
    const paths = resolvePaths({ root: ROOT, home: HOME, env: {} });
    expect(paths.profileDir).toBe(join(ROOT, '.chrome', 'profile'));
    expect(paths.extensionDir).toBe(join(ROOT, 'dist', 'extension'));
  });

  it('instala o navegador uma vez por máquina, fora da worktree', () => {
    const { browserCacheDir } = resolvePaths({ root: ROOT, home: HOME, env: {} });
    expect(browserCacheDir).toBe(join(HOME, '.cache', 'helper-sghx', 'chrome'));
    expect(browserCacheDir.startsWith(ROOT)).toBe(false);
  });

  it('aceita HELPER_SGHX_CHROME_CACHE para trocar a pasta do navegador', () => {
    const env = { HELPER_SGHX_CHROME_CACHE: join('/opt', 'cft') };
    expect(resolvePaths({ root: ROOT, home: HOME, env }).browserCacheDir).toBe(join('/opt', 'cft'));
  });
});

describe('parseArgs', () => {
  it('sem argumentos usa a URL do SGHx e a porta de depuração padrão', () => {
    expect(parseArgs([])).toEqual({ url: DEFAULT_URL, port: null });
    expect(DEFAULT_URL).toBe('https://upajacana.smsprefeiturasp.com.br/sistema');
    expect(DEFAULT_DEBUG_PORT).toBe(9333);
  });

  it('aceita uma URL http(s) opcional', () => {
    expect(parseArgs(['https://exemplo.com/a?b=1']).url).toBe('https://exemplo.com/a?b=1');
    expect(parseArgs(['http://localhost:8080/']).url).toBe('http://localhost:8080/');
  });

  it.each(['file:///etc/passwd', 'javascript:alert(1)', 'chrome://settings', 'qualquer texto'])(
    'recusa URL inválida ou fora de http(s): %s',
    (arg) => {
      expect(() => parseArgs([arg])).toThrow(/URL inválida/);
    },
  );

  it('aceita --port=N e --port N', () => {
    expect(parseArgs(['--port=9340']).port).toBe(9340);
    expect(parseArgs(['--port', '9341', 'https://exemplo.com/'])).toEqual({ url: 'https://exemplo.com/', port: 9341 });
  });

  it.each(['abc', '80', '70000', '9333.5', ''])('recusa porta inválida: "%s"', (value) => {
    expect(() => parseArgs([`--port=${value}`])).toThrow(/Porta inválida/);
  });

  it('recusa opção desconhecida e mais de uma URL', () => {
    expect(() => parseArgs(['--headless'])).toThrow(/Opção desconhecida/);
    expect(() => parseArgs(['https://a.com/', 'https://b.com/'])).toThrow(/uma URL/);
  });
});

describe('buildChromeArgs', () => {
  const base = { profileDir: '/p', extensionDir: '/e', url: 'https://exemplo.com/', debugPort: 9333 };

  it('carrega a extensão com perfil próprio, porta de depuração local e a URL por último', () => {
    const args = buildChromeArgs(base);
    expect(args).toEqual([
      '--user-data-dir=/p',
      '--load-extension=/e',
      '--remote-debugging-port=9333',
      '--no-first-run',
      '--no-default-browser-check',
      'https://exemplo.com/',
    ]);
  });

  it('nunca expõe a depuração para a rede', () => {
    expect(buildChromeArgs(base).some((a) => a.startsWith('--remote-debugging-address'))).toBe(false);
  });

  it('não altera o objeto recebido', () => {
    const input = Object.freeze({ ...base });
    expect(() => buildChromeArgs(input)).not.toThrow();
  });
});

describe('resolvePlatform', () => {
  it.each(['mac', 'mac_arm', 'linux', 'linux_arm', 'win32', 'win64'])('devolve a plataforma detectada: %s', (p) => {
    expect(resolvePlatform(() => p)).toBe(p);
  });

  it('falha com mensagem clara quando a plataforma não é suportada', () => {
    expect(() => resolvePlatform(() => undefined)).toThrow(/Plataforma não suportada/);
  });
});

describe('findFreePort', () => {
  it('usa a porta inicial quando está livre', async () => {
    expect(await findFreePort({ start: 9333, isFree: async () => true })).toBe(9333);
  });

  it('pula portas ocupadas (outra worktree já aberta)', async () => {
    const busy = new Set([9333, 9334]);
    expect(await findFreePort({ start: 9333, isFree: async (p) => !busy.has(p) })).toBe(9335);
  });

  it('desiste após o limite de tentativas', async () => {
    await expect(findFreePort({ start: 9333, attempts: 3, isFree: async () => false })).rejects.toThrow(
      /Nenhuma porta livre entre 9333 e 9335/,
    );
  });
});

describe('isPortFree', () => {
  let server;
  afterEach(() => new Promise((done) => (server ? server.close(() => done()) : done())));

  it('detecta porta ocupada e livre em 127.0.0.1', async () => {
    server = createServer();
    await new Promise((done) => server.listen(0, '127.0.0.1', done));
    const { port } = server.address();
    expect(await isPortFree(port)).toBe(false);
    await new Promise((done) => server.close(done));
    server = null;
    expect(await isPortFree(port)).toBe(true);
  });
});

describe('ensureBrowser', () => {
  const target = { cacheDir: '/cache', platform: 'mac_arm' };

  function fakeDeps(overrides = {}) {
    return {
      resolveBuildId: vi.fn(async () => '150.0.1.0'),
      computeExecutablePath: vi.fn(({ buildId }) => `/cache/chrome/${buildId}/chrome`),
      install: vi.fn(async ({ buildId }) => ({ executablePath: `/cache/chrome/${buildId}/chrome` })),
      getInstalledBrowsers: vi.fn(async () => []),
      exists: vi.fn(() => false),
      log: vi.fn(),
      ...overrides,
    };
  }

  it('usa o navegador já instalado sem baixar', async () => {
    const deps = fakeDeps({ exists: () => true });
    expect(await ensureBrowser(target, deps)).toBe('/cache/chrome/150.0.1.0/chrome');
    expect(deps.install).not.toHaveBeenCalled();
  });

  it('baixa a versão estável quando falta', async () => {
    const deps = fakeDeps();
    expect(await ensureBrowser(target, deps)).toBe('/cache/chrome/150.0.1.0/chrome');
    expect(deps.install).toHaveBeenCalledWith(
      expect.objectContaining({ cacheDir: '/cache', platform: 'mac_arm', buildId: '150.0.1.0' }),
    );
  });

  it('sem internet, usa a versão mais nova já instalada', async () => {
    const deps = fakeDeps({
      resolveBuildId: async () => {
        throw new Error('getaddrinfo ENOTFOUND');
      },
      getInstalledBrowsers: async () => [
        { browser: 'chrome', platform: 'mac_arm', buildId: '149.0.9.0', executablePath: '/c/149' },
        { browser: 'chrome', platform: 'mac_arm', buildId: '150.0.2.0', executablePath: '/c/150' },
        { browser: 'chromedriver', platform: 'mac_arm', buildId: '151.0.0.0', executablePath: '/d/151' },
        { browser: 'chrome', platform: 'linux', buildId: '152.0.0.0', executablePath: '/l/152' },
      ],
    });
    expect(await ensureBrowser(target, deps)).toBe('/c/150');
    expect(deps.install).not.toHaveBeenCalled();
  });

  it('sem internet e sem navegador instalado, falha com mensagem clara', async () => {
    const deps = fakeDeps({
      resolveBuildId: async () => {
        throw new Error('getaddrinfo ENOTFOUND');
      },
    });
    await expect(ensureBrowser(target, deps)).rejects.toThrow(/Não foi possível baixar o Chrome for Testing/);
  });
});

describe('perfil já aberto (2ª execução na mesma worktree)', () => {
  it('lê o PID do SingletonLock do Chrome (host-PID)', () => {
    expect(profileLockPid('Gabriels-MBP.local-66410')).toBe(66410);
    expect(profileLockPid('meu-host-com-hifens-123')).toBe(123);
    expect(profileLockPid('lixo')).toBeNull();
  });

  it('considera o perfil em uso quando o PID do lock está vivo', () => {
    const readlink = () => 'host-66410';
    expect(isProfileInUse({ profileDir: '/p', readlink, isAlive: (pid) => pid === 66410 })).toBe(true);
    expect(isProfileInUse({ profileDir: '/p', readlink, isAlive: () => false })).toBe(false);
  });

  it('procura o lock dentro do perfil', () => {
    const readlink = vi.fn(() => 'host-1');
    isProfileInUse({ profileDir: '/p', readlink, isAlive: () => true });
    expect(readlink).toHaveBeenCalledWith(join('/p', 'SingletonLock'));
  });

  it('sem lock (Chrome fechado ou Windows) o perfil está livre', () => {
    const readlink = () => {
      throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' });
    };
    expect(isProfileInUse({ profileDir: '/p', readlink, isAlive: () => true })).toBe(false);
  });

  it('lê a porta de depuração salva na 1ª execução', () => {
    expect(parseSavedPort('9334\n')).toBe(9334);
    expect(parseSavedPort('abc')).toBeNull();
    expect(parseSavedPort('')).toBeNull();
    expect(parseSavedPort('80')).toBeNull();
  });
});
