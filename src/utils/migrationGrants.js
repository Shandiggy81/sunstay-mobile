/**
 * Static check of supabase/migrations for the grant gaps Supabase makes easy:
 *
 *  - SECURITY DEFINER functions in `public` that anon, authenticated or PUBLIC
 *    can still execute. They run as their owner, past RLS, and PostgREST
 *    exposes them at /rest/v1/rpc/<name> to anyone holding the anon key.
 *  - Tables in `public` without row level security.
 *  - Views in `public` that run as their owner (no security_invoker), and
 *    materialized views, which have no RLS at all.
 *
 * It replays the migrations in order. This project's default privileges grant
 * EXECUTE on every new public function to PUBLIC, anon, authenticated and
 * service_role by name, so a new function starts with all four, and a revoke
 * from PUBLIC alone leaves anon and authenticated in place (see CLAUDE.md and
 * 20261221055526_lockdown_upsert_buildings_batch.sql).
 *
 * Limits: it reads top-level statements only. SQL built inside DO blocks or
 * function bodies, and changes to default privileges, are not followed.
 * Objects created outside supabase/migrations/ are not checked.
 */

const EXPOSED_ROLES = ['public', 'anon', 'authenticated'];
const NEW_FUNCTION_GRANTEES = [...EXPOSED_ROLES, 'service_role'];

/**
 * Splits SQL into top-level statements. Comments and dollar-quoted bodies are
 * dropped, so text inside a function body or a comment is never read as a
 * statement or as a function attribute. Quoted strings and identifiers stay.
 */
export function splitStatements(sql) {
    const statements = [];
    let current = '';
    let i = 0;
    const push = () => {
        const text = current.replace(/\s+/g, ' ').trim();
        if (text) statements.push(text);
        current = '';
    };
    while (i < sql.length) {
        const ch = sql[i];
        const next = sql[i + 1];
        if (ch === '-' && next === '-') {
            const end = sql.indexOf('\n', i);
            i = end === -1 ? sql.length : end;
            current += ' ';
        } else if (ch === '/' && next === '*') {
            let depth = 1;
            i += 2;
            while (i < sql.length && depth > 0) {
                if (sql[i] === '/' && sql[i + 1] === '*') { depth += 1; i += 2; }
                else if (sql[i] === '*' && sql[i + 1] === '/') { depth -= 1; i += 2; }
                else i += 1;
            }
            current += ' ';
        } else if (ch === "'" || ch === '"') {
            const backslashEscapes = ch === "'" && /(^|[^a-z0-9_])e$/i.test(current);
            let j = i + 1;
            while (j < sql.length) {
                if (backslashEscapes && sql[j] === '\\') { j += 2; continue; }
                if (sql[j] === ch) {
                    if (sql[j + 1] === ch) { j += 2; continue; }
                    break;
                }
                j += 1;
            }
            current += sql.slice(i, j + 1);
            i = j + 1;
        } else if (ch === '$' && /^\$(?:[a-z_][a-z0-9_]*)?\$/i.test(sql.slice(i, i + 64)) && !/[a-z0-9_]$/i.test(current)) {
            const tag = sql.slice(i).match(/^\$(?:[a-z_][a-z0-9_]*)?\$/i)[0];
            const end = sql.indexOf(tag, i + tag.length);
            i = end === -1 ? sql.length : end + tag.length;
            current += ' $body$ ';
        } else if (ch === ';') {
            push();
            i += 1;
        } else {
            current += ch;
            i += 1;
        }
    }
    push();
    return statements;
}

const IDENT = String.raw`(?:"[^"]+"|[a-z_][a-z0-9_$]*)`;
const QUALIFIED_NAME = new RegExp(String.raw`^\s*(${IDENT})(?:\s*\.\s*(${IDENT}))?`);
const unquote = (name) => name.replace(/^"|"$/g, '');

function readName(text, from) {
    const match = QUALIFIED_NAME.exec(text.slice(from));
    if (!match) return null;
    const [schema, name] = match[2] ? [match[1], match[2]] : ['public', match[1]];
    return { schema: unquote(schema), name: unquote(name), end: from + match[0].length };
}

function readParens(text, from) {
    let i = from;
    while (text[i] === ' ') i += 1;
    if (text[i] !== '(') return null;
    let depth = 0;
    for (let j = i; j < text.length; j += 1) {
        if (text[j] === '(') depth += 1;
        else if (text[j] === ')' && --depth === 0) return { inner: text.slice(i + 1, j), end: j + 1 };
    }
    return null;
}

function splitTopLevel(text) {
    const parts = [];
    let depth = 0;
    let start = 0;
    for (let i = 0; i < text.length; i += 1) {
        if (text[i] === '(' || text[i] === '[') depth += 1;
        else if (text[i] === ')' || text[i] === ']') depth -= 1;
        else if (text[i] === ',' && depth === 0) { parts.push(text.slice(start, i)); start = i + 1; }
    }
    parts.push(text.slice(start));
    return parts.map(part => part.trim()).filter(Boolean);
}

const ARG_MODES = new Set(['in', 'out', 'inout', 'variadic']);
const MULTIWORD_TYPES = new Map(Object.entries({
    double: ['precision'], character: ['varying'], char: ['varying'], bit: ['varying'],
    timestamp: ['with', 'without'], time: ['with', 'without'],
}));
const TYPE_ALIASES = new Map(Object.entries({
    int: 'integer', int4: 'integer', int2: 'smallint', int8: 'bigint', float8: 'double precision',
    float4: 'real', bool: 'boolean', varchar: 'character varying', decimal: 'numeric',
    timestamptz: 'timestamp with time zone', timetz: 'time with time zone',
}));

/** Argument types that identify a function: no names, defaults, typmods, schemas or OUT args. */
export function normalizeArgs(argText) {
    const types = [];
    for (const raw of splitTopLevel(argText)) {
        const part = raw.replace(/ default .*$/, '').replace(/\s*=.*$/, '').replace(/\s*\([^()]*\)/g, '').trim();
        const tokens = part.split(' ');
        let mode = 'in';
        if (tokens.length > 1 && ARG_MODES.has(tokens[0])) mode = tokens.shift();
        if (mode === 'out') continue;
        const continuesType = MULTIWORD_TYPES.get(tokens[0])?.includes(tokens[1]?.replace(/\[\]$/, ''));
        if (tokens.length > 1 && !continuesType) tokens.shift();
        const [, base, arrays] = tokens.join(' ').match(/^(.*?)((?:\[\])*)$/);
        const unqualified = base.replace(/^[a-z_][a-z0-9_]*\./, '');
        types.push((TYPE_ALIASES.get(unqualified) ?? unqualified) + arrays);
    }
    return types;
}

function readRoutineRefs(text) {
    const refs = [];
    let pos = 0;
    while (pos < text.length) {
        const name = readName(text, pos);
        if (!name) break;
        const parens = readParens(text, name.end);
        refs.push({ schema: name.schema, name: name.name, args: parens ? normalizeArgs(parens.inner) : null });
        pos = parens ? parens.end : name.end;
        const comma = /^\s*,/.exec(text.slice(pos));
        if (!comma) break;
        pos += comma[0].length;
    }
    return refs;
}

const functionKey = (schema, name, args) => `${schema}.${name}(${args.join(', ')})`;

function readRelationNames(text) {
    return splitTopLevel(text.replace(/ (cascade|restrict)$/, ''))
        .map(part => readName(part, 0))
        .filter(Boolean);
}

/**
 * Replays the migrations and returns what they leave behind: every function
 * (keyed `schema.name(arg types)`) with its SECURITY DEFINER flag and the roles
 * that can execute it, and every table and view with its RLS or invoker state.
 *
 * @param {{ name: string, sql: string }[]} migrations in the order they apply
 */
export function replayMigrations(migrations) {
    const functions = new Map();
    const relations = new Map();
    const matching = ({ schema, name, args }) => [...functions.entries()]
        .filter(([key, fn]) => fn.schema === schema && fn.name === name && (args === null || key === functionKey(schema, name, args)));

    for (const { name: file, sql } of migrations) {
        for (const statement of splitStatements(sql)) {
            const s = statement.toLowerCase();
            let m;

            if ((m = /^create (?:or replace )?(?:function|procedure) /.exec(s))) {
                const name = readName(s, m[0].length);
                const parens = name && readParens(s, name.end);
                if (!parens) continue;
                const args = normalizeArgs(parens.inner);
                const key = functionKey(name.schema, name.name, args);
                const securityDefiner = /\bsecurity definer\b/.test(s.slice(parens.end));
                const existing = functions.get(key);
                if (existing) existing.securityDefiner = securityDefiner;
                else functions.set(key, { schema: name.schema, name: name.name, securityDefiner, grantees: new Set(NEW_FUNCTION_GRANTEES), file });
            } else if ((m = /^alter (?:function|procedure|routine) /.exec(s))) {
                const [ref] = readRoutineRefs(s.slice(m[0].length));
                if (!ref) continue;
                for (const [key, fn] of matching(ref)) {
                    if (/\bsecurity definer\b/.test(s)) fn.securityDefiner = true;
                    if (/\bsecurity invoker\b/.test(s)) fn.securityDefiner = false;
                    const renamed = new RegExp(String.raw` rename to (${IDENT})$`).exec(s);
                    if (renamed) {
                        functions.delete(key);
                        const args = key.slice(key.indexOf('(') + 1, -1);
                        fn.name = unquote(renamed[1]);
                        functions.set(functionKey(fn.schema, fn.name, args ? args.split(', ') : []), fn);
                    }
                }
            } else if ((m = /^drop (?:function|procedure|routine)s? (?:if exists )?/.exec(s))) {
                for (const ref of readRoutineRefs(s.slice(m[0].length))) {
                    for (const [key] of matching(ref)) functions.delete(key);
                }
            } else if ((m = /^(grant|revoke) (.+?) on (.+) (to|from) (.+)$/.exec(s))) {
                const [, verb, privileges, target, direction, roleText] = m;
                if ((verb === 'grant') !== (direction === 'to')) continue;
                if (/^grant option for /.test(privileges) || !/\b(all|execute)\b/.test(privileges)) continue;
                const roles = roleText.replace(/ (with grant option|granted by .*|cascade|restrict)$/g, '')
                    .split(',').map(role => unquote(role.trim()));
                let targets = [];
                const all = /^all (?:functions|procedures|routines) in schema (.+)$/.exec(target);
                const listed = /^(?:function|procedure|routine)s? (.+)$/.exec(target);
                if (all) {
                    const schemas = all[1].split(',').map(schema => unquote(schema.trim()));
                    targets = [...functions.values()].filter(fn => schemas.includes(fn.schema));
                } else if (listed) {
                    targets = readRoutineRefs(listed[1]).flatMap(ref => matching(ref).map(([, fn]) => fn));
                }
                for (const fn of targets) {
                    for (const role of roles) {
                        if (verb === 'grant') fn.grantees.add(role);
                        else fn.grantees.delete(role);
                    }
                }
            } else if ((m = /^create (?:unlogged )?table (if not exists )?/.exec(s))) {
                const name = readName(s, m[0].length);
                const key = name && `${name.schema}.${name.name}`;
                if (name && !relations.has(key)) relations.set(key, { kind: 'table', schema: name.schema, rls: false, file });
            } else if ((m = /^alter table (?:if exists )?(?:only )?/.exec(s))) {
                const name = readName(s, m[0].length);
                const relation = name && relations.get(`${name.schema}.${name.name}`);
                if (!relation) continue;
                if (/\benable row level security\b/.test(s)) relation.rls = true;
                if (/\bdisable row level security\b/.test(s)) relation.rls = false;
                const renamed = new RegExp(String.raw` rename to (${IDENT})$`).exec(s);
                if (renamed) {
                    relations.delete(`${name.schema}.${name.name}`);
                    relations.set(`${name.schema}.${unquote(renamed[1])}`, relation);
                }
            } else if ((m = /^create (?:or replace )?(?:temp |temporary )?(materialized )?view (?:if not exists )?/.exec(s))) {
                const name = readName(s, m[0].length);
                if (!name || /^create (?:or replace )?temp/.test(s)) continue;
                const options = / with \(([^)]*)\)/.exec(s.slice(name.end).split(' as ')[0])?.[1] ?? '';
                relations.set(`${name.schema}.${name.name}`, {
                    kind: m[1] ? 'materialized view' : 'view',
                    schema: name.schema,
                    invoker: !m[1] && /\bsecurity_invoker\b(?!\s*=\s*'?(false|off|no|0)\b)/.test(options),
                    file: relations.get(`${name.schema}.${name.name}`)?.file ?? file,
                });
            } else if ((m = /^alter (?:materialized )?view (?:if exists )?/.exec(s))) {
                const name = readName(s, m[0].length);
                const relation = name && relations.get(`${name.schema}.${name.name}`);
                if (!relation || relation.kind !== 'view') continue;
                if (/ reset \([^)]*\bsecurity_invoker\b/.test(s)) relation.invoker = false;
                const set = / set \(([^)]*)\)/.exec(s);
                if (set && /\bsecurity_invoker\b/.test(set[1])) {
                    relation.invoker = !/\bsecurity_invoker\s*=\s*'?(false|off|no|0)\b/.test(set[1]);
                }
            } else if ((m = /^drop (?:table|view|materialized view) (?:if exists )?(.+)$/.exec(s))) {
                for (const name of readRelationNames(m[1])) relations.delete(`${name.schema}.${name.name}`);
            }
        }
    }

    return { functions, relations };
}

/**
 * @param {{ name: string, sql: string }[]} migrations in the order they apply
 * @param {{ allow?: Record<string, string> }} [options] keys (as reported) that
 *   are exposed on purpose, each with the reason
 * @returns {{ kind: string, key: string, file: string, problem: string }[]}
 */
export function findGrantGaps(migrations, { allow = {} } = {}) {
    const { functions, relations } = replayMigrations(migrations);
    const gaps = [];
    for (const [key, fn] of functions) {
        if (fn.schema !== 'public' || !fn.securityDefiner || Object.hasOwn(allow, key)) continue;
        const exposedTo = EXPOSED_ROLES.filter(role => fn.grantees.has(role));
        if (exposedTo.length) {
            gaps.push({ kind: 'function', key, file: fn.file, problem: `SECURITY DEFINER and still executable by ${exposedTo.join(', ')}` });
        }
    }
    for (const [key, relation] of relations) {
        if (relation.schema !== 'public' || Object.hasOwn(allow, key)) continue;
        if (relation.kind === 'table' && !relation.rls) {
            gaps.push({ kind: 'table', key, file: relation.file, problem: 'row level security is not enabled' });
        } else if (relation.kind === 'view' && !relation.invoker) {
            gaps.push({ kind: 'view', key, file: relation.file, problem: 'runs as its owner, past RLS: create it with (security_invoker = true)' });
        } else if (relation.kind === 'materialized view') {
            gaps.push({ kind: 'materialized view', key, file: relation.file, problem: 'has no RLS: keep it out of public, or revoke it from anon and authenticated and allow it with the reason' });
        }
    }
    return gaps;
}

/** One line per gap, with the statements that close a function gap. */
export function describeGrantGaps(gaps) {
    return gaps.map(({ kind, key, file, problem }) => {
        const fix = kind === 'function'
            ? `\n    fix: revoke all on function ${key} from public, anon, authenticated;\n         grant execute on function ${key} to service_role;`
            : '';
        return `- ${kind} ${key} (created in ${file}): ${problem}${fix}`;
    }).join('\n');
}
