// GraphQL Codegen for the web app. Reads the API's schema and every `graphql(...)` call in src/,
// and generates typed documents into src/gql/ (git-ignored). Queries are then checked against
// the real schema: renaming a field the web uses makes `npm run typecheck` fail.
import type { CodegenConfig } from '@graphql-codegen/cli';

const config: CodegenConfig = {
  schema: '../api/src/graphql/schema.graphql',
  documents: ['src/**/*.{ts,tsx}', '!src/gql/**/*'],
  ignoreNoDocuments: true,
  generates: {
    './src/gql/': {
      preset: 'client',
      presetConfig: {
        // Plain result types for now. Fragment masking can be turned on when components start
        // declaring their own fragments (Phase 2).
        fragmentMasking: false,
      },
      config: {
        useTypeImports: true,
        enumsAsTypes: true,
        // The API's custom scalars: a Date is a 'YYYY-MM-DD' string.
        scalars: { Date: 'string' },
      },
    },
  },
};

export default config;
