import { randomBytes, timingSafeEqual } from 'node:crypto'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import { z } from 'zod'
import type { Tool } from './tools'

export interface ToolServer { url: string; token: string; close(): void }

/** A tiny MCP server that only this PC can reach, and only with this launch's token. */
export async function startToolServer(tools: Tool[]): Promise<ToolServer> {
  const token = randomBytes(32).toString('hex')
  const expected = Buffer.from(`Bearer ${token}`)
  const listed = tools.map((t) => ({
    name: t.name, description: t.description, inputSchema: z.toJSONSchema(t.schema),
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
  }))

  const handle = async (method: string, params: any): Promise<unknown> => {
    if (method === 'initialize') return { protocolVersion: params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'league', version: '1' } }
    if (method === 'tools/list') return { tools: listed }
    if (method === 'tools/call') {
      const tool = tools.find((t) => t.name === params.name)
      try {
        if (!tool) throw new Error('Unknown tool')
        return { content: [{ type: 'text', text: await tool.run(params.arguments ?? {}) }] }
      } catch (e) {
        return { isError: true, content: [{ type: 'text', text: e instanceof z.ZodError ? z.prettifyError(e) : (e as Error).message }] }
      }
    }
    return {}
  }

  const server = http.createServer((req, res) => {
    const given = Buffer.from(req.headers.authorization ?? '')
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) return void res.writeHead(401).end()
    if (req.method !== 'POST') return void res.writeHead(405).end()
    let body = ''
    req.on('data', (d) => { body += d; if (body.length > 1_000_000) req.destroy() })
    req.on('end', async () => {
      try {
        const msg = JSON.parse(body)
        if (msg.id === undefined) return void res.writeHead(202).end()
        const result = await handle(msg.method, msg.params ?? {})
        res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result }))
      } catch { res.writeHead(400).end() }
    })
  })
  await new Promise<void>((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve) })
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/mcp`, token, close: () => server.close() }
}
