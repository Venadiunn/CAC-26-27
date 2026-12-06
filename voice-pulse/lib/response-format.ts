export function responseBlocks(text: string) {
  const blocks: { kind: 'paragraph' | 'heading' | 'item'; text: string; marker?: string }[] = [];
  let paragraph = '';
  const flush = () => { if (paragraph) blocks.push({ kind: 'paragraph', text: paragraph }); paragraph = ''; };
  for (const line of text.replace(/\r\n/g, '\n').split('\n')) {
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
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).filter(Boolean).map((part) => {
    if (part.startsWith('**') && part.endsWith('**')) return { kind: 'bold', text: part.slice(2, -2) };
    if (part.startsWith('`') && part.endsWith('`')) return { kind: 'code', text: part.slice(1, -1) };
    return { kind: 'plain', text: part };
  });
}
