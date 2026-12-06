import js from "@eslint/js";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["dist/", "coverage/"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      // `{}` is the SDK's own default for `Include` type parameters.
      "@typescript-eslint/no-empty-object-type": "off",
    },
  },
);
