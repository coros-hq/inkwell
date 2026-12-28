import IntlMessageFormat from 'intl-messageformat'

const ACCENTED: Record<string, string> = {
  a: 'á', b: 'ƀ', c: 'ç', d: 'ð', e: 'é', f: 'ƒ', g: 'ĝ', h: 'ĥ', i: 'î', j: 'ĵ', k: 'ķ', l: 'ļ', m: 'ɱ',
  n: 'ñ', o: 'ö', p: 'þ', r: 'ŕ', s: 'š', t: 'ţ', u: 'û', w: 'ŵ', y: 'ý', z: 'ž',
  A: 'Å', C: 'Ç', D: 'Ð', E: 'É', I: 'Î', N: 'Ñ', O: 'Ö', S: 'Š', U: 'Û',
}

type Node = { type: number; value?: unknown; options?: Record<string, { value: Node[] }> }

// Only literal text is touched, so variables and plural rules keep working.
function walk(nodes: Node[]) {
  for (const node of nodes) {
    if (node.type === 0) node.value = String(node.value).replace(/[A-Za-z]/g, (c) => ACCENTED[c] ?? c)
    if (node.options) Object.values(node.options).forEach((o) => walk(o.value))
  }
}

export function pseudoMessage(message: string): IntlMessageFormat {
  const ast = new IntlMessageFormat(message, 'en', undefined, { ignoreTag: true }).getAst()
  walk(ast as unknown as Node[])
  const padding = '~'.repeat(Math.ceil(message.length * 0.3))
  const wrapped = [{ type: 0, value: '[' }, ...ast, { type: 0, value: `${padding}]` }]
  return new IntlMessageFormat(wrapped as typeof ast, 'en')
}
