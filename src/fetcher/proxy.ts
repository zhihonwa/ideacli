import { ProxyAgent, Agent } from "undici";

function getProxyUrl(): string | undefined {
  return process.env.HTTPS_PROXY ?? process.env.https_proxy ?? process.env.HTTP_PROXY ?? process.env.http_proxy;
}

let cachedDispatcher: ProxyAgent | Agent | undefined;

export function getDispatcher(): ProxyAgent | Agent {
  if (cachedDispatcher) return cachedDispatcher;

  const proxyUrl = getProxyUrl();
  if (proxyUrl) {
    cachedDispatcher = new ProxyAgent(proxyUrl);
  } else {
    cachedDispatcher = new Agent();
  }

  return cachedDispatcher;
}
