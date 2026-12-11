import js from '@eslint/js'
import tseslint from 'typescript-eslint'
import globals from 'globals'
import eslintPluginPrettierRecommended from 'eslint-plugin-prettier/recommended'

const PERSISTENCE_FILES = [
  'src/**/*.repository.ts',
  'src/**/*.model.ts',
  'src/core/persistence/**',
  'src/config/mongodb.config.ts',
  'src/scripts/**'
]

const ONLY_THE_REPOSITORY = 'Only repositories, models and core/persistence use Mongoose; call the repository instead.'

const PERSISTENCE_IMPORTS = {
  paths: ['mongoose', 'mongodb', 'bson'].map((name) => ({ name, message: ONLY_THE_REPOSITORY })),
  patterns: [{ group: ['**/*.model'], allowTypeImports: true, message: ONLY_THE_REPOSITORY }]
}

const POPULATE_NEEDS_SELECT = 'Give this populate a select (docs/03-architecture/03-data-persistence.md, 3.7).'
const POPULATE_TOO_DEEP =
  'A populate deeper than two levels is not allowed (docs/03-architecture/03-data-persistence.md, 3.7).'
const POPULATE_OPTION = "Property[key.name='populate']"
const POPULATE_CALL = "CallExpression[callee.property.name='populate']"
const WITHOUT_SELECT = "ObjectExpression:not(:has(> Property[key.name='select']))"

const POPULATE_RULES = [
  { selector: `${POPULATE_OPTION} > Literal`, message: POPULATE_NEEDS_SELECT },
  { selector: `${POPULATE_OPTION} > ArrayExpression > Literal`, message: POPULATE_NEEDS_SELECT },
  { selector: `${POPULATE_OPTION} > ${WITHOUT_SELECT}`, message: POPULATE_NEEDS_SELECT },
  { selector: `${POPULATE_OPTION} > ArrayExpression > ${WITHOUT_SELECT}`, message: POPULATE_NEEDS_SELECT },
  { selector: `${POPULATE_CALL}[arguments.length=1] > Literal`, message: POPULATE_NEEDS_SELECT },
  { selector: `${POPULATE_CALL}[arguments.length=1] > ${WITHOUT_SELECT}`, message: POPULATE_NEEDS_SELECT },
  { selector: `${POPULATE_OPTION} ${POPULATE_OPTION} ${POPULATE_OPTION}`, message: POPULATE_TOO_DEEP },
  { selector: `${POPULATE_CALL} ${POPULATE_OPTION} ${POPULATE_OPTION}`, message: POPULATE_TOO_DEEP }
]

export default tseslint.config(
  {
    ignores: ['dist', 'node_modules', 'bin', 'build']
  },

  js.configs.recommended,
  ...tseslint.configs.recommended,
  eslintPluginPrettierRecommended,

  {
    files: ['**/*.cjs'],
    languageOptions: { sourceType: 'commonjs', globals: { ...globals.node } }
  },

  {
    files: ['**/*.ts', '**/*.mts'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: {
        ...globals.node
      }
    },
    rules: {
      '@typescript-eslint/no-unused-vars': ['warn', { argsIgnorePattern: '^_' }],
      'no-unused-vars': 'off',
      'no-console': 'off',
      'prefer-const': 'off',
      '@typescript-eslint/no-explicit-any': 'warn',

      'prettier/prettier': 'warn'
    }
  },

  {
    files: ['src/**/*.ts'],
    // Tests build model-shaped values and ObjectIds on purpose; the layering rule is for the code that runs
    ignores: [...PERSISTENCE_FILES, 'src/**/*.test.ts'],
    rules: { '@typescript-eslint/no-restricted-imports': ['error', PERSISTENCE_IMPORTS] }
  },

  {
    files: ['src/modules/**/*.ts'],
    rules: { 'no-restricted-syntax': ['warn', ...POPULATE_RULES] }
  }
)
