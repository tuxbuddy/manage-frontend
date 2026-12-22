import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FlatCompat } from '@eslint/eslintrc';

// ESLint 10 只支持 flat config：用 FlatCompat 等价承载原 .eslintrc 的全部规则与 overrides
// （airbnb-base / prettier / @typescript-eslint recommended / vue essential）。
const __dirname = dirname(fileURLToPath(import.meta.url));
const compat = new FlatCompat({ baseDirectory: __dirname });

const legacy = {
  "extends": [
    "airbnb-base",
    "prettier",
    "plugin:@typescript-eslint/recommended",
    "plugin:vue/essential"
  ],
  "ignorePatterns": [
    "dist",
    "node_modules",
    "src/manage/api/generated"
  ],
  "env": {
    "browser": true,
    "node": true,
    "jest": true,
    "es6": true
  },
  "globals": {
    "cy": "readonly"
  },
  "plugins": [
    "vue",
    "@typescript-eslint"
  ],
  "parserOptions": {
    "parser": "@typescript-eslint/parser",
    "sourceType": "module",
    "allowImportExportEverywhere": true,
    "ecmaFeatures": {
      "jsx": true
    }
  },
  "rules": {
    "@typescript-eslint/ban-ts-ignore": 0,
    "@typescript-eslint/no-explicit-any": 0,
    "@typescript-eslint/no-require-imports": 0,
    "@typescript-eslint/no-var-requires": 0,
    "@typescript-eslint/prefer-for-of": 0,
    "@typescript-eslint/explicit-function-return-type": 0,
    "@typescript-eslint/explicit-module-boundary-types": 0,
    "semi": [
      2,
      "always"
    ],
    "import/no-extraneous-dependencies": 0,
    "import/extensions": 0,
    "import/no-unresolved": 0,
    "indent": [
      2,
      2
    ],
    "camelcase": 0,
    "class-methods-use-this": 0,
    "new-cap": 0,
    "no-new": 1,
    "no-shadow": 0,
    "no-console": 0,
    "no-underscore-dangle": 0,
    "no-confusing-arrow": 0,
    "no-plusplus": [
      "error",
      {
        "allowForLoopAfterthoughts": true
      }
    ],
    "no-param-reassign": 0,
    "func-style": 0,
    "prefer-default-export": 0,
    "max-len": 0,
    "consistent-return": 0
  },
  "overrides": [
    {
      "files": [
        "*.vue"
      ],
      // Node 的 globalReturn 会额外建立函数作用域，导致 Vue 模板引用与 script setup 变量无法对应。
      "parserOptions": { "ecmaFeatures": { "globalReturn": false } },
      "rules": {
        "vue/return-in-computed-property": 1,
        "vue/order-in-components": 2,
        "vue/component-name-in-template-casing": [
          2,
          "kebab-case"
        ],
        "vue/require-default-prop": 0,
        "@typescript-eslint/explicit-module-boundary-types": "off",
        "import/order": "off"
      }
    },
    {
      "files": [
        "src/*",
        "*.js"
      ],
      "rules": {
        "no-var-requires": 0,
        "no-console": 0,
        "no-unused-expressions": 0,
        "@typescript-eslint/explicit-module-boundary-types": "off",
        "import/order": "off"
      }
    },
    {
      "files": [
        "src/pages/repository/**/*.{ts,vue}",
        "src/service/repository.ts"
      ],
      "rules": {
        "max-lines-per-function": [
          "error",
          80
        ],
        "max-statements": [
          "error",
          80
        ],
        "complexity": [
          "error",
          20
        ],
        "max-len": [
          "error",
          120
        ]
      }
    }
  ]
};

export default [
  { ignores: legacy.ignorePatterns },
  ...compat.config(legacy),
];
