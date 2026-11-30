// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import config from '../../vitest.config.js';

const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));
const ci = readFileSync(new URL('../../.github/workflows/ci.yml', import.meta.url), 'utf8');
const COVERAGE_MIN = 80;

describe('qualidade: cobertura e lint (#68)', () => {
  it('npm run test:coverage existe e roda a cobertura', () => {
    expect(pkg.scripts['test:coverage']).toMatch(/--coverage/);
  });

  it('@vitest/coverage-v8 é dependência de desenvolvimento do projeto', () => {
    expect(pkg.devDependencies['@vitest/coverage-v8']).toBeDefined();
  });

  it('exige 80% de linhas, funções, ramos e instruções', () => {
    const thresholds = config.test.coverage.thresholds;
    for (const metric of ['lines', 'functions', 'branches', 'statements']) {
      expect(thresholds[metric]).toBe(COVERAGE_MIN);
    }
  });

  it('npm run lint existe e há configuração do ESLint (flat config)', () => {
    expect(pkg.scripts.lint).toBeDefined();
    expect(existsSync(new URL('../../eslint.config.js', import.meta.url))).toBe(true);
  });

  it('o CI roda lint e cobertura (o job continua se chamando "test")', () => {
    expect(ci).toMatch(/npm run lint/);
    expect(ci).toMatch(/npm run test:coverage/);
    expect(ci).toMatch(/^ {2}test:$/m);
    expect(ci).toMatch(/^ {4}name: test$/m);
  });
});
