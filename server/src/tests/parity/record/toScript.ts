const START = 'begin; set local role postgres; set local search_path = "$user", public, extensions;';

export const toScript = ({ text, helpers }: { text: string; helpers: string }) =>
  text.replace(/^create extension if not exists pgtap\b.*;$/m, "").replace(/^begin;/m, () => `${START}\n${helpers}`);
