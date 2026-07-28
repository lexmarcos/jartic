import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist'] },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      ecmaVersion: 2022,
      globals: globals.browser,
    },
    plugins: {
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
    },
  },
  {
    // A camada de View é puramente declarativa: nada de hooks nem de estado.
    files: ['**/*.view.tsx'],
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'no-restricted-syntax': [
        'error',
        {
          selector:
            "CallExpression[callee.name=/^use(State|Effect|Memo|Callback|Reducer|Ref|Context)$/]",
          message: 'Views não podem usar hooks. Mova a lógica para o model.',
        },
        {
          selector: "CallExpression[callee.name='fetch']",
          message: 'Views não fazem requisições. Mova para o model.',
        },
      ],
    },
  },
);
