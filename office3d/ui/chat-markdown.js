const FILE_PATH_RX =
  /(?:[A-Za-z]:\\|\/)?(?:[\w.-]+\/)+[\w.-]+\.(?:md|json|txt|csv|pdf|png|jpg|jpeg|webp|mp4|ts|js)\b/g;

const SINGLE_FILE_PATH_RX =
  /^(?:[A-Za-z]:\\|\/)?(?:[\w.-]+[\/\\])+[\w.-]+\.(?:md|json|txt|csv|pdf|png|jpg|jpeg|webp|mp4|ts|js)$/;

const FRIENDLY_FILE_NAMES = {
  'ho-so-doanh-nghiep.md': 'Hồ sơ doanh nghiệp',
  'san-pham.md': 'Sản phẩm',
  'khach-hang.md': 'Khách hàng',
  'thuong-hieu.md': 'Thương hiệu',
  'bang-chung.md': 'Bằng chứng',
  'faq-da-duyet.md': 'FAQ đã duyệt',
  'nguon-nghien-cuu.md': 'Nguồn nghiên cứu',
  'so-bai-hoc.md': 'Sổ bài học',
  'quyet-dinh.md': 'Quyết định',
  'lo-trinh.md': 'Lộ trình',
  'bots.md': 'Sổ nhân sự',
  'muc-tieu-okr.md': 'Mục tiêu OKR',
  'cau-chuyen-kinh-doanh.md': 'Câu chuyện kinh doanh'
};

export function friendlyFileLabel(filePath) {
  const norm = String(filePath ?? '').trim().replace(/\\/g, '/');
  if (!norm) return '';
  const parts = norm.split('/').filter(Boolean);
  const base = parts[parts.length - 1] || norm;
  return FRIENDLY_FILE_NAMES[base.toLowerCase()] || base;
}

function createFileLinkChip(label, filePath, doc) {
  const span = doc.createElement('button');
  span.type = 'button';
  span.className = 'md-file-link';
  span.title = `Đường dẫn: ${filePath} (bấm để sao chép)`;
  span.dataset.filePath = filePath;
  span.textContent = label;
  span.addEventListener('click', () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(filePath).catch(() => undefined);
    }
  });
  return span;
}

function appendTextWithFileLinks(container, rawText, doc) {
  let lastIndex = 0;
  FILE_PATH_RX.lastIndex = 0;
  let match = FILE_PATH_RX.exec(rawText);
  while (match !== null) {
    if (match.index > lastIndex) {
      container.appendChild(doc.createTextNode(rawText.slice(lastIndex, match.index)));
    }
    const found = match[0];
    container.appendChild(createFileLinkChip(friendlyFileLabel(found), found, doc));
    lastIndex = match.index + found.length;
    match = FILE_PATH_RX.exec(rawText);
  }
  if (lastIndex < rawText.length) {
    container.appendChild(doc.createTextNode(rawText.slice(lastIndex)));
  }
}

function appendInlineMarkdown(container, text, doc) {
  const tokenRx = /(\*\*[^*\n]+\*\*|`[^`\n]+`|\[([^\]\n]+)\]\(([^)\s]+)\))/g;
  let lastIndex = 0;
  let match = tokenRx.exec(text);
  while (match !== null) {
    if (match.index > lastIndex) {
      appendTextWithFileLinks(container, text.slice(lastIndex, match.index), doc);
    }
    const full = match[0];
    if (full.startsWith('**') && full.endsWith('**')) {
      const strong = doc.createElement('strong');
      strong.textContent = full.slice(2, -2);
      container.appendChild(strong);
    } else if (full.startsWith('`') && full.endsWith('`')) {
      const inner = full.slice(1, -1).trim();
      if (SINGLE_FILE_PATH_RX.test(inner)) {
        container.appendChild(createFileLinkChip(friendlyFileLabel(inner), inner, doc));
      } else {
        const code = doc.createElement('code');
        code.className = 'md-inline-code';
        code.textContent = full.slice(1, -1);
        container.appendChild(code);
      }
    } else if (match[2] !== undefined && match[3] !== undefined) {
      const label = match[2];
      const href = match[3];
      if (/^https?:\/\//i.test(href)) {
        const a = doc.createElement('a');
        a.href = href;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.className = 'md-ext-link';
        a.textContent = label;
        container.appendChild(a);
      } else {
        const displayLabel = SINGLE_FILE_PATH_RX.test(label.trim())
          ? friendlyFileLabel(label)
          : label;
        container.appendChild(createFileLinkChip(displayLabel, href, doc));
      }
    }
    lastIndex = match.index + full.length;
    match = tokenRx.exec(text);
  }
  if (lastIndex < text.length) {
    appendTextWithFileLinks(container, text.slice(lastIndex), doc);
  }
}

function isTableSeparatorLine(line) {
  const trimmed = line.trim();
  if (!trimmed.includes('|') || !trimmed.includes('-')) return false;
  const cells = splitTableCells(trimmed);
  return cells.length >= 2 && cells.every((c) => /^:?-{2,}:?$/.test(c));
}

function splitTableCells(line) {
  let s = line.trim();
  if (s.startsWith('|')) s = s.slice(1);
  if (s.endsWith('|')) s = s.slice(0, -1);
  return s.split('|').map((c) => c.trim());
}

/**
 * Renders basic Markdown (bold, inline code, headings, bullet/numbered lists, tables,
 * and safe links/file paths) purely via DOM nodes (zero innerHTML).
 */
export function renderBasicMarkdown(rawText, doc = document) {
  const frag = doc.createDocumentFragment();
  const normalized = String(rawText ?? '').replace(/\r\n?/g, '\n');
  const lines = normalized.split('\n');

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Fenced code block
    if (trimmed.startsWith('```')) {
      const codeLines = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1;
      const pre = doc.createElement('pre');
      pre.className = 'md-code-block';
      const code = doc.createElement('code');
      code.textContent = codeLines.join('\n');
      pre.appendChild(code);
      frag.appendChild(pre);
      continue;
    }

    // Heading
    const headingMatch = trimmed.match(/^(#{1,3})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const el = doc.createElement(level === 1 ? 'h4' : level === 2 ? 'h5' : 'h6');
      el.className = `md-heading md-h${level}`;
      appendInlineMarkdown(el, headingMatch[2], doc);
      frag.appendChild(el);
      i += 1;
      continue;
    }

    // Table
    if (
      trimmed.includes('|') &&
      i + 1 < lines.length &&
      isTableSeparatorLine(lines[i + 1])
    ) {
      const headers = splitTableCells(trimmed);
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].trim().includes('|')) {
        rows.push(splitTableCells(lines[i]));
        i += 1;
      }
      const wrap = doc.createElement('div');
      wrap.className = 'md-table-wrap';
      const table = doc.createElement('table');
      table.className = 'md-table';
      const thead = doc.createElement('thead');
      const hr = doc.createElement('tr');
      for (const h of headers) {
        const th = doc.createElement('th');
        appendInlineMarkdown(th, h, doc);
        hr.appendChild(th);
      }
      thead.appendChild(hr);
      table.appendChild(thead);

      const tbody = doc.createElement('tbody');
      for (const row of rows) {
        const tr = doc.createElement('tr');
        for (let c = 0; c < headers.length; c += 1) {
          const td = doc.createElement('td');
          appendInlineMarkdown(td, row[c] ?? '', doc);
          tr.appendChild(td);
        }
        tbody.appendChild(tr);
      }
      table.appendChild(tbody);
      wrap.appendChild(table);
      frag.appendChild(wrap);
      continue;
    }

    // Unordered list
    if (/^[-*•]\s+/.test(trimmed)) {
      const ul = doc.createElement('ul');
      ul.className = 'md-list';
      while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
        const li = doc.createElement('li');
        appendInlineMarkdown(li, lines[i].trim().replace(/^[-*•]\s+/, ''), doc);
        ul.appendChild(li);
        i += 1;
      }
      frag.appendChild(ul);
      continue;
    }

    // Ordered list (preserve starting number when split across suggestion blocks)
    const olStartMatch = trimmed.match(/^(\d+)\.\s+/);
    if (olStartMatch) {
      const ol = doc.createElement('ol');
      ol.className = 'md-list';
      const startNum = Number(olStartMatch[1]);
      if (Number.isInteger(startNum) && startNum > 1) {
        ol.start = startNum;
      }
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        const li = doc.createElement('li');
        appendInlineMarkdown(li, lines[i].trim().replace(/^\d+\.\s+/, ''), doc);
        ol.appendChild(li);
        i += 1;
      }
      frag.appendChild(ol);
      continue;
    }

    // Paragraph (join contiguous plain lines)
    const paraLines = [];
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !lines[i].trim().startsWith('```') &&
      !/^#{1,3}\s+/.test(lines[i].trim()) &&
      !/^[-*•]\s+/.test(lines[i].trim()) &&
      !/^\d+\.\s+/.test(lines[i].trim()) &&
      !(lines[i].trim().includes('|') && i + 1 < lines.length && isTableSeparatorLine(lines[i + 1]))
    ) {
      paraLines.push(lines[i]);
      i += 1;
    }
    const p = doc.createElement('p');
    p.className = 'md-paragraph';
    paraLines.forEach((pl, idx) => {
      if (idx > 0) p.appendChild(doc.createElement('br'));
      appendInlineMarkdown(p, pl, doc);
    });
    frag.appendChild(p);
  }

  return frag;
}
