export function truncate(text, max = 1024) {
  const value = String(text ?? '');
  return value.length <= max ? value : `${value.slice(0, max - 1)}…`;
}

export function ts(ms, style = 'F') {
  return `<t:${Math.floor(ms / 1000)}:${style}>`;
}
