export function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function buildCaseInsensitiveRegex(value) {
  return new RegExp(escapeRegex(value.trim()), 'i');
}
