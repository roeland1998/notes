document.addEventListener('DOMContentLoaded', async () => {
  // --- GOOGLE DRIVE VIA APPS SCRIPT CONFIGURATIE ---
  const DRIVE_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbwzLCDNeOkPTEqMJtWHADG87WmpyB8p-iSYl2hshemOgyKYqU8K6oWeyAM83Ltmvzv71Q/exec';
  const DRIVE_API_TOKEN = 'API_Roeland_2026';

  let isDriveConnected = false;
  let currentFile = null; // { id, name, isDoc }
  let saveTimeout = null;
  let saveQueue = Promise.resolve();
  let isLoadingFile = false;
  let openRequestSequence = 0;

  const editor = document.getElementById('editor');
  const wordCountDisplay = document.getElementById('word-count');
  const saveStatus = document.getElementById('save-status');
  const fileTree = document.getElementById('file-tree');
  const btnOpenFolder = document.getElementById('btn-open-folder');
  const btnNewFile = document.getElementById('btn-new-file');

  const bgPicker = document.getElementById('bg-picker');
  const bgHex = document.getElementById('bg-hex');
  const textPicker = document.getElementById('text-picker');
  const textHex = document.getElementById('text-hex');
  const accentPicker = document.getElementById('accent-picker');
  const accentHex = document.getElementById('accent-hex');
  const btnSaveTheme = document.getElementById('btn-save-theme');
  const customPresetsContainer = document.getElementById('custom-presets-container');

  const fontSizeDec = document.getElementById('font-size-dec');
  const fontSizeInc = document.getElementById('font-size-inc');
  const fontSizeDisplay = document.getElementById('font-size-display');
  let currentFontSize = 17;

  const leftSidebar = document.getElementById('left-sidebar');
  const rightSidebar = document.getElementById('right-sidebar');
  const btnCollapseLeft = document.getElementById('btn-collapse-left');
  const btnExpandLeft = document.getElementById('btn-expand-left');
  const btnCollapseRight = document.getElementById('btn-collapse-right');
  const btnExpandRight = document.getElementById('btn-expand-right');
  const mobileBackdrop = document.getElementById('mobile-backdrop');
  const btnMobileFiles = document.getElementById('btn-mobile-files');
  const btnMobileFormat = document.getElementById('btn-mobile-format');
  const mobileQuery = window.matchMedia('(max-width: 860px)');

  function closeMobileSidebars() {
    leftSidebar.classList.remove('mobile-open');
    rightSidebar.classList.remove('mobile-open');
    document.body.classList.remove('mobile-menu-open');
    mobileBackdrop.classList.remove('visible');
    btnMobileFiles.setAttribute('aria-expanded', 'false');
    btnMobileFormat.setAttribute('aria-expanded', 'false');
  }

  function toggleMobileSidebar(sidebar, button) {
    const shouldOpen = !sidebar.classList.contains('mobile-open');
    closeMobileSidebars();
    if (shouldOpen) {
      sidebar.classList.remove('collapsed');
      sidebar.classList.add('mobile-open');
      document.body.classList.add('mobile-menu-open');
      mobileBackdrop.classList.add('visible');
      button.setAttribute('aria-expanded', 'true');
    }
  }

  btnMobileFiles.addEventListener('click', () => toggleMobileSidebar(leftSidebar, btnMobileFiles));
  btnMobileFormat.addEventListener('click', () => toggleMobileSidebar(rightSidebar, btnMobileFormat));
  mobileBackdrop.addEventListener('click', closeMobileSidebars);
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closeMobileSidebars();
  });
  mobileQuery.addEventListener('change', () => {
    closeMobileSidebars();
    if (mobileQuery.matches) {
      leftSidebar.classList.remove('collapsed');
      rightSidebar.classList.remove('collapsed');
    }
  });

  btnCollapseLeft.addEventListener('click', () => {
    if (mobileQuery.matches) closeMobileSidebars();
    else leftSidebar.classList.add('collapsed');
  });
  btnExpandLeft.addEventListener('click', () => leftSidebar.classList.remove('collapsed'));
  btnCollapseRight.addEventListener('click', () => {
    if (mobileQuery.matches) closeMobileSidebars();
    else rightSidebar.classList.add('collapsed');
  });
  btnExpandRight.addEventListener('click', () => rightSidebar.classList.remove('collapsed'));

  // --- 1. GOOGLE DRIVE KOPPELEN & BESTANDEN LADEN ---
  async function driveRequest(params) {
    const url = new URL(DRIVE_SCRIPT_URL);
    url.searchParams.set('token', DRIVE_API_TOKEN);
    const isSave = params.action === 'save';
    const options = {};
    if (isSave) {
      options.method = 'POST';
      options.headers = { 'Content-Type': 'text/plain;charset=utf-8' };
      options.body = JSON.stringify(params);
    } else {
      Object.entries(params).forEach(([k, v]) => {
        if (v !== undefined && v !== null) {
          url.searchParams.set(k, String(v));
        }
      });
    }

    const res = await fetch(url.toString(), options);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (!data.ok) throw new Error(data.error || 'Drive fout');
    return data;
  }

  async function initDriveFolder() {
    if (!DRIVE_SCRIPT_URL || DRIVE_SCRIPT_URL.startsWith('PLAK_HIER')) {
      alert('Vul eerst jouw Google Apps Script Web App URL in bovenaan script.js.');
      return;
    }

    const data = await driveRequest({ action: 'list' });
    isDriveConnected = true;
    localStorage.setItem('atelier_drive_linked', '1');
    btnNewFile.removeAttribute('disabled');
    btnOpenFolder.textContent = '↻ Map';
    btnOpenFolder.title = `Verbonden met Drive-map: ${data.folderName}`;
    renderFileTree(data.items || []);
  }

  btnOpenFolder.addEventListener('click', async () => {
    try {
      btnOpenFolder.textContent = '⏳ Laden...';
      await initDriveFolder();
    } catch (err) {
      console.error('Kon Google Drive-map niet koppelen:', err);
      btnOpenFolder.textContent = '＋ Map';
      alert('Kon geen verbinding maken met Google Drive: ' + err.message);
    }
  });

  if (localStorage.getItem('atelier_drive_linked') === '1') {
    initDriveFolder().catch(() => {
      btnOpenFolder.textContent = '＋ Map';
    });
  }

  function renderFileTree(items) {
    fileTree.innerHTML = '';
    const treeFrag = buildTree(items);
    fileTree.appendChild(treeFrag);
  }

  function buildTree(items) {
    const container = document.createElement('div');
    container.className = 'folder-contents';

    for (const item of items) {
      if (item.kind === 'directory') {
        const folderDiv = document.createElement('div');
        folderDiv.className = 'tree-item tree-folder';

        const folderName = document.createElement('div');
        folderName.className = 'folder-name';
        folderName.textContent = item.name;
        folderDiv.appendChild(folderName);

        const subContainer = buildTree(item.children || []);
        folderDiv.appendChild(subContainer);
        container.appendChild(folderDiv);
      } else if (item.kind === 'file') {
        const fileDiv = document.createElement('div');
        fileDiv.className = 'tree-item';
        fileDiv.textContent = item.name;
        fileDiv.addEventListener('click', () => {
          openFile(item, fileDiv);
          if (mobileQuery.matches) closeMobileSidebars();
        });
        container.appendChild(fileDiv);
      }
    }
    return container;
  }

  function extractLeadingEmojiLine(line) {
    const trimmed = (line || '').trim();
    if (!trimmed) return null;
    const withoutVariation = trimmed.replace(/[\uFE0E\uFE0F]/g, '');
    if (!withoutVariation || withoutVariation.length > 8) return null;
    const emojiRegex = /^(\p{Extended_Pictographic}|\p{Emoji_Presentation})+$/u;
    return emojiRegex.test(withoutVariation) ? trimmed : null;
  }

  async function openFile(fileItem, element) {
    const requestSequence = ++openRequestSequence;
    isLoadingFile = true;
    clearTimeout(saveTimeout);
    saveTimeout = null;

    try {
      document.querySelectorAll('.tree-item').forEach(el => el.classList.remove('active'));
      element.classList.add('active');

      const data = await driveRequest({ action: 'read', id: fileItem.id });
      if (requestSequence !== openRequestSequence) return;

      const isDoc = Boolean(data.isDoc ?? fileItem.isDoc);
      if (isDoc && data.format !== 'html') {
        throw new Error(
          'De Google Apps Script-koppeling is verouderd: Google Docs wordt als platte tekst teruggestuurd. ' +
          'Vervang en deploy de Apps Script-code uit Code.gs, en probeer opnieuw.'
        );
      }
      currentFile = { id: fileItem.id, name: data.name || fileItem.name, isDoc };

      const rawText = data.content || '';

      let content = rawText;

      if (isDoc) {
        const parsedContent = document.createElement('div');
        parsedContent.innerHTML = rawText;
        const firstBlock = parsedContent.firstElementChild;
        const leadingEmoji = firstBlock?.tagName === 'P' &&
          extractLeadingEmojiLine(firstBlock.textContent);
        if (leadingEmoji) firstBlock.remove();
        content = parsedContent.innerHTML;
        if (data.theme) {
          if (data.theme.bg) updateBgColor(data.theme.bg);
          if (data.theme.text) updateTextColor(data.theme.text);
          if (data.theme.accent) updateAccentColor(data.theme.accent);
          if (data.theme.font) setEditorFont(data.theme.font);
          if (data.theme.fontSize) updateFontSize(Number(data.theme.fontSize), false);
        }
      } else {
        content = rawText.replace(/^<!--EMOJI:.*?-->\r?\n/, '');
      }

      editor.innerHTML = content;
      normalizeListMarkup(editor);
      normalizeImportedFormatting(editor);
      editor.setAttribute('contenteditable', 'true');
      saveStatus.textContent = '';
      updateWordCount();
      updateFontSizeDisplay();
    } catch (err) {
      if (requestSequence !== openRequestSequence) return;
      console.error('Fout bij openen van bestand:', err);
      saveStatus.textContent = err.message;
      alert('Kon bestand niet openen uit Google Drive: ' + err.message);
    } finally {
      if (requestSequence === openRequestSequence) isLoadingFile = false;
    }
  }

  // --- 2. NIEUW GOOGLE DOCUMENT MAKEN IN DRIVE ---
  btnNewFile.addEventListener('click', async () => {
    if (!isDriveConnected) return;
    const rawName = prompt('Naam voor nieuw Google Document:', 'nieuwe-notitie');
    if (!rawName) return;

    const docName = rawName.trim().replace(/\.[^/.]+$/, '');
    if (!docName) return;

    try {
      const created = await driveRequest({
        action: 'create',
        name: docName,
        content: ''
      });

      const listData = await driveRequest({ action: 'list' });
      renderFileTree(listData.items || []);

      const items = fileTree.querySelectorAll('.tree-item');
      for (const item of items) {
        if (item.textContent.includes(created.name || docName)) {
          item.click();
          break;
        }
      }
    } catch (err) {
      alert('Kon Google Document niet aanmaken in Google Drive: ' + err.message);
    }
  });

  // --- 3. AUTOMATISCH OPSLAAN NAAR GOOGLE DRIVE ---
  async function saveCurrentFile() {
    if (!currentFile || !isDriveConnected || isLoadingFile) return;
    const file = currentFile;
    const currentTitle = file.name.replace(/\.[^/.]+$/, '');
    const fileContent = file.isDoc
      ? {
        theme: {
          bg: bgPicker.value.toUpperCase(),
          text: textPicker.value.toUpperCase(),
          accent: accentPicker.value.toUpperCase(),
          font: getComputedStyle(document.documentElement).getPropertyValue('--editor-font').trim(),
          fontSize: currentFontSize
        },
        nodes: Array.from(editor.childNodes, serializeNode).filter(Boolean)
      }
      : editor.innerHTML;
    const request = {
      action: 'save',
      id: file.id,
      title: currentTitle,
      content: fileContent
    };
    const pendingSave = saveQueue.then(() => driveRequest(request));
    saveQueue = pendingSave.catch(() => {});

    try {
      await pendingSave;
      if (currentFile?.id !== file.id) return;
      saveStatus.textContent = '';

      if (currentTitle && file.isDoc && file.name !== currentTitle) {
        file.name = currentTitle;
      }
    } catch (err) {
      console.error('Fout bij opslaan naar Drive:', err);
      const message = err instanceof Error ? err.message : String(err);
      if (currentFile?.id === file.id) {
        saveStatus.textContent = `Opslaan mislukt: ${message}`;
      }
    }
  }

  function serializeNode(node) {
    if (node.nodeType === Node.TEXT_NODE) {
      return node.textContent ? { type: 'text', text: node.textContent } : null;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return null;

    const element = node;
    const attributes = {};
    for (const name of ['class', 'style', 'href', 'src', 'alt', 'data-href', 'width', 'height']) {
      const value = element.getAttribute(name);
      if (value) attributes[name] = value;
    }
    return {
      type: 'element',
      tag: element.tagName.toLowerCase(),
      attributes,
      children: Array.from(element.childNodes, serializeNode).filter(Boolean)
    };
  }

  function mergeAdjacentLists(root) {
    Array.from(root.querySelectorAll('ul, ol')).forEach(list => {
      if (!list.parentNode) return;
      let sibling = list.nextSibling;

      while (sibling) {
        const emptyParagraphs = [];
        while (sibling && (
          (sibling.nodeType === Node.TEXT_NODE && !sibling.textContent.trim()) ||
          (sibling.nodeType === Node.ELEMENT_NODE && sibling.tagName === 'P' &&
            !sibling.textContent.trim() && !sibling.querySelector('br, img'))
        )) {
          if (sibling.nodeType === Node.ELEMENT_NODE) emptyParagraphs.push(sibling);
          sibling = sibling.nextSibling;
        }

        if (!sibling || sibling.nodeType !== Node.ELEMENT_NODE || sibling.tagName !== list.tagName) break;

        emptyParagraphs.forEach(paragraph => paragraph.remove());
        while (sibling.firstChild) list.appendChild(sibling.firstChild);
        const nextSibling = sibling.nextSibling;
        sibling.remove();
        sibling = nextSibling;
      }
    });
  }

  function removeEmptyParagraphsAroundLists(root) {
    const isEmptyParagraph = node => node.nodeType === Node.ELEMENT_NODE &&
      node.tagName === 'P' && !node.textContent.trim() && !node.querySelector('br, img');

    Array.from(root.querySelectorAll('ul, ol')).forEach(list => {
      ['previousSibling', 'nextSibling'].forEach(direction => {
        let sibling = list[direction];
        while (sibling) {
          if (sibling.nodeType === Node.TEXT_NODE && !sibling.textContent.trim()) {
            sibling = sibling[direction];
            continue;
          }
          if (!isEmptyParagraph(sibling)) break;
          const emptyParagraph = sibling;
          sibling = sibling[direction];
          emptyParagraph.remove();
        }
      });
    });
  }

  function normalizeListMarkup(root) {
    Array.from(root.querySelectorAll('p > ul, p > ol')).forEach(list => {
      const paragraph = list.parentElement;
      const parent = paragraph.parentNode;
      if (!parent) return;

      const afterParagraph = paragraph.cloneNode(false);
      const siblings = Array.from(paragraph.childNodes);
      const listIndex = siblings.indexOf(list);
      siblings.slice(listIndex + 1).forEach(node => afterParagraph.appendChild(node));
      list.remove();

      const insertionPoint = paragraph.nextSibling;
      const hasParagraphContent = paragraph.textContent.trim() || paragraph.querySelector('br, img');
      if (!hasParagraphContent) paragraph.remove();

      parent.insertBefore(list, insertionPoint);
      const hasFollowingContent = afterParagraph.textContent.trim() || afterParagraph.querySelector('br, img');
      if (hasFollowingContent) parent.insertBefore(afterParagraph, insertionPoint);
    });

    removeEmptyParagraphsAroundLists(root);
    mergeAdjacentLists(root);
  }

  editor.addEventListener('input', () => {
    updateWordCount();
    clearTimeout(saveTimeout);
    saveTimeout = setTimeout(saveCurrentFile, 600);
  });

  // --- 4. TEKSTOPMAAK, LINKS & TOOLBARS ---
  document.querySelectorAll('[data-command]').forEach(btn => {
    btn.addEventListener('mousedown', (event) => event.preventDefault());
    btn.addEventListener('click', () => {
      runEditorCommand(btn.dataset.command);
    });
  });

  function runEditorCommand(command) {
    editor.focus();
    document.execCommand(command, false, null);
    if (command === 'insertUnorderedList') normalizeListMarkup(editor);
    saveCurrentFile();
  }

  document.querySelectorAll('[data-block]').forEach(btn => {
    btn.addEventListener('mousedown', (event) => event.preventDefault());
    btn.addEventListener('click', () => {
      applyBlockFormat(btn.dataset.block);
      saveCurrentFile();
    });
  });

  function getEditorRange() {
    const selection = window.getSelection();
    if (!selection.rangeCount) return null;
    const range = selection.getRangeAt(0);
    return editor.contains(range.commonAncestorContainer) ? range : null;
  }

  function getSelectedRange() {
    const range = getEditorRange();
    return range && !range.collapsed ? range : null;
  }

  function getSelectedTextSegments(range) {
    const segments = [];
    const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
    let node;

    while ((node = walker.nextNode())) {
      if (!range.intersectsNode(node)) continue;
      const start = range.startContainer === node ? range.startOffset : 0;
      const end = range.endContainer === node ? range.endOffset : node.length;
      if (end > start) segments.push({ node, start, end });
    }

    return segments;
  }

  function rangeCoversElement(range, element) {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    const first = walker.nextNode();
    if (!first) return false;

    let last = first;
    let node;
    while ((node = walker.nextNode())) last = node;

    const startPoint = document.createRange();
    startPoint.setStart(first, 0);
    startPoint.collapse(true);
    const endPoint = document.createRange();
    endPoint.setStart(last, last.length);
    endPoint.collapse(true);

    return range.compareBoundaryPoints(Range.START_TO_START, startPoint) <= 0
      && range.compareBoundaryPoints(Range.END_TO_END, endPoint) >= 0;
  }

  function getColorWrapper(node) {
    let element = node.parentElement;
    while (element && editor.contains(element)) {
      if (element.classList.contains('text-accent') ||
        element.classList.contains('text-theme-color')) {
        return element;
      }
      if (element === editor) break;
      element = element.parentElement;
    }
    return null;
  }

  function getClosestBlock(node) {
    const element = node.nodeType === Node.TEXT_NODE ? node.parentElement : node;
    return element.closest('p, h1, h2, h3, li, div') || editor;
  }

  function getTextOffset(root, container, offset) {
    const range = document.createRange();
    range.selectNodeContents(root);
    range.setEnd(container, offset);
    return range.toString().length;
  }

  function getTextPoint(root, offset) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let remaining = offset;
    let textNode;
    while ((textNode = walker.nextNode())) {
      if (remaining <= textNode.length) return [textNode, remaining];
      remaining -= textNode.length;
    }
    return [root, root.childNodes.length];
  }

  function applyBlockFormat(tagName) {
    const range = getEditorRange();
    if (!range) return;

    const startBlock = getClosestBlock(range.startContainer);
    const endBlock = getClosestBlock(range.endContainer);
    const tag = tagName.toLowerCase();
    const supportedBlocks = ['p', 'div', 'h1', 'h2', 'h3'];

    if (startBlock === endBlock && startBlock !== editor &&
      supportedBlocks.includes(startBlock.tagName.toLowerCase())) {
      if (startBlock.tagName.toLowerCase() === tag) return;

      const startOffset = getTextOffset(startBlock, range.startContainer, range.startOffset);
      const endOffset = getTextOffset(startBlock, range.endContainer, range.endOffset);
      const replacement = document.createElement(tag);

      Array.from(startBlock.attributes).forEach(attribute => {
        replacement.setAttribute(attribute.name, attribute.value);
      });
      replacement.style.removeProperty('font-size');
      while (startBlock.firstChild) replacement.appendChild(startBlock.firstChild);
      if (/^h[1-3]$/.test(startBlock.tagName.toLowerCase()) && /^h[1-3]$/.test(tag)) {
        replacement.querySelectorAll('[style]').forEach(element => {
          element.style.removeProperty('font-size');
          if (!element.style.cssText) element.removeAttribute('style');
        });
      }
      startBlock.replaceWith(replacement);

      const [startNode, startPosition] = getTextPoint(replacement, startOffset);
      const [endNode, endPosition] = getTextPoint(replacement, endOffset);
      const restoredRange = document.createRange();
      restoredRange.setStart(startNode, startPosition);
      restoredRange.setEnd(endNode, endPosition);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(restoredRange);
      return;
    }

    editor.focus();
    document.execCommand('formatBlock', false, tagName);
  }

  function wrapSelectedText(className) {
    const selection = window.getSelection();
    const range = getSelectedRange();
    if (!range) {
      alert('Selecteer eerst een woord of stukje tekst.');
      return;
    }

    const segments = getSelectedTextSegments(range);
    if (!segments.length) {
      return;
    }

    const colorStates = segments.map(({ node }) => {
      const wrapper = getColorWrapper(node);
      return {
        wrapper,
        className: wrapper && wrapper.classList.contains('text-accent')
          ? 'text-accent'
          : wrapper ? 'text-theme-color' : null
      };
    });
    const targetClass = colorStates.every(state => state.className === 'text-accent')
      ? 'text-theme-color'
      : className;
    const resultSegments = segments.map(({ node, start, end }) => ({
      startNode: node,
      start,
      endNode: node,
      end
    }));
    const wrappersToUpdate = new Set();

    segments.forEach((_, reverseIndex) => {
      const index = segments.length - reverseIndex - 1;
      const segment = segments[index];
      const state = colorStates[index];
      if (state.wrapper && rangeCoversElement(range, state.wrapper)) {
        wrappersToUpdate.add(state.wrapper);
      } else {
        const segmentRange = document.createRange();
        segmentRange.setStart(segment.node, segment.start);
        segmentRange.setEnd(segment.node, segment.end);
        const span = document.createElement('span');
        span.className = targetClass;
        span.appendChild(segmentRange.extractContents());
        segmentRange.insertNode(span);
        resultSegments[index] = {
          startNode: span.firstChild,
          start: 0,
          endNode: span.lastChild,
          end: span.lastChild.textContent.length
        };
      }
    });

    wrappersToUpdate.forEach(span => {
      span.classList.remove('text-accent', 'text-theme-color');
      span.classList.add(targetClass);
    });

    const restoredRange = document.createRange();
    restoredRange.setStart(resultSegments[0].startNode, resultSegments[0].start);
    const lastSegment = resultSegments[resultSegments.length - 1];
    restoredRange.setEnd(lastSegment.endNode, lastSegment.end);
    selection.removeAllRanges();
    selection.addRange(restoredRange);
    saveCurrentFile();
  }

  document.getElementById('btn-highlight').addEventListener('mousedown', (event) => {
    event.preventDefault();
  });
  function toggleHighlight() {
    const range = getSelectedRange();
    if (!range) {
      alert('Selecteer eerst een woord of stukje tekst.');
      return;
    }
    const node = range.commonAncestorContainer;
    const element = node.nodeType === Node.TEXT_NODE ? node.parentElement : node;
    const highlightElement = element.closest('.text-highlight');

    if (highlightElement) {
      const parent = highlightElement.parentNode;
      while (highlightElement.firstChild) {
        parent.insertBefore(highlightElement.firstChild, highlightElement);
      }
      parent.removeChild(highlightElement);
    } else {
      const span = document.createElement('span');
      span.className = 'text-highlight';
      const extracted = range.extractContents();
      removeThemeColorClasses(extracted);
      span.appendChild(extracted);
      range.insertNode(span);
    }
    window.getSelection().removeAllRanges();
    saveCurrentFile();
  }
  document.getElementById('btn-highlight').addEventListener('click', toggleHighlight);

  function normalizeImportedFormatting(root) {
    const accent = accentPicker.value.toUpperCase();
    const background = bgPicker.value.toUpperCase();
    const text = textPicker.value.toUpperCase();
    root.querySelectorAll('span[style]').forEach(span => {
      const inlineBackground = normalizeCssColor(span.style.backgroundColor);
      const inlineColor = normalizeCssColor(span.style.color);

      if (inlineBackground === accent && inlineColor === background) {
        span.classList.add('text-highlight');
        span.style.removeProperty('background-color');
        span.style.removeProperty('color');
      } else if (inlineBackground) {
        span.style.removeProperty('background-color');
      } else if (inlineColor === accent && !inlineBackground) {
        span.classList.add('text-accent');
        span.style.removeProperty('color');
      } else if (inlineColor === text && !inlineBackground) {
        span.classList.add('text-theme-color');
        span.style.removeProperty('color');
      }

      if (!span.style.cssText) span.removeAttribute('style');
    });
  }

  function removeThemeColorClasses(root) {
    root.querySelectorAll('.text-theme-color, .text-accent, .text-highlight').forEach(span => {
      span.classList.remove('text-theme-color', 'text-accent', 'text-highlight');
      if (!span.className) span.removeAttribute('class');
    });
  }

  function normalizeCssColor(value) {
    const hex = value.match(/^#([0-9a-f]{6})$/i);
    if (hex) return `#${hex[1].toUpperCase()}`;
    const rgb = value.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
    return rgb
      ? `#${[rgb[1], rgb[2], rgb[3]].map(part =>
        Number(part).toString(16).padStart(2, '0')
      ).join('').toUpperCase()}`
      : null;
  }

  const colorButton = document.getElementById('btn-color');
  colorButton.addEventListener('mousedown', (event) => event.preventDefault());
  colorButton.addEventListener('click', () => wrapSelectedText('text-accent'));

  editor.addEventListener('click', (e) => {
    if (e.altKey) return;

    const anchor = e.target.closest('a');
    if (anchor && anchor.href) {
      e.preventDefault();
      window.open(anchor.href, '_blank', 'noopener,noreferrer');
    }
  });

  let listShortcutPending = false;
  editor.addEventListener('keydown', (e) => {
    const isOptionEight = e.altKey && !e.metaKey && !e.ctrlKey &&
      (e.code === 'Digit8' || e.key === '•');
    if (isOptionEight) {
      e.preventDefault();
      listShortcutPending = true;
      insertTextAtSelection('•');
      return;
    }

    if (listShortcutPending) {
      listShortcutPending = false;
      if (e.key === ' ' && startListFromBulletShortcut()) {
        e.preventDefault();
        return;
      }
    }

    if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey) {
      const shortcut = e.key.toLowerCase();
      if (shortcut === '1' || shortcut === '2') {
        e.preventDefault();
        applyBlockFormat(shortcut === '1' ? 'H1' : 'H2');
        saveCurrentFile();
        return;
      }
      if (shortcut === 'm') {
        e.preventDefault();
        toggleHighlight();
        return;
      }
      if (shortcut === 'k') {
        e.preventDefault();
        wrapSelectedText('text-accent');
        return;
      }
    }

    if (e.key === 'Tab') {
      e.preventDefault();
      editor.focus();
      if (e.shiftKey) {
        document.execCommand('outdent', false, null);
      } else {
        document.execCommand('indent', false, null);
      }
      saveCurrentFile();
    }
  });

  function insertTextAtSelection(text) {
    const range = getEditorRange();
    if (!range) return;

    range.deleteContents();
    const textNode = document.createTextNode(text);
    range.insertNode(textNode);
    range.setStartAfter(textNode);
    range.collapse(true);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
  }

  function startListFromBulletShortcut() {
    const range = getEditorRange();
    if (!range || !range.collapsed) return false;

    const block = getClosestBlock(range.startContainer);
    if (block === editor || !['P', 'DIV'].includes(block.tagName)) return false;

    const beforeCaret = document.createRange();
    beforeCaret.selectNodeContents(block);
    beforeCaret.setEnd(range.startContainer, range.startOffset);
    if (beforeCaret.toString() !== '•' || block.textContent !== '•') return false;

    block.replaceChildren();
    const list = document.createElement('ul');
    const item = document.createElement('li');
    list.appendChild(item);
    block.replaceWith(list);

    const caret = document.createRange();
    caret.selectNodeContents(item);
    caret.collapse(true);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(caret);
    normalizeListMarkup(editor);
    saveCurrentFile();
    return true;
  }

  // --- 5. VORMGEVING, KLEUREN & CUSTOM SFEREN ---
  function normalizeHex(value) {
    let hex = value.trim();
    if (!hex.startsWith('#')) hex = '#' + hex;
    if (/^#[0-9A-Fa-f]{3}$/.test(hex)) hex = '#' + hex[1] + hex[1] + hex[2] + hex[2] + hex[3] + hex[3];
    return /^#[0-9A-Fa-f]{6}$/.test(hex) ? hex.toUpperCase() : null;
  }

  function updateBgColor(color, updateInput = true) {
    document.documentElement.style.setProperty('--bg-color', color);
    bgPicker.value = color;
    if (updateInput) bgHex.value = color;
    localStorage.setItem('atelier_bg', color);

    const metaThemeColor = document.getElementById('theme-color-meta');
    if (metaThemeColor) {
      metaThemeColor.setAttribute('content', color);
    }
  }

  function updateTextColor(color, updateInput = true) {
    document.documentElement.style.setProperty('--text-color', color);
    textPicker.value = color;
    if (updateInput) textHex.value = color;
    localStorage.setItem('atelier_text', color);
  }

  function updateAccentColor(color, updateInput = true) {
    document.documentElement.style.setProperty('--accent-color', color);
    accentPicker.value = color;
    if (updateInput) accentHex.value = color;
    localStorage.setItem('atelier_accent', color);
  }

  function updateFontSize(sizePx, save = true) {
    sizePx = Math.max(8, Math.min(72, Math.round(sizePx)));
    const changedSelection = applyFontSizeToSelection(sizePx);

    if (!changedSelection) {
      currentFontSize = sizePx;
      document.documentElement.style.setProperty('--font-size-base', sizePx + 'px');
    }
    updateFontSizeDisplay();

    if (save) {
      if (!changedSelection) localStorage.setItem('atelier_fontsize', sizePx);
      scheduleSaveCurrentFile();
    }
  }

  function applyFontSizeToSelection(sizePx) {
    const range = getEditorRange();
    if (!range) return false;

    if (range.collapsed) {
      const block = getClosestBlock(range.startContainer);
      if (block === editor) return false;

      const caretOffset = getTextOffset(block, range.startContainer, range.startOffset);
      const blockRange = document.createRange();
      blockRange.selectNodeContents(block);
      if (blockRange.collapsed) {
        block.style.fontSize = `${sizePx}px`;
        return true;
      }

      const span = document.createElement('span');
      span.style.fontSize = `${sizePx}px`;
      span.appendChild(blockRange.extractContents());
      blockRange.insertNode(span);
      const [caretNode, caretPosition] = getTextPoint(span, caretOffset);
      const restoredRange = document.createRange();
      restoredRange.setStart(caretNode, caretPosition);
      restoredRange.collapse(true);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(restoredRange);
      return true;
    }

    const selector = 'p, h1, h2, h3, li, div';
    let blocks = Array.from(editor.querySelectorAll(selector)).filter(block =>
      !block.querySelector(selector) && range.intersectsNode(block)
    );
    if (!blocks.length) {
      const block = getClosestBlock(range.startContainer);
      if (block !== editor && block === getClosestBlock(range.endContainer)) {
        blocks = [block];
      }
    }

    const segments = blocks.map(block => {
      const segment = document.createRange();
      if (block.contains(range.startContainer)) {
        segment.setStart(range.startContainer, range.startOffset);
      } else {
        segment.setStart(block, 0);
      }
      if (block.contains(range.endContainer)) {
        segment.setEnd(range.endContainer, range.endOffset);
      } else {
        segment.setEnd(block, block.childNodes.length);
      }
      return segment;
    }).filter(segment => !segment.collapsed);

    if (!segments.length) return false;

    const wrappers = [];
    segments.slice().reverse().forEach(segment => {
      const span = document.createElement('span');
      span.style.fontSize = `${sizePx}px`;
      span.appendChild(segment.extractContents());
      segment.insertNode(span);
      wrappers.unshift(span);
    });

    const restoredRange = document.createRange();
    restoredRange.setStart(wrappers[0], 0);
    restoredRange.setEnd(wrappers[wrappers.length - 1],
      wrappers[wrappers.length - 1].childNodes.length);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(restoredRange);
    return true;
  }

  function getCurrentFontSize() {
    const range = getEditorRange();
    if (!range) return currentFontSize;
    const node = range.startContainer.nodeType === Node.TEXT_NODE
      ? range.startContainer.parentElement
      : range.startContainer;
    const size = parseFloat(getComputedStyle(node).fontSize);
    return Number.isFinite(size) ? Math.round(size) : currentFontSize;
  }

  function updateFontSizeDisplay() {
    fontSizeDisplay.textContent = `${getCurrentFontSize()}px`;
  }

  document.addEventListener('selectionchange', updateFontSizeDisplay);
  fontSizeDec.addEventListener('mousedown', event => event.preventDefault());
  fontSizeInc.addEventListener('mousedown', event => event.preventDefault());

  bgPicker.addEventListener('input', (e) => {
    updateBgColor(e.target.value.toUpperCase());
    scheduleSaveCurrentFile();
  });
  textPicker.addEventListener('input', (e) => {
    updateTextColor(e.target.value.toUpperCase());
    scheduleSaveCurrentFile();
  });
  accentPicker.addEventListener('input', (e) => {
    updateAccentColor(e.target.value.toUpperCase());
    scheduleSaveCurrentFile();
  });

  bgHex.addEventListener('input', (e) => {
    const hex = normalizeHex(e.target.value);
    if (hex) {
      updateBgColor(hex, false);
      scheduleSaveCurrentFile();
    }
  });
  bgHex.addEventListener('blur', (e) => {
    bgHex.value = normalizeHex(e.target.value) || bgPicker.value.toUpperCase();
  });

  textHex.addEventListener('input', (e) => {
    const hex = normalizeHex(e.target.value);
    if (hex) {
      updateTextColor(hex, false);
      scheduleSaveCurrentFile();
    }
  });
  textHex.addEventListener('blur', (e) => {
    textHex.value = normalizeHex(e.target.value) || textPicker.value.toUpperCase();
  });

  accentHex.addEventListener('input', (e) => {
    const hex = normalizeHex(e.target.value);
    if (hex) {
      updateAccentColor(hex, false);
      scheduleSaveCurrentFile();
    }
  });
  accentHex.addEventListener('blur', (e) => {
    accentHex.value = normalizeHex(e.target.value) || accentPicker.value.toUpperCase();
  });

  fontSizeDec.addEventListener('click', () => updateFontSize(getCurrentFontSize() - 1, true));
  fontSizeInc.addEventListener('click', () => updateFontSize(getCurrentFontSize() + 1, true));

  function getCustomThemes() {
    try {
      return JSON.parse(localStorage.getItem('atelier_custom_themes')) || [];
    } catch {
      return [];
    }
  }

  function renderCustomThemes() {
    customPresetsContainer.innerHTML = '';
    const themes = getCustomThemes();

    if (themes.length === 0) {
      customPresetsContainer.innerHTML = '<span style="font-size: 11px; opacity: 0.4;">Nog geen eigen sferen opgeslagen.</span>';
      return;
    }

    themes.forEach((theme, index) => {
      const wrapper = document.createElement('div');
      wrapper.className = 'custom-theme-wrapper';

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'custom-theme-btn';
      btn.style.backgroundColor = theme.bg;
      btn.style.color = theme.text;
      btn.innerHTML = `<span>Hallo</span><span class="theme-accent-dot" style="background-color: ${theme.accent};"></span>`;
      btn.title = `Achtergrond: ${theme.bg}, Tekst: ${theme.text}, Accent: ${theme.accent}`;

      btn.addEventListener('click', () => {
        updateBgColor(theme.bg);
        updateTextColor(theme.text);
        if (theme.accent) updateAccentColor(theme.accent);
        scheduleSaveCurrentFile();
      });

      const delBtn = document.createElement('span');
      delBtn.className = 'delete-theme';
      delBtn.textContent = '×';
      delBtn.title = 'Verwijder sfeer';
      delBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        themes.splice(index, 1);
        localStorage.setItem('atelier_custom_themes', JSON.stringify(themes));
        renderCustomThemes();
      });

      wrapper.appendChild(btn);
      wrapper.appendChild(delBtn);
      customPresetsContainer.appendChild(wrapper);
    });
  }

  btnSaveTheme.addEventListener('click', () => {
    const themes = getCustomThemes();
    const newTheme = {
      bg: bgPicker.value.toUpperCase(),
      text: textPicker.value.toUpperCase(),
      accent: accentPicker.value.toUpperCase()
    };

    if (!themes.some(t => t.bg === newTheme.bg && t.text === newTheme.text && t.accent === newTheme.accent)) {
      themes.push(newTheme);
      localStorage.setItem('atelier_custom_themes', JSON.stringify(themes));
      renderCustomThemes();
    }
  });

  renderCustomThemes();

  // --- LETTERTYPE SELECTIE ---
  const fontDropdown = document.getElementById('font-dropdown');
  const fontTrigger = fontDropdown.querySelector('.custom-select-trigger');
  const fontTriggerText = document.getElementById('selected-font-name');
  const fontOptions = fontDropdown.querySelectorAll('.custom-option');
  let fontBeforeOpen = '';

  fontTrigger.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!fontDropdown.classList.contains('open')) {
      fontBeforeOpen = getComputedStyle(document.documentElement).getPropertyValue('--editor-font').trim();
    }
    fontDropdown.classList.toggle('open');
  });

  window.addEventListener('click', () => {
    fontDropdown.classList.remove('open');
  });

  fontOptions.forEach(option => {
    const fontValue = option.getAttribute('data-value');

    option.addEventListener('mouseenter', () => {
      document.documentElement.style.setProperty('--editor-font', fontValue);
    });

    option.addEventListener('mouseleave', () => {
      const activeOpt = fontDropdown.querySelector('.custom-option.selected');
      if (activeOpt) {
        document.documentElement.style.setProperty('--editor-font', activeOpt.getAttribute('data-value'));
      } else {
        document.documentElement.style.setProperty('--editor-font', fontBeforeOpen);
      }
    });

    option.addEventListener('click', (e) => {
      e.stopPropagation();
      fontOptions.forEach(opt => opt.classList.remove('selected'));
      option.classList.add('selected');

      fontTriggerText.textContent = option.textContent;
      setEditorFont(fontValue);
      localStorage.setItem('atelier_font', fontValue);

      fontBeforeOpen = fontValue;
      fontDropdown.classList.remove('open');
      scheduleSaveCurrentFile();
    });
  });

  function setEditorFont(fontValue) {
    document.documentElement.style.setProperty('--editor-font', fontValue);
    fontOptions.forEach(opt => {
      const selected = opt.getAttribute('data-value') === fontValue;
      opt.classList.toggle('selected', selected);
      if (selected) fontTriggerText.textContent = opt.textContent;
    });
    fontBeforeOpen = fontValue;
  }

  function scheduleSaveCurrentFile() {
    clearTimeout(saveTimeout);
    saveTimeout = setTimeout(saveCurrentFile, 600);
  }

  function loadSavedPreferences() {
    if (localStorage.getItem('atelier_bg')) updateBgColor(localStorage.getItem('atelier_bg'));
    if (localStorage.getItem('atelier_text')) updateTextColor(localStorage.getItem('atelier_text'));
    if (localStorage.getItem('atelier_accent')) updateAccentColor(localStorage.getItem('atelier_accent'));

    const savedFontSize = parseInt(localStorage.getItem('atelier_fontsize'), 10);
    if (!isNaN(savedFontSize)) {
      updateFontSize(savedFontSize, false);
    }

    const savedFont = localStorage.getItem('atelier_font') || "'Outfit', sans-serif";
    document.documentElement.style.setProperty('--editor-font', savedFont);
    fontOptions.forEach(opt => {
      if (opt.getAttribute('data-value') === savedFont) {
        opt.classList.add('selected');
        fontTriggerText.textContent = opt.textContent;
      }
    });
  }
  loadSavedPreferences();

  function updateWordCount() {
    const text = editor.innerText.trim();
    const words = text ? text.split(/\s+/).length : 0;
    wordCountDisplay.textContent = `${words} ${words === 1 ? 'woord' : 'woorden'}`;
  }
});
