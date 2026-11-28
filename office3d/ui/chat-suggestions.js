export const SUGGESTION_PREFIX = 'GỢI Ý:';

/**
 * Parses a single line starting with "GỢI Ý:" into trimmed options separated by "|".
 * Returns an array of >= 2 non-empty options if valid, or null if malformed
 * (malformed lines stay as plain text in chat).
 */
export function parseSuggestionLine(line) {
  if (typeof line !== 'string') return null;
  const trimmed = line.trim();
  if (!trimmed.startsWith(SUGGESTION_PREFIX)) return null;
  const rest = trimmed.slice(SUGGESTION_PREFIX.length).trim();
  if (!rest || !rest.includes('|')) return null;

  const parts = rest.split('|').map((item) => item.trim());
  if (parts.length < 2) return null;
  if (parts.some((item) => item.length === 0)) return null;
  return parts;
}

/**
 * Splits a bot message into alternating text segments and suggestion button groups.
 * Valid "GỢI Ý:" lines (outside fenced code blocks) become `{ kind: 'suggestions', groupIndex, options }`,
 * hiding the original raw line and placing buttons right under the preceding question.
 * Malformed "GỢI Ý:" lines remain untouched inside `{ kind: 'text', text }`.
 */
export function parseMessageSuggestions(rawText) {
  const normalized = String(rawText ?? '').replace(/\r\n?/g, '\n');
  const lines = normalized.split('\n');
  const segments = [];
  let textBuffer = [];
  let inCodeFence = false;
  let groupIndex = 0;

  const flushText = () => {
    if (textBuffer.length === 0) return;
    const joined = textBuffer.join('\n');
    if (joined.trim().length > 0) {
      segments.push({ kind: 'text', text: joined });
    }
    textBuffer = [];
  };

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith('```')) {
      inCodeFence = !inCodeFence;
      textBuffer.push(line);
      continue;
    }

    if (!inCodeFence) {
      const options = parseSuggestionLine(line);
      if (options) {
        flushText();
        segments.push({
          kind: 'suggestions',
          groupIndex,
          options
        });
        groupIndex += 1;
        continue;
      }
    }

    textBuffer.push(line);
  }

  flushText();

  return {
    segments,
    suggestionGroupCount: groupIndex
  };
}

/**
 * Merges selected choices across question groups into one ready-to-edit reply string.
 */
export function mergeSelectedSuggestions(selectedByGroup) {
  const entries = [];
  if (selectedByGroup instanceof Map) {
    for (const [idx, val] of selectedByGroup.entries()) {
      const clean = typeof val === 'string' ? val.trim() : '';
      if (clean) entries.push([Number(idx), clean]);
    }
  } else if (selectedByGroup && typeof selectedByGroup === 'object') {
    for (const [k, val] of Object.entries(selectedByGroup)) {
      const clean = typeof val === 'string' ? val.trim() : '';
      if (clean) entries.push([Number(k), clean]);
    }
  }

  entries.sort((a, b) => a[0] - b[0]);
  if (entries.length === 0) return '';
  if (entries.length === 1) return entries[0][1];
  return entries.map(([idx, val]) => `${idx + 1}. ${val}`).join('\n');
}
