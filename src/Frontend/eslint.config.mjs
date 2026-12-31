import globals from "globals";
import pluginJs from "@eslint/js";
import tseslint from "typescript-eslint";
import pluginVue from "eslint-plugin-vue";
import eslintPluginPrettierRecommended from "eslint-plugin-prettier/recommended";
import noRawFetch from "./eslint-rules/no-raw-fetch.ts";

const localPlugin = {
  rules: {
    "no-raw-fetch": noRawFetch,
  },
};

// Configure console rule: error in CI to catch leftover debug calls before merge,
// off locally so developers get no IDE warnings and can use console freely during development.
const consoleRuleSeverity = process.env.CI === "true" ? "error" : "off";

export default tseslint.config(
  {
    ignores: ["node_modules/**", "dist/**", "public/js/app.constants.js", "public/extensions/**", "extension-sdk/dist/**"],
  },
  {
    files: ["**/*.{js,mjs,ts,vue}"],
    languageOptions: { globals: globals.browser, ecmaVersion: "latest", parserOptions: { parser: tseslint.parser } },
    plugins: {
      local: localPlugin,
    },
    extends: [pluginJs.configs.recommended, ...tseslint.configs.recommended, ...pluginVue.configs["flat/essential"], eslintPluginPrettierRecommended],
    rules: {
      "no-duplicate-imports": "error",
      "require-await": "error",
      "no-await-in-loop": "warn",
      "prefer-rest-params": "error",
      "prefer-spread": "error",
      "no-var": "error",
      "prefer-const": "error",
      eqeqeq: ["error", "smart"],
      "no-throw-literal": "warn",
      "local/no-raw-fetch": "error",
      "no-console": consoleRuleSeverity,
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "bootstrap",
              importNames: ["Modal", "Offcanvas"],
              message: "Its backdrop is attached to body and renders above the content area's stacking context. Use ModalDialog, or showModal from useModalDialog for your own <dialog>. See docs/frontend/navigation-shell.md#stacking.",
            },
          ],
        },
      ],
      "no-restricted-syntax": [
        "error",
        {
          selector: "CallExpression[callee.property.name='showModal'][arguments.length=0]",
          message: "Use ModalDialog, or showModal from useModalDialog, so toasts stay usable over the dialog. See docs/frontend/toasts.md.",
        },
        {
          selector: "CallExpression[callee.property.name=/^(showPopover|togglePopover)$/]",
          message: "A popover outside the topmost modal dialog cannot be clicked or focused while that dialog is open. Use a toast or a shared component. See docs/frontend/toasts.md.",
        },
      ],
      "vue/no-restricted-static-attribute": ["error", { key: "popover", message: "A popover outside the topmost modal dialog cannot be clicked or focused while that dialog is open. Use a toast or a shared component. See docs/frontend/toasts.md." }],
      "vue/no-restricted-v-bind": ["error", { argument: "popover", message: "A popover outside the topmost modal dialog cannot be clicked or focused while that dialog is open. Use a toast or a shared component. See docs/frontend/toasts.md." }],
      "vue/no-v-html": ["error"],
    },
  },
  {
    files: ["src/composables/modalDialog.ts", "src/components/toast/ToastContainer.vue"],
    rules: {
      "no-restricted-syntax": "off",
      "vue/no-restricted-v-bind": "off",
    },
  },
  {
    files: ["src/**/*.vue"],
    rules: {
      "no-restricted-properties": [
        "error",
        ...["getElementById", "querySelector", "querySelectorAll", "getElementsByClassName"].map((property) => ({
          object: "document",
          property,
          message: "Use a template ref (useTemplateRef), defineExpose on the child, or an emit to the parent that owns the element.",
        })),
      ],
    },
  }
);
