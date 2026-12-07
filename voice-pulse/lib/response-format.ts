export function responseBlocks(text: string) {
  const blocks: ({ kind: 'paragraph' | 'heading' | 'item'; text: string; marker?: string }
    | { kind: 'table'; headers: string[]; rows: string[][] })[] = [];
  let paragraph = '';
  const flush = () => { if (paragraph) blocks.push({ kind: 'paragraph', text: paragraph }); paragraph = ''; };
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const cells = (line: string) => line.trim().replace(/^\||\|$/g, '').split('|').map((cell) => cell.trim());
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    // A Markdown rule separates blocks; its punctuation is not reading content.
    if (/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line)) { flush(); continue; }
    const headers = cells(line);
    const divider = lines[index + 1];
    if (line.includes('|') && headers.length >= 2 && headers.length <= 8 && divider?.includes('|')
      && cells(divider).length === headers.length && cells(divider).every((cell) => /^:?-{3,}:?$/.test(cell))) {
      flush();
      const rows: string[][] = [];
      index++;
      while (index + 1 < lines.length && lines[index + 1].includes('|') && rows.length < 20) {
        const row = cells(lines[index + 1]);
        if (row.length !== headers.length) break;
        rows.push(row);
        index++;
      }
      blocks.push({ kind: 'table', headers, rows });
      continue;
    }
    const item = line.match(/^\s*(\d+[.)]|[-*•])\s+(.+)$/);
    const heading = line.match(/^#{1,4}\s+(.+)$/);
    if (!line.trim()) { flush(); continue; }
    if (item || heading) {
      flush();
      blocks.push(item ? { kind: 'item', marker: /^\d/.test(item[1]) ? item[1] : '•', text: item[2] }
        : { kind: 'heading', text: heading![1] });
    } else paragraph += (paragraph ? '\n' : '') + line;
  }
  flush();
  return blocks;
}

export function responseRuns(text: string) {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*\n]+\*|_[^_\n]+_)/g).filter(Boolean).map((part) => {
    if (part.startsWith('**') && part.endsWith('**')) return { kind: 'bold', text: part.slice(2, -2) };
    if (part.startsWith('`') && part.endsWith('`')) return { kind: 'code', text: part.slice(1, -1) };
    if ((part.startsWith('*') && part.endsWith('*')) || (part.startsWith('_') && part.endsWith('_'))) return { kind: 'italic', text: part.slice(1, -1) };
    return { kind: 'plain', text: part };
  });
}
