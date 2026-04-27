export function open(url: string): string {
  return `\x1b]8;;${url}\x07`;
}

export function close(): string {
  return "\x1b]8;;\x07";
}

export function link(text: string, url: string): string {
  return `${open(url)}${text}${close()}`;
}
