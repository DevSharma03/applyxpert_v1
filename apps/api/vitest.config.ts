import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

// swc (not esbuild) so emitDecoratorMetadata works for Nest DI and DTO validation.
export default defineConfig({
  test: { include: ['src/**/*.spec.ts', 'test/**/*.spec.ts'], globals: true, environment: 'node' },
  plugins: [swc.vite({ module: { type: 'es6' }, jsc: { target: 'es2022', parser: { syntax: 'typescript', decorators: true }, transform: { legacyDecorator: true, decoratorMetadata: true } } })],
});
