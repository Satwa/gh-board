// Fills the templates and the guide from a project's settings. A deliberately tiny syntax: `{{name}}` for a value,
// and `{{#if name}}` … `{{/if}}` to keep a block only when the value is truthy (no nesting). When both markers sit
// on their own lines, their lines go too, so YAML blocks stay clean. `${{ … }}` in GitHub workflow files is left
// alone, since names here never contain spaces.

export function render(text, vars) {
  const keep = (_, name, block) => (vars[name] ? block : '');
  return text
    .replace(/^\{\{#if (\w+)\}\}\n([\s\S]*?)^\{\{\/if\}\}\n?/gm, keep)
    .replace(/\{\{#if (\w+)\}\}([\s\S]*?)\{\{\/if\}\}/g, keep)
    .replace(/\{\{(\w+)\}\}/g, (match, name) => (name in vars ? String(vars[name]) : match));
}

const yamlString = (s) => JSON.stringify(s);

/** Values the templates and the guide read, derived from resolved settings. */
export function templateVars(config) {
  const full = config.preset === 'full';
  const layers = full ? config.contractLayers : [];
  return {
    decider: config.decider,
    Decider: config.decider.charAt(0).toUpperCase() + config.decider.slice(1), // at the start of a sentence
    full,
    light: !full,
    mergeByDecider: config.merge === 'decider',
    mergeByCoordinator: config.merge === 'coordinator',
    contractLayers: layers.length > 0,
    contractOptions: layers.map((l) => `        - label: ${yamlString(l)}`).join('\n'),
    contractChecklist: layers.map((l) => `- [ ] ${l}`).join('\n'),
    shared: full && Boolean(config.shared),
    sharedPackage: config.shared?.package ?? '',
    catalog: full && Boolean(config.catalog),
    catalogPath: config.catalog?.path ?? '',
    phases: config.phases,
    areas: config.areas.length ? config.areas.map((a) => `\`area:${a}\``).join(' ') : '(none yet)',
  };
}
