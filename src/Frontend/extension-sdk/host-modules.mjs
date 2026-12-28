// Replaces imports of modules that ServicePulse provides with reads from window.ServicePulse.
export function hostModules(modules) {
  const prefix = "\0servicepulse:";
  return {
    name: "servicepulse-host-modules",
    enforce: "pre",
    resolveId(id) {
      if (Object.hasOwn(modules, id)) return prefix + id;
    },
    load(id) {
      if (!id.startsWith(prefix)) return;
      const { global, names } = modules[id.slice(prefix.length)];
      const exported = names.filter((name) => name !== "default" && name !== "module.exports");
      return `export const { ${exported.join(", ")} } = window.ServicePulse.${global};`;
    },
  };
}
