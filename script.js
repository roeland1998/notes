// Dit bestand bestuurt de knoppen, editor en opslag van Atelier.
// Deze startregel wacht tot de HTML-pagina klaar is voordat de code elementen opzoekt.
document.addEventListener('DOMContentLoaded', async () => {
  // Leeswijzer: `const` is een vaste naam, `let` mag later veranderen,
  // `function` groepeert herbruikbare stappen en `async/await` wacht op bijvoorbeeld een bestand.
  // `addEventListener` voert code uit als iemand klikt, typt of een andere actie doet.
  // --- GOOGLE APPS SCRIPT-OVERDRACHT ---
  // Deze gegevens verbinden de twee optionele functies met de Apps Script-code:
  // oude notities kopiëren uit Drive en een losse Google Doc maken om te delen.
  const DRIVE_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbwzLCDNeOkPTEqMJtWHADG87WmpyB8p-iSYl2hshemOgyKYqU8K6oWeyAM83Ltmvzv71Q/exec';
  const DRIVE_API_TOKEN = 'API_Roeland_2026';

  // IndexedDB bewaart alleen de koppeling naar de gekozen map, niet de notitietekst.
  const LOCAL_DB_NAME = 'atelier-local-files';
  const LOCAL_DB_STORE = 'settings';

  // `let` is een waarde die later kan veranderen; `null` betekent hier: nog niets gekozen.
  let localDirectoryHandle = null;
  let currentFile = null;
  let draggedFile = null;
  let saveTimeout = null;

  // Deze wachtrij voert autosaves één voor één uit zodat ze elkaar niet overschrijven.
  let saveQueue = Promise.resolve();
  let isLoadingFile = false;

  // Dit nummer zorgt dat een trage oude open-actie een nieuwere niet terugdraait.
  let openRequestSequence = 0;

  // `getElementById` koppelt JavaScript aan bestaande elementen in index.html.
  const editor = document.getElementById('editor');
  const wordCountDisplay = document.getElementById('word-count');
  const saveStatus = document.getElementById('save-status');
  const fileTree = document.getElementById('file-tree');
  const btnOpenFolder = document.getElementById('btn-open-folder');
  const btnNewFile = document.getElementById('btn-new-file');
  const btnImportDrive = document.getElementById('btn-import-drive');
  const btnExportDoc = document.getElementById('btn-export-doc');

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

  // Sluit beide mobiele menu's en zet hun toegankelijkheidsstatus terug.
  function closeMobileSidebars() {
    leftSidebar.classList.remove('mobile-open');
    rightSidebar.classList.remove('mobile-open');
    document.body.classList.remove('mobile-menu-open');
    mobileBackdrop.classList.remove('visible');
    btnMobileFiles.setAttribute('aria-expanded', 'false');
    btnMobileFormat.setAttribute('aria-expanded', 'false');
  }

  // Opent of sluit één zijmenu op een smal scherm.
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

  // Een klik op deze knoppen toont het bijbehorende menu op mobiel.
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

  // Op een groot scherm klappen deze knoppen de zijbalken in of uit.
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

  // --- 1. LOKALE BESTANDEN EN DRIVE-OVERDRACHT ---
  // Vraagt informatie op bij Apps Script; alleen Drive-import en Docs-export gebruiken dit.
  async function driveRequest(params) {
    const url = new URL(DRIVE_SCRIPT_URL);
    url.searchParams.set('token', DRIVE_API_TOKEN);

    // Opslaan van de Google Doc stuurt de gegevens in de berichtinhoud; andere acties gebruiken de URL.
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

    // `await` wacht op antwoord van Google voordat de functie verdergaat.
    const res = await fetch(url.toString(), options);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (!data.ok) throw new Error(data.error || 'Drive fout');
    return data;
  }

  // Leest de huidige kleuren en het lettertype uit de instellingen van Atelier.
  function getCurrentTheme() {
    return {
      bg: bgPicker.value.toUpperCase(),
      text: textPicker.value.toUpperCase(),
      accent: accentPicker.value.toUpperCase(),
      font: getComputedStyle(document.documentElement).getPropertyValue('--editor-font').trim(),
      fontSize: currentFontSize
    };
  }

  // Zet speciale tekens om zodat tekst veilig in HTML-attributen kan worden geplaatst.
  function escapeHtmlValue(value) {
    return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  // Accepteert alleen een kleur in de vorm #RRGGBB; anders wordt de standaardkleur gebruikt.
  function safeThemeColor(value, fallback) {
    const color = String(value || '');
    return /^#[0-9A-F]{6}$/i.test(color) ? color.toUpperCase() : fallback;
  }

  // Verwijdert actieve of onveilige HTML uit een notitie voordat die in de editor wordt geopend.
  function sanitizeNoteHtml(html) {
    const parsed = new DOMParser().parseFromString(String(html || ''), 'text/html');

    // Verwijder elementen die scripts kunnen uitvoeren of inhoud buiten de notitie kunnen laden.
    parsed.body.querySelectorAll('script, style, iframe, object, embed, form, svg, math, video, audio')
      .forEach(element => element.remove());
    parsed.body.querySelectorAll('*').forEach(element => {
      Array.from(element.attributes).forEach(attribute => {
        const name = attribute.name.toLowerCase();
        const value = attribute.value.trim();

        // Verwijder gebeurteniscode en attributen die verborgen bronnen kunnen laden.
        if (name.startsWith('on') || ['srcdoc', 'srcset', 'background'].includes(name)) {
          element.removeAttribute(attribute.name);
          return;
        }
        // Laat alleen gewone web-, e-mail- en interne links toe (plus afbeeldingen).
        if (['href', 'src', 'xlink:href', 'formaction'].includes(name)) {
          const safeUrl = /^(https?:|mailto:|#)/i.test(value)
            || (name === 'src' && /^data:image\/(?:png|gif|jpe?g|webp);base64,/i.test(value));
          if (!safeUrl) element.removeAttribute(attribute.name);
        }
        if (name === 'style' && /(url\s*\(|expression\s*\()/i.test(value)) {
          element.removeAttribute(attribute.name);
        }
      });
    });
    return parsed.body.innerHTML;
  }

  // Bouwt een zelfstandig HTML-bestand: notitietekst, opmaak en gekozen thema zitten erin.
  // De regels tussen de backticks zijn uitvoerbare HTML/CSS-tekst, geen JavaScript-commentaar.
  function makeHtmlDocument(title, bodyHtml, theme) {
    const noteTheme = {
      ...(theme || {}),
      bg: safeThemeColor(theme.bg, '#FAF4EE'),
      text: safeThemeColor(theme.text, '#874800'),
      accent: safeThemeColor(theme.accent, '#5F85FF')
    };
    const fontSize = Math.max(8, Math.min(96, Number(noteTheme.fontSize) || 17));
    const metadata = escapeHtmlValue(JSON.stringify(noteTheme));
    return `<!doctype html>
<html lang="nl">
<head>
<meta charset="utf-8">
<meta name="atelier-theme" content="${metadata}">
<title>${escapeHtmlValue(title)}</title>
<style>
body { background: ${noteTheme.bg}; color: ${noteTheme.text}; font-size: ${fontSize}px; line-height: 1.5; }
h1 { font-size: 1.7em; line-height: 1.2; margin: 1.2em 0 0.3em; }
h2 { font-size: 1.35em; line-height: 1.25; margin: 1em 0 0.25em; }
h3 { font-size: 1.15em; line-height: 1.3; margin: 0.9em 0.2em; }
p { margin: 0 0 0.25em; }
ul, ol { margin: 0.6em 0 1em 1.4em; }
li { margin-bottom: 0.25em; }
table { width: 100%; border-collapse: collapse; margin: 1.4em 0; }
td, th { border: 1px solid ${noteTheme.text}; padding: 8px 12px; text-align: left; vertical-align: top; }
img { max-width: 100%; height: auto; }
.text-highlight { background: ${noteTheme.accent}; color: ${noteTheme.bg}; }
.text-accent { color: ${noteTheme.accent}; }
.text-theme-color { color: ${noteTheme.text}; }
.note-button { display: inline-block; padding: 0.45em 0.9em; border-radius: 0.5em; background: ${noteTheme.accent}; color: ${noteTheme.bg}; font-weight: 600; text-decoration: none; }
</style>
</head>
<body>${sanitizeNoteHtml(bodyHtml)}</body>
</html>`;
  }

  // Maakt van een notitienaam een geldige bestandsnaam die eindigt op .html.
  function makeHtmlFilename(name) {
    const stem = String(name || '').trim().replace(/\.[^/.]+$/, '')
      .replace(/[\\/:*?"<>|]/g, '-').replace(/^\.+|\.+$/g, '').trim();
    return stem ? `${stem}.html` : null;
  }

  // Maakt een mapnaam veilig voor het bestandssysteem van de computer.
  function safeDirectoryName(name) {
    return String(name || '').trim().replace(/[\\/:*?"<>|]/g, '-')
      .replace(/^\.+|\.+$/g, '').trim() || 'Map';
  }

  // Zoekt een vrije bestandsnaam; als die al bestaat, probeert de functie bijvoorbeeld "(2)".
  async function createUniqueFileHandle(directoryHandle, fileName) {
    const stem = fileName.replace(/\.html$/i, '');
    for (let suffix = 1; suffix < 10000; suffix++) {
      const candidate = `${stem}${suffix === 1 ? '' : ` (${suffix})`}.html`;
      try {
        await directoryHandle.getFileHandle(candidate);
      } catch (error) {
        if (error.name === 'NotFoundError') {
          return {
            name: candidate,
            handle: await directoryHandle.getFileHandle(candidate, { create: true })
          };
        }
        if (error.name !== 'TypeMismatchError') throw error;
      }
    }
    throw new Error('Er konden geen unieke bestandsnamen worden gemaakt.');
  }

  // Doet hetzelfde als de vorige functie, maar dan voor een nieuwe map.
  async function createUniqueDirectoryHandle(directoryHandle, name) {
    const baseName = safeDirectoryName(name);
    for (let suffix = 1; suffix < 10000; suffix++) {
      const candidate = `${baseName}${suffix === 1 ? '' : ` (${suffix})`}`;
      try {
        await directoryHandle.getDirectoryHandle(candidate);
      } catch (error) {
        if (error.name === 'NotFoundError') {
          return {
            name: candidate,
            handle: await directoryHandle.getDirectoryHandle(candidate, { create: true })
          };
        }
        if (error.name !== 'TypeMismatchError') throw error;
      }
    }
    throw new Error('Er konden geen unieke mapnamen worden gemaakt.');
  }

  // Schrijft de notitie als één compleet HTML-bestand naar de gekozen map.
  async function writeLocalDocument(handle, bodyHtml, theme, title) {
    const writable = await handle.createWritable();
    try {
      await writable.write(makeHtmlDocument(title, bodyHtml, theme));
      await writable.close();
    } catch (error) {
      try {
        await writable.abort();
      } catch (abortError) {
        console.error('Kon het tijdelijke schrijfbestand niet opruimen:', abortError);
      }
      throw error;
    }
  }

  // Slaat de notitie alleen op als niemand het bestand intussen buiten Atelier heeft veranderd.
  async function saveLocalFile(file, bodyHtml, theme, title) {
    const currentVersion = await file.handle.getFile();
    if (Number.isFinite(file.lastModified)
      && (currentVersion.lastModified !== file.lastModified || currentVersion.size !== file.size)) {
      const error = new Error(
        'Dit bestand is buiten Atelier gewijzigd. Kopieer eventuele wijzigingen en open de notitie opnieuw.'
      );
      // Deze eigen foutnaam laat de rest van de app herkennen dat er een wijzigingsconflict is.
      error.name = 'ExternalModificationError';
      throw error;
    }
    await writeLocalDocument(file.handle, bodyHtml, theme, title);
    const savedVersion = await file.handle.getFile();
    file.lastModified = savedVersion.lastModified;
    file.size = savedVersion.size;
    file.externalConflict = false;
  }

  // Verplaatst een HTML-bestand door het eerst veilig te kopiëren en daarna de oude versie te verwijderen.
  async function moveLocalFile(fileItem, targetDirectoryHandle, targetPath) {
    if (fileItem.parentPath === targetPath) return;

    const isCurrentFile = currentFile?.id === fileItem.id;
    if (isCurrentFile) {
      clearTimeout(saveTimeout);
      saveTimeout = null;
      if (!await saveCurrentFile()) {
        throw new Error('De geopende notitie kon niet veilig worden opgeslagen; de verplaatsing is afgebroken.');
      }
    }

    const sourceFile = await fileItem.handle.getFile();
    const destination = await createUniqueFileHandle(targetDirectoryHandle, fileItem.name);
    let writable;

    try {
      writable = await destination.handle.createWritable();
      await writable.write(await sourceFile.text());
      await writable.close();
    } catch (error) {
      if (writable) {
        try {
          await writable.abort();
        } catch (abortError) {
          console.error('De tijdelijke kopie kon niet worden opgeruimd:', abortError);
        }
      }
      try {
        await targetDirectoryHandle.removeEntry(destination.name);
      } catch (cleanupError) {
        if (cleanupError.name !== 'NotFoundError') {
          console.error('De mislukte kopie kon niet worden verwijderd:', cleanupError);
        }
      }
      throw error;
    }

    const movedFile = await destination.handle.getFile();
    try {
      await fileItem.parentHandle.removeEntry(fileItem.name);
    } catch (error) {
      try {
        await targetDirectoryHandle.removeEntry(destination.name);
      } catch (cleanupError) {
        console.error('De bron bleef staan en de extra kopie kon niet worden verwijderd:', cleanupError);
        throw new Error(
          `De notitie staat nu ook in “${targetPath || 'de hoofdmap'}”; de oude versie kon niet worden verwijderd.`
        );
      }
      throw new Error(`De notitie kon niet uit de oude map worden verwijderd: ${error.message}`);
    }

    const newId = `${targetPath}${destination.name}`;
    if (isCurrentFile) {
      currentFile.id = newId;
      currentFile.name = destination.name;
      currentFile.handle = destination.handle;
      currentFile.lastModified = movedFile.lastModified;
      currentFile.size = movedFile.size;
    }

    await refreshLocalFileTree();
    const targetFolder = Array.from(fileTree.querySelectorAll('.tree-folder'))
      .find(folder => folder.dataset.folderPath === targetPath);
    if (targetFolder) {
      targetFolder.classList.remove('collapsed');
      const toggle = targetFolder.querySelector('.folder-toggle');
      toggle?.setAttribute('aria-expanded', 'true');
      toggle?.setAttribute('aria-label', `Vouw map ${targetFolder.querySelector('.folder-name').textContent} dicht`);
    }
    saveStatus.textContent = `Notitie verplaatst naar “${targetPath || 'de hoofdmap'}”.`;
  }

  // Ververs de lijst links zodat nieuwe of gekopieerde bestanden meteen zichtbaar zijn.
  async function refreshLocalFileTree() {
    if (!localDirectoryHandle) return;
    renderFileTree(await collectLocalFiles(localDirectoryHandle));
    if (currentFile) {
      const activeFile = fileTree.querySelector(`[data-file-id="${CSS.escape(currentFile.id)}"]`);
      activeFile?.classList.add('active');
    }
  }

  // Zet een Drive-document om naar HTML die in een lokaal .html-bestand kan worden opgeslagen.
  function localBodyFromDriveFile(data, name) {
    const raw = String(data.content || '');
    if (data.isDoc) return sanitizeNoteHtml(raw) || '<p><br></p>';
    if (/\.html?$/i.test(name)) {
      return sanitizeNoteHtml(raw) || '<p><br></p>';
    }
    return raw.split(/\r?\n/).map(line =>
      `<p>${line ? escapeHtmlValue(line) : '<br>'}</p>`
    ).join('');
  }

  // Kopieert notities en eventuele submappen uit Drive; de originelen worden niet aangepast.
  async function copyDriveItemsToLocal(items, directoryHandle, state) {
    for (const item of items) {
      if (item.kind === 'directory') {
        const directory = await createUniqueDirectoryHandle(directoryHandle, item.name);
        await copyDriveItemsToLocal(item.children || [], directory.handle, state);
        continue;
      }

      const data = await driveRequest({ action: 'read', id: item.id });
      const file = await createUniqueFileHandle(directoryHandle, makeHtmlFilename(item.name) || 'notitie.html');
      await writeLocalDocument(
        file.handle,
        localBodyFromDriveFile(data, item.name),
        data.theme || getCurrentTheme(),
        file.name
      );
      state.imported++;
      saveStatus.textContent = `Drive-notities kopiëren… (${state.imported})`;
    }
  }

  // Opent de kleine browserdatabase waarin de mapkoppeling wordt onthouden.
  function openLocalDatabase() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(LOCAL_DB_NAME, 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore(LOCAL_DB_STORE);
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error('Lokale opslag kon niet worden geopend.'));
    });
  }

  // Leest de eerder gekozen mapkoppeling uit de browserdatabase.
  async function loadStoredDirectoryHandle() {
    const database = await openLocalDatabase();
    return new Promise((resolve, reject) => {
      const transaction = database.transaction(LOCAL_DB_STORE, 'readonly');
      const request = transaction.objectStore(LOCAL_DB_STORE).get('directory');
      request.onsuccess = () => {
        database.close();
        resolve(request.result || null);
      };
      request.onerror = () => {
        database.close();
        reject(request.error || new Error('De gekoppelde map kon niet worden hersteld.'));
      };
    });
  }

  // Bewaart de mapkoppeling zodat Atelier die later opnieuw kan aanbieden.
  async function storeDirectoryHandle(handle) {
    const database = await openLocalDatabase();
    return new Promise((resolve, reject) => {
      const transaction = database.transaction(LOCAL_DB_STORE, 'readwrite');
      transaction.objectStore(LOCAL_DB_STORE).put(handle, 'directory');
      transaction.oncomplete = () => {
        database.close();
        resolve();
      };
      transaction.onerror = () => {
        database.close();
        reject(transaction.error || new Error('De mapkoppeling kon niet worden opgeslagen.'));
      };
      transaction.onabort = () => {
        database.close();
        reject(transaction.error || new Error('De mapkoppeling is niet opgeslagen.'));
      };
    });
  }

  // Doorzoekt de gekozen map en maakt een lijst van alle HTML-notities en submappen.
  async function collectLocalFiles(directoryHandle, parentPath = '') {
    const items = [];
    for await (const [name, handle] of directoryHandle.entries()) {
      if (name.startsWith('.')) continue;
      if (handle.kind === 'directory') {
        const children = await collectLocalFiles(handle, `${parentPath}${name}/`);
        items.push({
          kind: 'directory',
          id: `${parentPath}${name}/`,
          path: `${parentPath}${name}/`,
          name,
          handle,
          children
        });
      } else if (name.toLowerCase().endsWith('.html')) {
        items.push({
          kind: 'file',
          id: `${parentPath}${name}`,
          parentPath,
          parentHandle: directoryHandle,
          name,
          handle
        });
      }
    }
    items.sort((first, second) =>
      first.kind === second.kind ? first.name.localeCompare(second.name) :
        first.kind === 'directory' ? -1 : 1
    );
    return items;
  }

  // Activeert een map in Atelier en vult daarna de bestandslijst.
  async function connectLocalFolder(handle) {
    localDirectoryHandle = handle;
    await storeDirectoryHandle(handle);
    clearTimeout(saveTimeout);
    saveTimeout = null;
    currentFile = null;
    editor.innerHTML = '';
    editor.setAttribute('contenteditable', 'false');
    const items = await collectLocalFiles(handle);
    renderFileTree(items);
    btnNewFile.disabled = false;
    btnImportDrive.disabled = false;
    btnExportDoc.disabled = true;
    btnOpenFolder.textContent = 'Andere map';
    btnOpenFolder.title = `Kies een andere lokale map (nu: ${handle.name})`;
    saveStatus.textContent = `Lokale map geopend: ${handle.name}`;
    updateWordCount();
  }

  // De gebruiker kiest zelf een map; browsers vragen hiervoor toestemming.
  btnOpenFolder.addEventListener('click', async () => {
    if (typeof window.showDirectoryPicker !== 'function') {
      alert('Maptoegang is niet beschikbaar. Open Atelier in Chrome of Edge via een beveiligde verbinding (HTTPS).');
      return;
    }

    try {
      const handle = await window.showDirectoryPicker({ mode: 'readwrite' });
      if (currentFile && !await saveCurrentFile()) {
        if (!currentFile?.externalConflict || !confirm(
          'Deze notitie is buiten Atelier gewijzigd. Open de versie van de lokale map en verwerp de niet-opgeslagen tekst in Atelier?'
        )) return;
      }
      await connectLocalFolder(handle);
    } catch (err) {
      if (err.name === 'AbortError') return;
      console.error('Kon de lokale map niet openen:', err);
      alert('Kon de lokale map niet openen: ' + err.message);
    }
  });

  // Probeer bij het starten de vorige map terug te vinden; toestemming kan opnieuw nodig zijn.
  loadStoredDirectoryHandle().then(async handle => {
    if (!handle) return;
    localDirectoryHandle = handle;
    if (await handle.queryPermission({ mode: 'readwrite' }) === 'granted') {
      await connectLocalFolder(handle);
    } else {
      btnOpenFolder.textContent = 'Koppel map';
      btnOpenFolder.title = 'Klik om opnieuw een lokale map te kiezen';
    }
  }).catch(err => {
    console.error('Kon de lokale mapkoppeling niet herstellen:', err);
    saveStatus.textContent = err.message;
  });

  // Vult de linkerzijbalk met de map- en bestandsnamen.
  function renderFileTree(items) {
    const collapsedFolders = new Set(
      Array.from(fileTree.querySelectorAll('.tree-folder.collapsed'), folder => folder.dataset.folderPath)
    );
    fileTree.innerHTML = '';
    if (!items.length) {
      const emptyState = document.createElement('div');
      emptyState.className = 'empty-folder-state';
      emptyState.textContent = 'Geen HTML-notities in deze map. Maak een nieuwe notitie of kopieer ze uit Drive.';
      fileTree.appendChild(emptyState);
      return;
    }
    folderContentSequence = 0;
    const treeFrag = buildTree(items, collapsedFolders);
    fileTree.appendChild(treeFrag);
  }

  // Geeft elke uitklapbare mapinhoud een eigen ID voor toegankelijkheidslabels.
  let folderContentSequence = 0;

  // Heroicons-paden (MIT, Tailwind Labs); inline zodat Atelier geen extra iconbibliotheek laadt.
  function createTreeIcon(type) {
    const paths = {
      folder: 'M2.25 12.75V12A2.25 2.25 0 0 1 4.5 9.75h15A2.25 2.25 0 0 1 21.75 12v.75m-8.69-6.44-2.12-2.12a1.5 1.5 0 0 0-1.061-.44H4.5A2.25 2.25 0 0 0 2.25 6v12a2.25 2.25 0 0 0 2.25 2.25h15A2.25 2.25 0 0 0 21.75 18V9a2.25 2.25 0 0 0-2.25-2.25h-5.379a1.5 1.5 0 0 1-1.06-.44Z',
      document: 'M19.5 14.25v-2.625a3.375 3.375 0 0 0-3.375-3.375h-1.5A1.125 1.125 0 0 1 13.5 7.125v-1.5a3.375 3.375 0 0 0-3.375-3.375H8.25m0 12.75h7.5m-7.5 3H12M10.5 2.25H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 0 0-9-9Z',
      chevron: 'm19.5 8.25-7.5 7.5-7.5-7.5'
    };
    const namespace = 'http://www.w3.org/2000/svg';
    const icon = document.createElementNS(namespace, 'svg');
    const path = document.createElementNS(namespace, 'path');
    icon.setAttribute('viewBox', '0 0 24 24');
    icon.setAttribute('fill', 'none');
    icon.setAttribute('stroke', 'currentColor');
    icon.setAttribute('stroke-width', '1.5');
    icon.setAttribute('stroke-linecap', 'round');
    icon.setAttribute('stroke-linejoin', 'round');
    icon.setAttribute('aria-hidden', 'true');
    icon.classList.add('tree-icon', `tree-icon-${type}`);
    path.setAttribute('d', paths[type]);
    icon.appendChild(path);
    return icon;
  }

  // Maakt klikbare elementen voor mappen en notities, ook voor geneste submappen.
  function buildTree(items, collapsedFolders = new Set()) {
    const container = document.createElement('div');
    container.className = 'folder-contents';

    for (const item of items) {
      if (item.kind === 'directory') {
        const folderDiv = document.createElement('div');
        folderDiv.className = 'tree-item tree-folder';
        folderDiv.dataset.folderPath = item.path;
        const isCollapsed = collapsedFolders.has(item.path);
        folderDiv.classList.toggle('collapsed', isCollapsed);

        const folderRow = document.createElement('div');
        folderRow.className = 'folder-row';

        const folderToggle = document.createElement('button');
        folderToggle.type = 'button';
        folderToggle.className = 'folder-toggle';
        folderToggle.setAttribute('aria-expanded', String(!isCollapsed));
        folderToggle.setAttribute('aria-label', `${isCollapsed ? 'Open' : 'Vouw'} map ${item.name}`);
        const folderContentsId = `folder-contents-${++folderContentSequence}`;
        folderToggle.setAttribute('aria-controls', folderContentsId);
        folderToggle.appendChild(createTreeIcon('chevron'));

        const folderIcon = createTreeIcon('folder');
        folderIcon.classList.add('folder-icon');
        const folderName = document.createElement('span');
        folderName.className = 'folder-name';
        folderName.textContent = item.name;
        folderRow.append(folderToggle, folderIcon, folderName);

        const subContainer = buildTree(item.children || [], collapsedFolders);
        subContainer.id = folderContentsId;
        folderDiv.append(folderRow, subContainer);

        const toggleFolder = () => {
          const expanded = folderDiv.classList.toggle('collapsed') === false;
          folderToggle.setAttribute('aria-expanded', String(expanded));
          folderToggle.setAttribute('aria-label', `${expanded ? 'Vouw' : 'Open'} map ${item.name}`);
        };
        folderRow.addEventListener('click', toggleFolder);
        folderToggle.addEventListener('click', event => {
          event.stopPropagation();
          toggleFolder();
        });

        // De mapregel is een doel waar een gesleepte notitie naartoe kan.
        folderRow.addEventListener('dragover', event => {
          if (!draggedFile || draggedFile.parentPath === item.path) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = 'move';
          folderDiv.classList.add('drop-target');
        });
        folderRow.addEventListener('dragleave', event => {
          if (!folderRow.contains(event.relatedTarget)) folderDiv.classList.remove('drop-target');
        });
        folderRow.addEventListener('drop', async event => {
          event.preventDefault();
          folderDiv.classList.remove('drop-target');
          const fileToMove = draggedFile;
          if (!fileToMove || fileToMove.parentPath === item.path) return;

          try {
            await moveLocalFile(fileToMove, item.handle, item.path);
          } catch (error) {
            console.error('Kon de notitie niet verplaatsen:', error);
            alert('Kon de notitie niet verplaatsen: ' + error.message);
          }
        });

        container.appendChild(folderDiv);
      } else if (item.kind === 'file') {
        const fileDiv = document.createElement('div');
        fileDiv.className = 'tree-item';
        fileDiv.dataset.fileId = item.id;
        fileDiv.draggable = true;
        fileDiv.title = item.name;
        const fileIcon = createTreeIcon('document');
        fileIcon.classList.add('document-icon');
        const fileName = document.createElement('span');
        fileName.className = 'file-name';
        fileName.textContent = item.name.replace(/\.html$/i, '');
        fileDiv.append(fileIcon, fileName);
        fileDiv.addEventListener('dragstart', event => {
          draggedFile = item;
          fileDiv.classList.add('dragging');
          event.dataTransfer.effectAllowed = 'move';
          event.dataTransfer.setData('text/plain', item.id);
        });
        fileDiv.addEventListener('dragend', () => {
          draggedFile = null;
          fileDiv.classList.remove('dragging');
          fileTree.querySelectorAll('.drop-target').forEach(folder => folder.classList.remove('drop-target'));
        });
        fileDiv.addEventListener('click', () => {

          // Open de gekozen notitie en verberg het menu op kleine schermen.
          openFile(item, fileDiv);
          if (mobileQuery.matches) closeMobileSidebars();
        });
        container.appendChild(fileDiv);
      }
    }
    return container;
  }

  // Leest een lokaal HTML-bestand en haalt notitietekst en opgeslagen thema eruit.
  async function readLocalDocument(fileItem) {
    const file = await fileItem.handle.getFile();
    const parsed = new DOMParser().parseFromString(await file.text(), 'text/html');
    const themeMeta = parsed.querySelector('meta[name="atelier-theme"]');
    return {
      name: fileItem.name,
      content: sanitizeNoteHtml(parsed.body.innerHTML),
      theme: themeMeta ? JSON.parse(themeMeta.content) : null,
      lastModified: file.lastModified,
      size: file.size
    };
  }

  // Slaat de huidige notitie op en opent daarna het gekozen lokale bestand.
  async function openFile(fileItem, element) {

    // Elke open-actie krijgt een volgnummer om snelle opeenvolgende klikken goed af te handelen.
    const requestSequence = ++openRequestSequence;
    clearTimeout(saveTimeout);
    saveTimeout = null;

    // Bewaar eerst de vorige notitie; bij een extern wijzigingsconflict vraagt Atelier om bevestiging.
    if (currentFile && !isLoadingFile && !await saveCurrentFile()) {
      if (!currentFile?.externalConflict || !confirm(
        'Deze notitie is buiten Atelier gewijzigd. Open de versie van de lokale map en verwerp de niet-opgeslagen tekst in Atelier?'
      )) return;
    }
    if (requestSequence !== openRequestSequence) return;
    isLoadingFile = true;

    try {
      document.querySelectorAll('.tree-item').forEach(el => el.classList.remove('active'));
      element.classList.add('active');

      // Lees de HTML van de schijf, niet uit Drive.
      const data = await readLocalDocument(fileItem);
      if (requestSequence !== openRequestSequence) return;

      currentFile = {
        id: fileItem.id,
        name: data.name || fileItem.name,
        handle: fileItem.handle,
        lastModified: data.lastModified,
        size: data.size
      };

      if (data.theme) {
        if (data.theme.bg) updateBgColor(data.theme.bg);
        if (data.theme.text) updateTextColor(data.theme.text);
        if (data.theme.accent) updateAccentColor(data.theme.accent);
        if (data.theme.font) setEditorFont(data.theme.font);
        if (data.theme.fontSize) updateFontSize(Number(data.theme.fontSize), false);
      }

      // Plaats de notitie terug in de editor en herstel de lijsten en kleurklassen.
      editor.innerHTML = data.content || '';
      normalizeListMarkup(editor);
      normalizeImportedFormatting(editor);
      editor.setAttribute('contenteditable', 'true');
      btnExportDoc.disabled = false;
      saveStatus.textContent = '';
      updateWordCount();
      updateFontSizeDisplay();
    } catch (err) {
      if (requestSequence !== openRequestSequence) return;
      console.error('Fout bij openen van bestand:', err);
      saveStatus.textContent = err.message;
      alert('Kon bestand niet openen: ' + err.message);
    } finally {
      if (requestSequence === openRequestSequence) isLoadingFile = false;
    }
  }

  // --- 2. NIEUWE LOKALE NOTITIE ---
  // De knop maakt eerst een leeg HTML-bestand en opent het daarna direct.
  btnNewFile.addEventListener('click', async () => {
    if (!localDirectoryHandle) return;
    const rawName = prompt('Naam voor de nieuwe notitie:', 'nieuwe-notitie');
    if (!rawName) return;

    const fileName = makeHtmlFilename(rawName);
    if (!fileName) return;

    try {
      const created = await createUniqueFileHandle(localDirectoryHandle, fileName);
      await writeLocalDocument(created.handle, '<p><br></p>', getCurrentTheme(), created.name);
      await refreshLocalFileTree();
      const fileItem = {
        id: created.name,
        name: created.name,
        handle: created.handle
      };
      const fileElement = Array.from(fileTree.querySelectorAll('.tree-item'))
        .find(item => item.dataset.fileId === fileItem.id);
      if (!fileElement) throw new Error('De nieuwe notitie staat niet in de lokale bestandslijst.');
      await openFile(fileItem, fileElement);
    } catch (err) {
      console.error('Kon de lokale notitie niet aanmaken:', err);
      alert('Kon de lokale notitie niet aanmaken: ' + err.message);
    }
  });

  // Koppel de knop aan de eenmalige kopieerfunctie voor bestaande Drive-notities.
  btnImportDrive.addEventListener('click', importDriveNotes);

  // Kopieert alles naar een nieuwe lokale submap; bij een fout blijven de al gemaakte kopieën staan.
  async function importDriveNotes() {
    if (!localDirectoryHandle) return;
    if (!confirm('Kopieer alle notities uit de Atelier-Drive-map naar een nieuwe lokale submap? Drive-originelen blijven staan.')) {
      return;
    }
    btnImportDrive.disabled = true;
    const state = { imported: 0 };
    let targetName = '';
    try {
      const driveData = await driveRequest({ action: 'list' });
      if (!driveData.items || !driveData.items.length) {
        saveStatus.textContent = 'Er zijn geen Drive-notities gevonden om te kopiëren.';
        return;
      }

      const target = await createUniqueDirectoryHandle(localDirectoryHandle, 'Google Drive import');
      targetName = target.name;
      await copyDriveItemsToLocal(driveData.items, target.handle, state);
      await refreshLocalFileTree();
      saveStatus.textContent =
        `${state.imported} Drive-notities gekopieerd naar “${targetName}”. De originelen staan nog in Drive.`;
    } catch (err) {
      console.error('Drive-import is mislukt:', err);
      let message = `Import onderbroken na ${state.imported} notities` +
        (targetName ? ` in “${targetName}”` : '') + `: ${err.message}`;
      if (targetName) {
        try {
          await refreshLocalFileTree();
        } catch (refreshError) {
          console.error('De lokale bestandslijst kon na de import niet worden vernieuwd:', refreshError);
          message += ` De lokale lijst kon niet worden ververst: ${refreshError.message}`;
        }
      }
      saveStatus.textContent = message;
      alert(message);
    } finally {
      btnImportDrive.disabled = !localDirectoryHandle;
    }
  }

  // Koppel de deelknop aan het maken van een losse Google Doc.
  btnExportDoc.addEventListener('click', exportCurrentFileToGoogleDocs);

  // Slaat eerst de lokale notitie op en maakt daarna een deelbare Google Docs-kopie.
  async function exportCurrentFileToGoogleDocs() {
    if (!currentFile) return;
    btnExportDoc.disabled = true;
    const file = currentFile;
    const title = file.name.replace(/\.html$/i, '');
    // Maak vóór de wachttijd een momentopname, zodat de export dezelfde tekst bevat als bij de klik.
    const content = {
      theme: getCurrentTheme(),
      nodes: Array.from(editor.childNodes, serializeNode).filter(Boolean)
    };
    try {
      if (!await saveCurrentFile()) {
        throw new Error('De lokale notitie kon niet worden opgeslagen; Google Docs-export is afgebroken.');
      }
      const created = await driveRequest({ action: 'create', name: title });
      await driveRequest({
        action: 'save',
        id: created.id,
        title,
        content
      });

      const link = document.createElement('a');
      link.href = `https://docs.google.com/document/d/${encodeURIComponent(created.id)}/edit`;
      link.target = '_blank';
      link.rel = 'noopener';
      link.textContent = `Google Doc gemaakt — openen`;
      saveStatus.replaceChildren(link);
    } catch (err) {
      console.error('Google Docs-export is mislukt:', err);
      saveStatus.textContent = `Google Docs-export mislukt: ${err.message}`;
      alert('Kon geen Google Doc maken: ' + err.message);
    } finally {
      btnExportDoc.disabled = !currentFile;
    }
  }

  // --- 3. AUTOMATISCH OPSLAAN NAAR DE LOKALE MAP ---
  // Slaat de editorinhoud op; meerdere verzoeken worden netjes achter elkaar uitgevoerd.
  async function saveCurrentFile() {
    if (!currentFile || isLoadingFile) return false;
    const file = currentFile;
    const theme = getCurrentTheme();
    const bodyHtml = editor.innerHTML;
    const request = () => saveLocalFile(file, bodyHtml, theme, file.name);
    // De volgende save wacht tot de vorige klaar is, om overschrijven te voorkomen.
    const pendingSave = saveQueue.then(request);
    saveQueue = pendingSave.catch(() => { });

    try {
      await pendingSave;
      if (currentFile?.id === file.id) {
        saveStatus.textContent = 'Lokaal opgeslagen';
      }
      return true;
    } catch (err) {
      console.error('Fout bij opslaan van notitie:', err);
      const message = err instanceof Error ? err.message : String(err);
      file.externalConflict = err.name === 'ExternalModificationError';
      if (currentFile?.id === file.id) {
        saveStatus.textContent = `Opslaan mislukt: ${message}`;
      }
      return false;
    }
  }

  // Zet een HTML-element om naar gewone gegevens die Apps Script kan begrijpen.
  // Dit wordt alleen gebruikt bij de expliciete Google Docs-export.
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

  // Voegt twee opeenvolgende opsommingen van hetzelfde type samen.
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

  // Haalt lege regels direct boven of onder een opsomming weg.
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

  // Verplaatst opsommingen uit foutieve alinea's en maakt de HTML-structuur weer geldig.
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

  // Na typen telt Atelier woorden en wacht het even met opslaan tot je pauzeert.
  editor.addEventListener('input', () => {
    updateWordCount();
    clearTimeout(saveTimeout);
    saveTimeout = setTimeout(saveCurrentFile, 600);
  });

  // --- 4. TEKSTOPMAAK, LINKS & TOOLBARS ---
  // Knoppen met data-command gebruiken de ingebouwde opmaakactie van de browser.
  document.querySelectorAll('[data-command]').forEach(btn => {
    btn.addEventListener('mousedown', (event) => event.preventDefault());
    btn.addEventListener('click', () => {
      runEditorCommand(btn.dataset.command);
    });
  });

  // Voert bijvoorbeeld vet, cursief of een opsomming uit.
  function runEditorCommand(command) {
    editor.focus();
    document.execCommand(command, false, null);
    if (command === 'insertUnorderedList') normalizeListMarkup(editor);
    saveCurrentFile();
  }

  // Knoppen met data-block veranderen een regel in bijvoorbeeld H1 of H2.
  document.querySelectorAll('[data-block]').forEach(btn => {
    btn.addEventListener('mousedown', (event) => event.preventDefault());
    btn.addEventListener('click', () => {
      applyBlockFormat(btn.dataset.block);
      saveCurrentFile();
    });
  });

  // Geeft de huidige tekstselectie terug, maar alleen als die binnen de editor staat.
  function getEditorRange() {
    const selection = window.getSelection();
    if (!selection.rangeCount) return null;
    const range = selection.getRangeAt(0);
    return editor.contains(range.commonAncestorContainer) ? range : null;
  }

  // Geeft alleen een selectie terug als er tekst is gemarkeerd (niet alleen een cursor).
  function getSelectedRange() {
    const range = getEditorRange();
    return range && !range.collapsed ? range : null;
  }

  // Vraagt om een veilige link. Een adres zonder begin krijgt automatisch https://.
  function getNoteLinkUrl() {
    const enteredUrl = prompt('Naar welk website- of mailadres moet de link gaan?', 'https://');
    if (enteredUrl === null) return null;

    const url = enteredUrl.trim();
    if (!url) return null;

    if (/^[a-z][a-z\d+.-]*:/i.test(url) && !/^(https?:\/\/|mailto:)/i.test(url)) {
      alert('Gebruik een adres dat begint met https://, http:// of mailto:.');
      return null;
    }

    return /^(https?:\/\/|mailto:|#)/i.test(url) ? url : `https://${url}`;
  }

  // Maakt een gewone link of een opvallende knoplink van geselecteerde tekst.
  function insertLink(asButton = false) {
    if (!currentFile) {
      alert('Open eerst een notitie.');
      return;
    }

    const range = getEditorRange();
    if (!range) {
      alert('Klik eerst in de notitie waar de link moet komen.');
      return;
    }

    const url = getNoteLinkUrl();
    if (!url) return;

    const startNode = range.startContainer.nodeType === Node.TEXT_NODE
      ? range.startContainer.parentElement
      : range.startContainer;
    const existingLink = startNode.closest('a');

    // Als de cursor al in een link staat, pas die link aan in plaats van links te stapelen.
    if (existingLink && editor.contains(existingLink)
      && (range.collapsed || existingLink.contains(range.commonAncestorContainer))) {
      existingLink.setAttribute('href', url);
      existingLink.classList.toggle('note-button', asButton);
      saveCurrentFile();
      return;
    }

    // Houd een nieuwe link binnen één alinea; zo wordt geen ongeldige link over meerdere regels gemaakt.
    if (!range.collapsed
      && getClosestBlock(range.startContainer) !== getClosestBlock(range.endContainer)) {
      alert('Selecteer tekst binnen één regel om er een link van te maken.');
      return;
    }

    const link = document.createElement('a');
    link.setAttribute('href', url);
    if (asButton) link.className = 'note-button';

    if (range.collapsed) {
      const label = prompt(asButton ? 'Tekst op de knop:' : 'Tekst van de link:', asButton ? 'Openen' : 'Link');
      if (!label?.trim()) return;
      link.textContent = label.trim();
      range.insertNode(link);
    } else {
      link.appendChild(range.extractContents());
      range.insertNode(link);
    }

    // Zet de cursor achter de nieuwe link zodat je direct verder kunt typen.
    editor.focus();
    const caret = document.createRange();
    caret.setStartAfter(link);
    caret.collapse(true);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(caret);
    saveCurrentFile();
  }

  // Voegt een tabel toe na de huidige regel en zet de cursor in de eerste cel.
  function insertTable() {
    if (!currentFile) {
      alert('Open eerst een notitie.');
      return;
    }

    const rowInput = prompt('Hoeveel rijen moet de tabel hebben? (1-20)', '2');
    if (rowInput === null) return;
    const rowCount = Number(rowInput);
    if (!Number.isInteger(rowCount) || rowCount < 1 || rowCount > 20) {
      alert('Kies een heel aantal rijen tussen 1 en 20.');
      return;
    }

    const columnInput = prompt('Hoeveel kolommen moet de tabel hebben? (1-20)', '2');
    if (columnInput === null) return;
    const columnCount = Number(columnInput);
    if (!Number.isInteger(columnCount) || columnCount < 1 || columnCount > 20) {
      alert('Kies een heel aantal kolommen tussen 1 en 20.');
      return;
    }

    const range = getEditorRange();
    if (!range) {
      alert('Klik eerst in de notitie waar de tabel moet komen.');
      return;
    }

    const table = document.createElement('table');
    const body = document.createElement('tbody');
    let firstCell = null;
    for (let rowIndex = 0; rowIndex < rowCount; rowIndex++) {
      const row = document.createElement('tr');
      for (let columnIndex = 0; columnIndex < columnCount; columnIndex++) {
        const cell = document.createElement('td');
        cell.appendChild(document.createElement('br'));
        if (!firstCell) firstCell = cell;
        row.appendChild(cell);
      }
      body.appendChild(row);
    }
    table.appendChild(body);

    // Vervang eventuele geselecteerde tekst en plaats de tabel buiten een alinea, lijst of andere tabel.
    range.deleteContents();
    const startElement = range.startContainer.nodeType === Node.TEXT_NODE
      ? range.startContainer.parentElement
      : range.startContainer;
    const insertionContainer = startElement.closest('table, ul, ol, .notion-callout')
      || (getClosestBlock(range.startContainer) !== editor ? getClosestBlock(range.startContainer) : null);

    if (insertionContainer?.parentNode) {
      insertionContainer.parentNode.insertBefore(table, insertionContainer.nextSibling);
    } else {
      range.insertNode(table);
    }

    // Een lege alinea na de tabel maakt het makkelijk om eronder verder te schrijven.
    const followingParagraph = document.createElement('p');
    followingParagraph.appendChild(document.createElement('br'));
    table.parentNode.insertBefore(followingParagraph, table.nextSibling);

    editor.focus();
    const caret = document.createRange();
    caret.selectNodeContents(firstCell);
    caret.collapse(true);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(caret);
    saveCurrentFile();
  }

  // Vindt de stukjes tekst die binnen de selectie vallen, ook over meerdere regels.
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

  // Controleert of een selectie een volledige kleurspan omvat.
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

  // Zoekt of tekst al een eigen accent- of tekstkleur heeft.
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

  // Zoekt vanaf een tekstpositie de alinea, kop of lijstregel waar die in staat.
  function getClosestBlock(node) {
    const element = node.nodeType === Node.TEXT_NODE ? node.parentElement : node;
    return element.closest('p, h1, h2, h3, li, div') || editor;
  }

  // Rekent een cursorpositie om naar het aantal tekens vanaf het begin van een blok.
  function getTextOffset(root, container, offset) {
    const range = document.createRange();
    range.selectNodeContents(root);
    range.setEnd(container, offset);
    return range.toString().length;
  }

  // Zoekt een DOM-positie terug op basis van het aantal tekens vanaf het begin.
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

  // Verandert het geselecteerde tekstblok in een gewone alinea of kop, zonder de selectie kwijt te raken.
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

      // Bewaar waar de selectie begint en eindigt voordat het HTML-element wordt vervangen.
      const startOffset = getTextOffset(startBlock, range.startContainer, range.startOffset);
      const endOffset = getTextOffset(startBlock, range.endContainer, range.endOffset);
      // Maak het nieuwe blok en neem eventuele bestaande opmaak-attributen over.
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

      // Zet de selectie terug op dezelfde tekst na het vervangen van het blok.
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

  // Zet geselecteerde tekst in een span met accentkleur; nogmaals klikken haalt de kleur weg.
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

    // Onthoud per tekstdeel welke kleur er al op staat, zodat de knop kan wisselen.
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

    // Werk achterstevoren zodat wijzigingen aan het HTML de latere posities niet verschuiven.
    segments.forEach((_, reverseIndex) => {
      const index = segments.length - reverseIndex - 1;
      const segment = segments[index];
      const state = colorStates[index];
      if (state.wrapper && rangeCoversElement(range, state.wrapper)) {
        wrappersToUpdate.add(state.wrapper);
      } else {
        // Knip alleen het geselecteerde tekstdeel uit en plaats het in een gekleurde span.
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

    // Herstel de selectie zodat de gebruiker meteen verder kan typen of opmaken.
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

  // Zet markering aan of uit voor de geselecteerde tekst.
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

  // Zet bekende inline kleuren om naar Atelier-klassen, zodat thema's overal hetzelfde werken.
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

  // Verwijdert tijdelijke kleurklassen uit een stuk HTML.
  function removeThemeColorClasses(root) {
    root.querySelectorAll('.text-theme-color, .text-accent, .text-highlight').forEach(span => {
      span.classList.remove('text-theme-color', 'text-accent', 'text-highlight');
      if (!span.className) span.removeAttribute('class');
    });
  }

  // Zet een CSS-kleur om naar #RRGGBB zodat kleuren betrouwbaar vergeleken kunnen worden.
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

  // De kleurknop kleurt geselecteerde tekst met de ingestelde accentkleur.
  const colorButton = document.getElementById('btn-color');
  colorButton.addEventListener('mousedown', (event) => event.preventDefault());
  colorButton.addEventListener('click', () => wrapSelectedText('text-accent'));

  // Voorkom dat een werkbalkklik de selectie wist voordat de link/tabel-knop die kan gebruiken.
  const insertLinkButton = document.getElementById('btn-insert-link');
  const insertTableButton = document.getElementById('btn-insert-table');
  const insertButtonButton = document.getElementById('btn-insert-button');
  [insertLinkButton, insertTableButton, insertButtonButton].forEach(button => {
    button.addEventListener('mousedown', event => event.preventDefault());
  });
  insertLinkButton.addEventListener('click', () => insertLink());
  insertTableButton.addEventListener('click', insertTable);
  insertButtonButton.addEventListener('click', () => insertLink(true));

  editor.addEventListener('click', (e) => {
    if (e.altKey) return;

    // Open een aangeklikte link apart, zodat de editor zelf open blijft.
    const anchor = e.target.closest('a');
    if (anchor && anchor.href) {
      e.preventDefault();
      window.open(anchor.href, '_blank', 'noopener,noreferrer');
    }
  });

  // Deze vlag onthoudt dat de gebruiker de bullet-sneltoets heeft ingedrukt.
  let listShortcutPending = false;
  // Verwerk sneltoetsen voor bullets, koppen, markeren en inspringen.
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

  // Vervangt de huidige selectie door gewone tekst en verplaatst de cursor erachter.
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

  // Zet de tijdelijke bullet "• " om naar een echte HTML-opsomming.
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
  // Maakt een kleurcode geldig en zet korte kleurcodes om naar de lange vorm.
  function normalizeHex(value) {
    let hex = value.trim();
    if (!hex.startsWith('#')) hex = '#' + hex;
    if (/^#[0-9A-Fa-f]{3}$/.test(hex)) hex = '#' + hex[1] + hex[1] + hex[2] + hex[2] + hex[3] + hex[3];
    return /^#[0-9A-Fa-f]{6}$/.test(hex) ? hex.toUpperCase() : null;
  }

  // Past de achtergrond op de pagina aan en bewaart de kleur in de browser.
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

  // Past de standaardtekstkleuren aan en onthoudt de keuze.
  function updateTextColor(color, updateInput = true) {
    document.documentElement.style.setProperty('--text-color', color);
    textPicker.value = color;
    if (updateInput) textHex.value = color;
    localStorage.setItem('atelier_text', color);
  }

  // Past de accentkleur aan en onthoudt de keuze.
  function updateAccentColor(color, updateInput = true) {
    document.documentElement.style.setProperty('--accent-color', color);
    accentPicker.value = color;
    if (updateInput) accentHex.value = color;
    localStorage.setItem('atelier_accent', color);
  }

  // Verandert tekstgrootte; geselecteerde tekst krijgt een eigen grootte, anders de hele editor.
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

  // Past de grootte toe op de selectie of op de regel waar de cursor staat.
  function applyFontSizeToSelection(sizePx) {
    const range = getEditorRange();
    if (!range) return false;

    // Een "collapsed" selectie betekent dat er alleen een cursor staat, zonder gemarkeerde tekst.
    if (range.collapsed) {
      const block = getClosestBlock(range.startContainer);
      if (block === editor) return false;

      // Onthoud de cursorpositie, want het omwikkelen van tekst verandert de HTML-structuur.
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

    // Bij een selectie over meerdere regels behandelen we elk geraakt tekstblok apart.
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
    // Verwerk segmenten vanaf het einde zodat eerdere posities niet opschuiven.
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

  // Bepaalt de grootte op de plek van de cursor voor het getal tussen de plus- en minknop.
  function getCurrentFontSize() {
    const range = getEditorRange();
    if (!range) return currentFontSize;
    const node = range.startContainer.nodeType === Node.TEXT_NODE
      ? range.startContainer.parentElement
      : range.startContainer;
    const size = parseFloat(getComputedStyle(node).fontSize);
    return Number.isFinite(size) ? Math.round(size) : currentFontSize;
  }

  // Werkt het zichtbare tekstgroottegetal bij.
  function updateFontSizeDisplay() {
    fontSizeDisplay.textContent = `${getCurrentFontSize()}px`;
  }

  // Houd het getal bij wanneer de cursor of tekstselectie verandert.
  // Houd de tekstgrootte bij als de selectie of cursor verplaatst wordt.
  document.addEventListener('selectionchange', updateFontSizeDisplay);
  fontSizeDec.addEventListener('mousedown', event => event.preventDefault());
  fontSizeInc.addEventListener('mousedown', event => event.preventDefault());

  // Kleurkiezers passen de kleur direct toe en plannen daarna een lokale opslag.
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

  // Deze invoervelden laten ook toe om een kleurcode zelf te typen.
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

  // De plus- en minknoppen veranderen de grootte met één pixel.
  fontSizeDec.addEventListener('click', () => updateFontSize(getCurrentFontSize() - 1, true));
  fontSizeInc.addEventListener('click', () => updateFontSize(getCurrentFontSize() + 1, true));

  // Leest eerder opgeslagen kleurensferen; bij beschadigde browserdata begint Atelier leeg.
  function getCustomThemes() {
    try {
      return JSON.parse(localStorage.getItem('atelier_custom_themes')) || [];
    } catch {
      return [];
    }
  }

  // Toont de opgeslagen sferen als knoppen en geeft elke sfeer een verwijderknop.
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
      // De knop laat in het klein zien hoe de kleurencombinatie eruitziet.
      btn.innerHTML = `<span>Hallo</span><span class="theme-accent-dot" style="background-color: ${theme.accent};"></span>`;
      btn.title = `Achtergrond: ${theme.bg}, Tekst: ${theme.text}, Accent: ${theme.accent}`;

      // Klik op een sfeer om de bijbehorende kleuren toe te passen.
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
      // Voorkom dat verwijderen ook de sfeerknop activeert.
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

  // Bewaart de huidige achtergrond-, tekst- en accentkleur als nieuwe sfeer.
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

  // Teken de bestaande sferen zodra de pagina klaar is.
  renderCustomThemes();

  // --- LETTERTYPE SELECTIE ---
  // Zoek de onderdelen van de lettertypelijst op.
  const fontDropdown = document.getElementById('font-dropdown');
  const fontTrigger = fontDropdown.querySelector('.custom-select-trigger');
  const fontTriggerText = document.getElementById('selected-font-name');
  const fontOptions = fontDropdown.querySelectorAll('.custom-option');
  let fontBeforeOpen = '';

  // Open of sluit de lijst; onthoud eerst het huidige lettertype voor de voorbeeldweergave.
  fontTrigger.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!fontDropdown.classList.contains('open')) {
      fontBeforeOpen = getComputedStyle(document.documentElement).getPropertyValue('--editor-font').trim();
    }
    fontDropdown.classList.toggle('open');
  });

  // Een klik ergens anders op de pagina sluit de lijst.
  window.addEventListener('click', () => {
    fontDropdown.classList.remove('open');
  });

  // Elke optie toont tijdelijk een voorbeeld en kan definitief gekozen worden.
  // De muisbeweging toont een voorbeeld; klikken kiest het lettertype definitief.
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

  // Zet het gekozen lettertype in de editor en markeert de juiste optie in de lijst.
  function setEditorFont(fontValue) {
    document.documentElement.style.setProperty('--editor-font', fontValue);
    fontOptions.forEach(opt => {
      const selected = opt.getAttribute('data-value') === fontValue;
      opt.classList.toggle('selected', selected);
      if (selected) fontTriggerText.textContent = opt.textContent;
    });
    fontBeforeOpen = fontValue;
  }

  // Stelt autosave 0,6 seconde uit zodat niet bij elke toetsaanslag een bestand wordt geschreven.
  // Annuleert een eerdere timer en plant één nieuwe autosave.
  function scheduleSaveCurrentFile() {
    clearTimeout(saveTimeout);
    saveTimeout = setTimeout(saveCurrentFile, 600);
  }

  // Herstelt persoonlijke kleuren en lettertype die in deze browser zijn bewaard.
  // Herstelt persoonlijke instellingen die niet bij één specifieke notitie horen.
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

  // Telt woorden in de editor en kiest de juiste enkelvoud/meervoudtekst.
  function updateWordCount() {
    const text = editor.innerText.trim();
    const words = text ? text.split(/\s+/).length : 0;
    wordCountDisplay.textContent = `${words} ${words === 1 ? 'woord' : 'woorden'}`;
  }
});
