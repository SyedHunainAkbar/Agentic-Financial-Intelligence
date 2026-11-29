import { dirname } from "path";
import { fileURLToPath } from "url";
import { FlatCompat } from "@eslint/eslintrc";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const compat = new FlatCompat({ baseDirectory: __dirname });

const eslintConfig = [
  ...compat.extends("next/core-web-vitals", "next/typescript"),
  {
    rules: {
      // Postgres rows cross the boundary as untyped JSON; `any` is the
      // deliberate convention in lib/queries.ts and the row-mapping helpers.
      "@typescript-eslint/no-explicit-any": "off",
      // Apostrophes in UI copy are intentional and readable as-is.
      "react/no-unescaped-entities": "off",
      // Allow the `{ omit, ...rest }` key-stripping pattern and _-prefixed args.
      "@typescript-eslint/no-unused-vars": [
        "error",
        { ignoreRestSiblings: true, argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
    },
  },
  {
    ignores: [".next/**", "node_modules/**", "next-env.d.ts", "src/**/*.test.ts"],
  },
];

export default eslintConfig;
