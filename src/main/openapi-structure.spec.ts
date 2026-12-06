import { readFileSync } from 'fs'
import { resolve } from 'path'

const spec = JSON.parse(readFileSync(resolve(process.cwd(), 'docs/openapi.json'), 'utf8'))

describe('OpenAPI structure', () => {
  test('all local references resolve to a defined value', () => {
    const visit = (node: any): void => {
      if (!node || typeof node !== 'object') return
      if (node.$ref !== undefined) {
        expect(node.$ref).toMatch(/^#\//)
        const parts = node.$ref.slice(2).split('/').map((part: string) => part.replace(/~1/g, '/').replace(/~0/g, '~'))
        const target = parts.reduce((value: any, part: string) => value?.[part], spec)
        expect(target).toBeDefined()
      }
      Object.values(node).forEach(visit)
    }
    visit(spec)
  })

  test('each path template parameter is declared and required', () => {
    for (const [path, item] of Object.entries(spec.paths) as Array<[string, any]>) {
      const names = Array.from(path.matchAll(/\{([^}]+)\}/g), match => match[1])
      for (const method of ['get', 'post', 'put', 'patch', 'delete']) {
        if (!item[method]) continue
        const parameters = [...(item.parameters || []), ...(item[method].parameters || [])]
        for (const name of names) {
          expect(parameters).toContainEqual(expect.objectContaining({ name, in: 'path', required: true }))
        }
      }
    }
  })
})
