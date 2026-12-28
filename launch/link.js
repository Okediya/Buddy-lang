// Network operations are confined to this worker. No analytics, persistent keys or proxy.
self.onmessage = async ({ data: r }) => {
  try {
    let url, init
    if (r.kind === 'provider') {
      url = new URL(r.endpoint)
      if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash)
        throw Error('Use an HTTPS endpoint without credentials, parameters or a fragment.')
      init = {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(r.key ? { Authorization: 'Bearer ' + r.key } : {}),
        },
        body: JSON.stringify({ model: r.model, messages: r.messages, stream: false }),
      }
    } else {
      if (!/^[1-9]\d{0,4}\.[0-9a-f]{64}$/.test(r.link)) throw Error('Enter a valid local pairing link.')
      const [port, secret] = r.link.split('.')
      url = new URL('http://127.0.0.1:' + port + '/buddy')
      init = {
        method: r.method,
        headers: { Authorization: 'Bearer ' + secret, 'Content-Type': 'application/json' },
        body: r.method === 'POST' ? JSON.stringify({ source: r.source }) : undefined,
      }
    }
    const response = await fetch(url, {
      ...init,
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout(r.kind === 'provider' ? 60000 : 6000),
    })
    if (!response.ok)
      throw Error(
        r.kind === 'provider'
          ? 'Provider returned HTTP ' + response.status + '. Check the model, key and account quota.'
          : 'Pairing failed or expired. Ask your agent for a new link.',
      )
    const reader = response.body.getReader(),
      decoder = new TextDecoder()
    let text = ''
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      text += decoder.decode(value, { stream: true })
      if (text.length > 700000) {
        await reader.cancel()
        throw Error('Response exceeded the size limit.')
      }
    }
    let json
    try {
      json = JSON.parse(text + decoder.decode())
    } catch {
      throw Error('Expected a JSON response.')
    }
    if (r.kind === 'provider') {
      const raw = json?.choices?.[0]?.message?.content
      if (typeof raw !== 'string' || !raw.trim() || raw.length > 65536)
        throw Error('Expected a Buddy program up to 65,536 characters.')
      const code = raw
        .trim()
        .replace(/^```[^\n]*\n/, '')
        .replace(/\n```\s*$/, '')
      self.postMessage({ code })
    } else self.postMessage({ revision: json.revision, proposal: json.proposal })
  } catch (e) {
    self.postMessage({
      error:
        e.name === 'TimeoutError'
          ? 'Connection timed out.'
          : e instanceof TypeError
            ? r.kind === 'provider'
              ? 'Could not reach the provider. Check the URL and whether it allows browser requests (CORS).'
              : 'Allow local network access and run the MCP server on this computer.'
            : e.message,
    })
  }
}
