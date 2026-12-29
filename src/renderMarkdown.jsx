// Lightweight markdown → React renderer for Aiden's chat answers.
// (This file is the same in the web and mobile apps.)
export function renderMarkdown(text) {
  const lines = text.split('\n');
  const out = [];
  let listBuf = [];

  function detectListItem(line) {
    const ol = line.match(/^(\s*)(\d+)\.\s+(.+)$/);
    if (ol) return { indent: ol[1].length, text: ol[3], type: 'ol' };
    const ul = line.match(/^(\s*)[-•*]\s+(.+)$/);
    if (ul) return { indent: ul[1].length, text: ul[2], type: 'ul' };
    return null;
  }

  function inlineFormat(str) {
    const parts = [];
    const re = /(\*\*(.+?)\*\*|\*(.+?)\*)/g;
    let last = 0, m;
    while ((m = re.exec(str)) !== null) {
      if (m.index > last) parts.push(str.slice(last, m.index));
      if (m[0].startsWith('**')) parts.push(<strong key={m.index}>{m[2]}</strong>);
      else parts.push(<em key={m.index}>{m[3]}</em>);
      last = m.index + m[0].length;
    }
    if (last < str.length) parts.push(str.slice(last));
    return parts.length === 1 && typeof parts[0] === 'string' ? parts[0] : parts;
  }

  function buildList(items, keyPrefix, depth = 0) {
    if (!items.length) return null;
    const minIndent = Math.min(...items.map(i => i.indent));
    const isOrdered = items.find(i => i.indent === minIndent)?.type === 'ol';
    const ulStyles = ['disc', 'circle', 'square'];
    const olStyles = ['decimal', 'lower-alpha', 'lower-roman'];
    const listStyle = isOrdered ? (olStyles[depth] || 'decimal') : (ulStyles[depth] || 'square');
    const ListTag = isOrdered ? 'ol' : 'ul';

    const groups = [];
    let i = 0;
    while (i < items.length) {
      if (items[i].indent === minIndent) {
        const children = [];
        let j = i + 1;
        while (j < items.length && items[j].indent > minIndent) {
          children.push(items[j]);
          j++;
        }
        groups.push({ item: items[i], children });
        i = j;
      } else {
        i++;
      }
    }

    return (
      <ListTag key={keyPrefix} style={{
        margin: depth === 0 ? '6px 0 10px' : '3px 0 2px',
        paddingLeft: 20,
        listStyleType: listStyle,
      }}>
        {groups.map(({ item, children }, idx) => (
          <li key={idx} style={{ fontSize: 14, lineHeight: 1.65, marginBottom: children.length ? 4 : 3, color: 'inherit' }}>
            {inlineFormat(item.text)}
            {children.length ? buildList(children, `${keyPrefix}-${idx}`, depth + 1) : null}
          </li>
        ))}
      </ListTag>
    );
  }

  function flushList() {
    if (!listBuf.length) return;
    out.push(buildList(listBuf, `list-${out.length}`));
    listBuf = [];
  }

  function nextNonBlankIsListItem(fromIdx) {
    for (let j = fromIdx + 1; j < lines.length; j++) {
      if (lines[j].trim() === '') continue;
      return detectListItem(lines[j]) !== null;
    }
    return false;
  }

  lines.forEach((line, i) => {
    if (/^#{1,3}\s/.test(line)) {
      flushList();
      const txt = line.replace(/^#{1,3}\s+/, '');
      out.push(<p key={i} style={{ fontSize: 16, fontWeight: 700, color: 'inherit', margin: '14px 0 4px' }}>{inlineFormat(txt)}</p>);
    } else {
      const item = detectListItem(line);
      if (item) {
        listBuf.push(item);
      } else if (line.trim() === '') {
        if (listBuf.length && nextNonBlankIsListItem(i)) {
          // blank line between list items — stay in list context
        } else {
          flushList();
          const last = out[out.length - 1];
          const lastIsHeading = last?.props?.style?.fontWeight === 700 && last?.props?.style?.fontSize === 16;
          if (out.length && last?.type !== 'br' && !lastIsHeading) out.push(<br key={`br-${i}`} />);
        }
      } else {
        flushList();
        out.push(<p key={i} style={{ fontSize: 14, lineHeight: 1.75, margin: '2px 0' }}>{inlineFormat(line)}</p>);
      }
    }
  });
  flushList();
  return out;
}
