const FOLDER_ID = '1BZh_eYy29F1soQpIUzfjpHERyaKAUPNk';
const API_TOKEN = 'API_Roeland_2026';

function doGet(e) {
  return handleRequest(e, e.parameter || {});
}

function doPost(e) {
  try {
    return handleRequest(e, JSON.parse(e.postData.contents));
  } catch (error) {
    return jsonResponse({ ok: false, error: error.message || String(error) });
  }
}

function handleRequest(e, params) {
  try {
    if (!e.parameter || e.parameter.token !== API_TOKEN) {
      return jsonResponse({ ok: false, error: 'Unauthorized' });
    }

    switch (params.action || 'list') {
      case 'list':
        const folder = DriveApp.getFolderById(FOLDER_ID);
        return jsonResponse({
          ok: true,
          folderName: folder.getName(),
          items: collectFolderItems(folder)
        });
      case 'read':
        return readFile(params.id);
      case 'create':
        return createDocument(params);
      case 'save':
        return saveFile(params);
      default:
        return jsonResponse({ ok: false, error: 'Unknown action' });
    }
  } catch (error) {
    return jsonResponse({ ok: false, error: error.message || String(error) });
  }
}

function jsonResponse(data) {
  return ContentService.createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON);
}

function readFile(id) {
  if (!id) throw new Error('Missing file id');
  const file = DriveApp.getFileById(id);
  if (file.getMimeType() !== MimeType.GOOGLE_DOCS) {
    return jsonResponse({
      ok: true,
      id: id,
      name: file.getName(),
      isDoc: false,
      content: file.getBlob().getDataAsString('UTF-8')
    });
  }

  const doc = DocumentApp.openById(id);
  const storedTheme = PropertiesService.getScriptProperties().getProperty('atelier_theme_' + id);
  return jsonResponse({
    ok: true,
    id: id,
    name: doc.getName(),
    isDoc: true,
    format: 'html',
    content: bodyToHtml(doc.getBody()),
    theme: storedTheme ? JSON.parse(storedTheme) : null
  });
}

function createDocument(params) {
  const title = String(params.name || 'nieuwe-notitie').replace(/\.[^/.]+$/, '').trim()
    || 'nieuwe-notitie';
  const doc = DocumentApp.create(title);
  DriveApp.getFileById(doc.getId()).moveTo(DriveApp.getFolderById(FOLDER_ID));
  doc.saveAndClose();
  return jsonResponse({ ok: true, id: doc.getId(), name: title, isDoc: true });
}

function saveFile(params) {
  if (!params.id) throw new Error('Missing file id');
  const file = DriveApp.getFileById(params.id);
  const content = params.content;
  const title = String(params.title || '').trim();

  if (file.getMimeType() !== MimeType.GOOGLE_DOCS) {
    file.setContent(typeof content === 'string' ? content : JSON.stringify(content));
    return jsonResponse({ ok: true });
  }

  const doc = DocumentApp.openById(params.id);
  if (title && doc.getName() !== title) doc.setName(title);
  if (content && typeof content === 'object' && Array.isArray(content.nodes)) {
    writeDocument(doc, content);
    PropertiesService.getScriptProperties().setProperty(
      'atelier_theme_' + params.id,
      JSON.stringify(content.theme || {})
    );
  } else {
    doc.getBody().setText(String(content || ''));
  }
  doc.saveAndClose();
  return jsonResponse({ ok: true });
}

function collectFolderItems(folder) {
  const result = [];
  const folders = folder.getFolders();
  while (folders.hasNext()) {
    const subfolder = folders.next();
    if (!subfolder.getName().startsWith('.')) {
      result.push({
        kind: 'directory',
        name: subfolder.getName(),
        children: collectFolderItems(subfolder)
      });
    }
  }

  const files = folder.getFiles();
  const extensions = ['.txt', '.md', '.html'];
  while (files.hasNext()) {
    const file = files.next();
    const name = file.getName();
    const isDoc = file.getMimeType() === MimeType.GOOGLE_DOCS;
    if (!name.startsWith('.') && (isDoc || extensions.some(ext => name.toLowerCase().endsWith(ext)))) {
      result.push({ kind: 'file', id: file.getId(), name: name, isDoc: isDoc });
    }
  }
  return result;
}

function writeDocument(doc, content) {
  const body = doc.getBody();
  body.clear();
  const theme = content.theme || {};
  (content.nodes || []).forEach(node => appendBlock(body, node, theme));
}

function appendBlock(body, node, theme) {
  if (!node) return;
  if (node.type === 'text') {
    if (node.text.trim()) appendInline(body.appendParagraph(''), [node], baseStyle(theme));
    return;
  }
  if (node.type !== 'element') return;

  const children = node.children || [];
  if (node.tag === 'ul' || node.tag === 'ol') {
    children.filter(item => item && item.tag === 'li').forEach(item => {
      const listItem = body.appendListItem('');
      listItem.setGlyphType(node.tag === 'ol'
        ? DocumentApp.GlyphType.NUMBER
        : DocumentApp.GlyphType.BULLET);
      appendInline(listItem, item.children || [], baseStyle(theme));
    });
    return;
  }
  if (node.tag === 'table') {
    appendTable(body, node, theme);
    return;
  }
  if (node.tag === 'img') {
    appendImage(body, node.attributes || {});
    return;
  }
  if (node.tag === 'div' && hasClass(node, 'notion-callout')) {
    appendCallout(body, node, theme);
    return;
  }
  if (!['p', 'h1', 'h2', 'h3', 'div'].includes(node.tag)) return;

  const paragraph = body.appendParagraph('');
  const style = baseStyle(theme);
  if (node.tag === 'h1') {
    paragraph.setHeading(DocumentApp.ParagraphHeading.HEADING1);
    style.fontSize *= 1.7;
  } else if (node.tag === 'h2') {
    paragraph.setHeading(DocumentApp.ParagraphHeading.HEADING2);
    style.fontSize *= 1.35;
  } else if (node.tag === 'h3') {
    paragraph.setHeading(DocumentApp.ParagraphHeading.HEADING3);
    style.fontSize *= 1.15;
  }
  appendInline(paragraph, children, style);
}

function appendCallout(body, node, theme) {
  const accent = validColor(theme.accent) || '#5F85FF';
  const background = validColor(theme.bg) || '#FAF4EE';
  const table = body.appendTable([['']]);
  const cell = table.getCell(0, 0);
  cell.setBackgroundColor(accent);
  cell.setPaddingTop(10);
  cell.setPaddingBottom(10);
  cell.setPaddingLeft(14);
  cell.setPaddingRight(14);
  const inner = (node.children || []).find(item => item && item.tag === 'div');
  appendInline(cell.getChild(0).asParagraph(), inner ? inner.children || [] : node.children || [], {
    ...baseStyle(theme),
    color: background
  });
}

function appendTable(body, node, theme) {
  const rows = [];
  function collect(current) {
    if (!current || current.type !== 'element') return;
    if (current.tag === 'tr') {
      rows.push(current.children || []);
      return;
    }
    (current.children || []).forEach(collect);
  }
  collect(node);
  const cellsByRow = rows.map(row => row.filter(cell =>
    cell && (cell.tag === 'td' || cell.tag === 'th')
  ));
  if (!cellsByRow.length) return;

  const width = Math.max(...cellsByRow.map(row => row.length));
  const table = body.appendTable(cellsByRow.map(row =>
    Array.from({ length: width }, (_, index) => row[index] ? plainText(row[index]) : '')
  ));
  cellsByRow.forEach((row, rowIndex) => row.forEach((source, columnIndex) => {
    const cell = table.getCell(rowIndex, columnIndex);
    const paragraph = cell.getChild(0).asParagraph();
    const currentText = paragraph.editAsText();
    if (currentText.getText()) currentText.deleteText(0, currentText.getText().length - 1);
    appendInline(paragraph, source.children || [], baseStyle(theme));
    if (source.tag === 'th') {
      const text = paragraph.editAsText();
      if (text.getText()) text.setBold(0, text.getText().length - 1, true);
    }
  }));
}

function appendImage(body, attrs) {
  const image = makeImageBlob(attrs);
  if (!image) return;
  const element = body.appendParagraph('').appendInlineImage(image);
  element.setAltDescription(attrs.alt || 'Afbeelding');
  if (Number(attrs.width) > 0) element.setWidth(Number(attrs.width));
  if (Number(attrs.height) > 0) element.setHeight(Number(attrs.height));
}

function makeImageBlob(attrs) {
  const match = String(attrs.src || '').match(/^data:([^;,]+);base64,([\s\S]+)$/);
  return match
    ? Utilities.newBlob(Utilities.base64Decode(match[2]), match[1], attrs.alt || 'Afbeelding')
    : null;
}

function baseStyle(theme) {
  return {
    font: String(theme.font || "'Outfit', sans-serif").split(',')[0].replace(/['"]/g, '').trim(),
    fontSize: Math.max(1, Number(theme.fontSize || 17) * 0.75),
    color: validColor(theme.text) || '#874800',
    background: null,
    bold: false,
    italic: false,
    underline: false,
    strike: false,
    link: null,
    accent: validColor(theme.accent) || '#5F85FF',
    themeBg: validColor(theme.bg) || '#FAF4EE'
  };
}

function appendInline(container, nodes, inherited) {
  (nodes || []).forEach(node => {
    if (!node) return;
    if (node.type === 'text') {
      if (!node.text) return;
      const text = container.appendText(String(node.text));
      const end = text.getText().length - 1;
      if (end < 0) return;
      text.setFontFamily(0, end, inherited.font);
      text.setFontSize(0, end, inherited.fontSize);
      text.setForegroundColor(0, end, inherited.color);
      text.setBackgroundColor(0, end, inherited.background || '#FFFFFF');
      text.setBold(0, end, Boolean(inherited.bold));
      text.setItalic(0, end, Boolean(inherited.italic));
      text.setUnderline(0, end, Boolean(inherited.underline));
      text.setStrikethrough(0, end, Boolean(inherited.strike));
      if (inherited.link) text.setLinkUrl(0, end, inherited.link);
      return;
    }
    if (node.type !== 'element') return;

    const attrs = node.attributes || {};
    const style = { ...inherited };
    if (['b', 'strong'].includes(node.tag)) style.bold = true;
    if (['i', 'em'].includes(node.tag)) style.italic = true;
    if (node.tag === 'u') style.underline = true;
    if (['s', 'strike', 'del'].includes(node.tag)) style.strike = true;
    if (node.tag === 'a') style.link = attrs.href || style.link;
    if (hasClass(node, 'text-highlight')) {
      style.background = style.accent;
      style.color = style.themeBg;
    }
    if (hasClass(node, 'text-accent')) style.color = style.accent;
    Object.assign(style, parseInlineStyle(attrs.style || ''));

    if (node.tag === 'br') {
      container.appendText('\n');
    } else if (node.tag === 'img') {
      const blob = makeImageBlob(attrs);
      if (blob && typeof container.appendInlineImage === 'function') {
        container.appendInlineImage(blob).setAltDescription(attrs.alt || 'Afbeelding');
      }
    } else {
      appendInline(container, node.children || [], style);
    }
  });
}

function parseInlineStyle(styleText) {
  const style = {};
  String(styleText).split(';').forEach(declaration => {
    const separator = declaration.indexOf(':');
    if (separator < 0) return;
    const key = declaration.slice(0, separator).trim().toLowerCase();
    const value = declaration.slice(separator + 1).trim();
    if (key === 'color') style.color = parseColor(value);
    if (key === 'background-color') style.background = parseColor(value);
    if (key === 'font-family') style.font = value.split(',')[0].replace(/['"]/g, '').trim();
    if (key === 'font-size') {
      const size = parseFloat(value);
      if (size > 0) style.fontSize = value.endsWith('px') ? size * 0.75 : size;
    }
    if (key === 'font-weight') style.bold = value === 'bold' || Number(value) >= 600;
    if (key === 'font-style') style.italic = value === 'italic';
    if (key === 'text-decoration') {
      if (value.includes('underline')) style.underline = true;
      if (value.includes('line-through')) style.strike = true;
    }
  });
  return style;
}

function bodyToHtml(body) {
  const blocks = [];
  for (let index = 0; index < body.getNumChildren(); index++) {
    const child = body.getChild(index);
    if (child.getType() === DocumentApp.ElementType.PARAGRAPH) {
      blocks.push(paragraphToHtml(child.asParagraph()));
    } else if (child.getType() === DocumentApp.ElementType.LIST_ITEM) {
      const items = [];
      const tag = listTag(child.asListItem());
      const listId = child.asListItem().getListId();
      while (index < body.getNumChildren()
        && body.getChild(index).getType() === DocumentApp.ElementType.LIST_ITEM) {
        const item = body.getChild(index).asListItem();
        if (listTag(item) !== tag || item.getListId() !== listId) break;
        items.push('<li>' + paragraphContentToHtml(item) + '</li>');
        index++;
      }
      index--;
      blocks.push('<' + tag + '>' + items.join('') + '</' + tag + '>');
    } else if (child.getType() === DocumentApp.ElementType.TABLE) {
      blocks.push(tableToHtml(child.asTable()));
    }
  }
  return blocks.join('');
}

function listTag(item) {
  return /NUMBER|LATIN|ROMAN/i.test(String(item.getGlyphType())) ? 'ol' : 'ul';
}

function paragraphToHtml(paragraph) {
  const heading = paragraph.getHeading();
  const tag = heading === DocumentApp.ParagraphHeading.HEADING1 ? 'h1'
    : heading === DocumentApp.ParagraphHeading.HEADING2 ? 'h2'
    : heading === DocumentApp.ParagraphHeading.HEADING3 ? 'h3' : 'p';
  return '<' + tag + '>' + paragraphContentToHtml(paragraph) + '</' + tag + '>';
}

function paragraphContentToHtml(paragraph) {
  const content = [];
  for (let index = 0; index < paragraph.getNumChildren(); index++) {
    const child = paragraph.getChild(index);
    if (child.getType() === DocumentApp.ElementType.TEXT) {
      content.push(textToHtml(child.asText()));
    } else if (child.getType() === DocumentApp.ElementType.INLINE_IMAGE) {
      content.push(imageToHtml(child.asInlineImage()));
    }
  }
  return content.join('') || '<br>';
}

function textToHtml(text) {
  const value = text.getText();
  const indices = text.getTextAttributeIndices();
  const pieces = [];
  indices.forEach((start, index) => {
    const end = index + 1 < indices.length ? indices[index + 1] : value.length;
    if (end <= start) return;
    const attrs = text.getAttributes(start);
    const styles = [];
    if (attrs[DocumentApp.Attribute.FONT_FAMILY]) {
      styles.push('font-family:' + cssString(attrs[DocumentApp.Attribute.FONT_FAMILY]));
    }
    if (attrs[DocumentApp.Attribute.FONT_SIZE]) {
      styles.push('font-size:' + attrs[DocumentApp.Attribute.FONT_SIZE] + 'pt');
    }
    if (attrs[DocumentApp.Attribute.FOREGROUND_COLOR]) {
      styles.push('color:' + attrs[DocumentApp.Attribute.FOREGROUND_COLOR]);
    }
    if (attrs[DocumentApp.Attribute.BACKGROUND_COLOR]) {
      styles.push('background-color:' + attrs[DocumentApp.Attribute.BACKGROUND_COLOR]);
    }
    let part = escapeHtml(value.slice(start, end)).replace(/\n/g, '<br>');
    if (styles.length) part = '<span style="' + styles.join(';') + '">' + part + '</span>';
    if (attrs[DocumentApp.Attribute.BOLD]) part = '<strong>' + part + '</strong>';
    if (attrs[DocumentApp.Attribute.ITALIC]) part = '<em>' + part + '</em>';
    if (attrs[DocumentApp.Attribute.UNDERLINE]) part = '<u>' + part + '</u>';
    if (attrs[DocumentApp.Attribute.STRIKETHROUGH]) part = '<s>' + part + '</s>';
    const link = attrs[DocumentApp.Attribute.LINK_URL];
    if (link) part = '<a href="' + escapeHtml(link) + '">' + part + '</a>';
    pieces.push(part);
  });
  return pieces.join('');
}

function tableToHtml(table) {
  if (table.getNumRows() === 1 && table.getRow(0).getNumCells() === 1) {
    const cell = table.getCell(0, 0);
    const background = cell.getBackgroundColor();
    if (background && background.toUpperCase() !== '#FFFFFF') {
      return '<div class="notion-callout"><div class="notion-callout-content">'
        + cellToHtml(cell) + '</div></div>';
    }
  }

  const rows = [];
  for (let rowIndex = 0; rowIndex < table.getNumRows(); rowIndex++) {
    const row = table.getRow(rowIndex);
    const cells = [];
    for (let cellIndex = 0; cellIndex < row.getNumCells(); cellIndex++) {
      const tag = rowIndex === 0 ? 'th' : 'td';
      cells.push('<' + tag + '>' + cellToHtml(row.getCell(cellIndex)) + '</' + tag + '>');
    }
    rows.push('<tr>' + cells.join('') + '</tr>');
  }
  return '<table><tbody>' + rows.join('') + '</tbody></table>';
}

function cellToHtml(cell) {
  const paragraphs = [];
  for (let index = 0; index < cell.getNumChildren(); index++) {
    const child = cell.getChild(index);
    if (child.getType() === DocumentApp.ElementType.PARAGRAPH) {
      paragraphs.push(paragraphToHtml(child.asParagraph()));
    }
  }
  return paragraphs.join('');
}

function imageToHtml(image) {
  const blob = image.getBlob();
  const source = 'data:' + blob.getContentType() + ';base64,'
    + Utilities.base64Encode(blob.getBytes());
  return '<img src="' + source + '" alt="' + escapeHtml(image.getAltDescription() || '') + '">';
}

function plainText(node) {
  if (node.type === 'text') return String(node.text || '');
  return (node.children || []).map(plainText).join('');
}

function hasClass(node, className) {
  return String(node.attributes && node.attributes.class || '').split(/\s+/).includes(className);
}

function validColor(value) {
  return /^#[0-9A-F]{6}$/i.test(String(value || '')) ? String(value).toUpperCase() : null;
}

function parseColor(value) {
  const hex = String(value).match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (hex) {
    const digits = hex[1].length === 3
      ? hex[1].split('').map(char => char + char).join('')
      : hex[1];
    return '#' + digits.toUpperCase();
  }
  const rgb = String(value).match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
  return rgb
    ? '#' + [rgb[1], rgb[2], rgb[3]].map(part =>
      Number(part).toString(16).padStart(2, '0')
    ).join('').toUpperCase()
    : null;
}

function escapeHtml(value) {
  return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function cssString(value) {
  return "'" + String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'";
}
