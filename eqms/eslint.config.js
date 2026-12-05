// Architecture rules only (bulletproof-react, see .claude/skills/bulletproof-react-architecture):
// code flows one way, shared -> features -> app. Breaking that is an error; one feature importing another is a
// warning, to be composed in src/app instead. No style or other rules are switched on here.
import fs from 'node:fs';
import tseslint from 'typescript-eslint';
import importX from 'eslint-plugin-import-x';
import reactHooks from 'eslint-plugin-react-hooks';
import { createTypeScriptImportResolver } from 'eslint-import-resolver-typescript';

const SHARED = ['components', 'hooks', 'lib', 'types', 'utils', 'config', 'api', 'i18n', 'contexts', 'styles', 'assets'];
const features = fs.readdirSync('src/features', { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name);

// Document Control types that src/api/documents.ts and publishingTemplates.ts still read from the feature
// (they are tied to feature components); kept as named exceptions until those types are moved.
const DOCUMENT_TYPE_EXCEPTIONS = [
  './documents/document-list/documentList.types.ts',
  './documents/controlled-copies/controlledCopies.types.ts',
  './documents/document-revisions/detail-revision/detailRevision.types.ts',
  './documents/publishing/publishing.types.ts',
];

export default tseslint.config(
  { ignores: ['dist/**', 'node_modules/**', 'src/components/ui/beui/**'] },
  {
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/**/__tests__/**', 'src/**/*.test.{ts,tsx}'],
    // react-hooks and @typescript-eslint are loaded only so the eslint-disable comments already in the code name known
    // rules; none of their rules is switched on here.
    linterOptions: { reportUnusedDisableDirectives: 'off' },
    languageOptions: { parser: tseslint.parser, parserOptions: { ecmaFeatures: { jsx: true } } },
    plugins: { 'import-x': importX, 'react-hooks': reactHooks, '@typescript-eslint': tseslint.plugin },
    settings: { 'import-x/resolver-next': [createTypeScriptImportResolver({ project: './tsconfig.json' })] },
    rules: {
      'import-x/no-restricted-paths': ['error', {
        zones: [
          { target: './src/features', from: './src/app', message: 'A feature must not import from src/app.' },
          { target: SHARED.filter((d) => d !== 'api').map((d) => `./src/${d}`), from: ['./src/features', './src/app'], message: 'Shared code must not import features or the app.' },
          { target: './src/api', from: './src/features', except: DOCUMENT_TYPE_EXCEPTIONS, message: 'Shared API must not import features.' },
          { target: './src/api', from: './src/app', message: 'Shared API must not import the app.' },
        ],
      }],
    },
  },
  ...features.map((feature) => ({
    files: [`src/features/${feature}/**/*.{ts,tsx}`],
    ignores: ['src/**/__tests__/**', 'src/**/*.test.{ts,tsx}'],
    rules: {
      'no-restricted-imports': ['warn', {
        patterns: [{ group: ['@/features/*', `!@/features/${feature}`, `!@/features/${feature}/**`], message: 'Cross-feature import: compose features in src/app instead.' }],
      }],
    },
  })),
);
