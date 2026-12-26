/** Mẫu chỉ để dán nhãn, đánh số hoặc dẫn nguồn: bỏ đi thì câu vẫn đủ nghĩa. */
const SILENT = new Set(['lb', 'lbl', 'label', 'tlb', 'term-label', 'senseid', 'sid', 'senseno', 'sno', 'defdate', 'century',
  'c', 'cln', 'topics', 'top', 'catlangname', 'isbn', 'issn', 'ux', 'uxi', 'quote', 'anchor', 'attention', '+obj', '+preo', 'hot sense',
  'cite', 'nhãn', 'term']);
const SILENT_PREFIX = /^(?:r:|rq:|rf|cite-|quote-|attn)/;
/** Mẫu viết hoa chữ đầu của từ nằm trong nó. */
const CAPITAL = new Set(['1', 'cap', 'u']);
const PLAIN = new Set(['n-g', 'ng', 'ngd', 'non-gloss', 'non-gloss definition', 'taxfmt', 'taxlink', 'vern', 'glossary',
  'chemf', 'code', 'nowrap', 'smallcaps', 'sup', 'sub', 'i', 'b']);
const BRACKETS = new Set(['gloss', 'gl', 'q', 'qual', 'qualifier', 'i-gloss']);
const LINKS = new Set(['l', 'm', 'll', 'link', 'mention', 'm+', 'l-self', 'm-self']);
/** Tên viết tắt của các mẫu "dạng … của từ …". */
const FORMS = {
  'infl of': 'Form of', 'inflection of': 'Form of', 'abbr of': 'Abbreviation of', 'syn of': 'Synonym of', 'clip of': 'Clipping of',
  'init of': 'Initialism of', 'alt form': 'Alternative form of', 'alt form of': 'Alternative form of', 'altform': 'Alternative form of',
  'alt sp': 'Alternative spelling of', 'alt spell': 'Alternative spelling of', 'alt sp of': 'Alternative spelling of',
  'alt spelling of': 'Alternative spelling of', 'alt case': 'Alternative letter-case form of', 'alt case of': 'Alternative letter-case form of',
  'obs form': 'Obsolete form of', 'obs form of': 'Obsolete form of', 'obs sp': 'Obsolete spelling of', 'obs sp of': 'Obsolete spelling of',
  'short for': 'Short for', 'only used in': 'Only used in',
};

const capital = (text) => text.replace(/^\p{Ll}/u, (letter) => letter.toUpperCase());

/** Chữ mà một mẫu hiển thị; undefined nếu bot không biết mẫu này. */
function render(source) {
  const [first, ...rest] = source.split('|').map((part) => part.trim());
  const name = first.toLowerCase();
  const args = [];
  for (const part of rest) {
    const named = /^([\w-]+)=(.*)$/s.exec(part);
    if (!named) args.push(part);
    else if (/^[1-9]$/.test(named[1])) args[named[1] - 1] = named[2];
  }
  if (SILENT.has(name) || SILENT_PREFIX.test(name)) return '';
  if (name === ',') return ',';
  if (name === '...') return '…';
  if (CAPITAL.has(name)) return args[0] && capital(args[1] || args[0]);
  if (PLAIN.has(name)) return args[0];
  if (BRACKETS.has(name)) return args[0] && `(${args.filter(Boolean).join(', ')})`;
  if (name === 'w' || name === 'wikipedia') return args[1] || args[0];
  if (LINKS.has(name)) return args[2] || args[1] || args[0];
  if (name === 'form of') return args[2] && `${args[1]} of ${args[2]}`;
  const form = FORMS[name] ?? (name.endsWith(' of') ? capital(name.replace(/^(?:en|vi)-/, '')) : undefined);
  // Mẫu riêng của một thứ tiếng (en-comparative of) không ghi lại mã tiếng ở đầu.
  const word = /^(?:en|vi)-/.test(name) ? args[0] : args[2] || args[1];
  return form && word ? `${form} ${word}` : undefined;
}

/** Đổi một dòng nghĩa trong mã nguồn wiki thành chữ thường. `cut`: có chỗ bot không đọc được nên câu bị khuyết. */
export function plainSense(sense) {
  let cut = false;
  let text = sense.replace(/<!--.*?-->|<ref\b[^>]*\/>|<ref\b[^>]*>.*?<\/ref>|<[^>]*>|'{2,}/gi, '')
    .replace(/\[\[(?:[^\]|]*\|)?([^\]]+)\]\]/g, '$1');
  // Mẫu lồng nhau được đọc từ trong ra ngoài.
  for (let before; before !== text;) {
    before = text;
    text = text.replace(/\{\{([^{}]*)\}\}/g, (_, source) => {
      const shown = render(source);
      if (shown === undefined) cut = true;
      return shown ?? '';
    });
  }
  if (text.includes('{{')) cut = true;
  return { cut, text: text.replace(/\(\s*\)/g, '').replace(/\s+/g, ' ').replace(/ ([,;.])/g, '$1').trim() };
}

/** Các nghĩa đọc được trọn vẹn; chỉ dùng câu bị khuyết khi không còn câu nào khác. */
export function plainSenses(senses) {
  const read = senses.map(plainSense).filter(({ text }) => /\p{L}/u.test(text) && !text.includes('{{'));
  const whole = read.filter(({ cut }) => !cut);
  return (whole.length ? whole : read).map(({ text }) => text.replace(/^[\s,;:.]+/, ''));
}
