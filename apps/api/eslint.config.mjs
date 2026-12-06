// Own config: typescript-eslint needs the TS 6 API; root keeps TS 7 for `tsc` only (typescript-eslint#10940).
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["**/node_modules/**", "dist/**", "coverage/**"] },
  { files: ["**/*.ts"], extends: [...tseslint.configs.recommended] },
);
