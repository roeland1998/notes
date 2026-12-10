// Dit bestand bestuurt de knoppen, editor en opslag van Atelier.
// Deze startregel wacht tot de HTML-pagina klaar is voordat de code elementen opzoekt.
document.addEventListener('DOMContentLoaded', async () => {
  // Leeswijzer: `const` is een vaste naam, `let` mag later veranderen,
  // `function` groepeert herbruikbare stappen en `async/await` wacht op bijvoorbeeld een bestand.
  // `addEventListener` voert code uit als iemand klikt, typt of een andere actie doet.
  // Deze gegevens verbinden de optionele Google Docs-export met Apps Script.
  const GOOGLE_DOCS_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbwzLCDNeOkPTEqMJtWHADG87WmpyB8p-iSYl2hshemOgyKYqU8K6oWeyAM83Ltmvzv71Q/exec';
  const GOOGLE_DOCS_API_TOKEN = 'API_Roeland_2026';

  const GITHUB_CONFIG_KEY = 'atelier_github_config';

  // `let` is een waarde die later kan veranderen; `null` betekent hier: nog niets gekozen.
  let githubConfig = null;
  let treeOrderStorageKey = '';
  let treeOrderByParent = new Map();
  let savedGithubRepository = '';
  let githubBranch = null;
  let githubTreePaths = new Map();
  let githubFolderPaths = new Set();
  let githubFileTree = [];
  let currentDirectoryPath = '';
  let favoritesStorageKey = '';
  let recentFilesStorageKey = '';
  let favoriteItemPaths = new Set();
  let recentFilePaths = [];
  let favoritesExpanded = false;
  let recentExpanded = false;
  let currentFile = null;
  let draggedTreeItem = null;
  let contextMenuTarget = null;
  let saveTimeout = null;

  // Deze wachtrij voert autosaves één voor één uit zodat ze elkaar niet overschrijven.
  let saveQueue = Promise.resolve();
  let isLoadingFile = false;
  let isSavingFile = false;

  // Dit nummer zorgt dat een trage oude open-actie een nieuwere niet terugdraait.
  let openRequestSequence = 0;

  // `getElementById` koppelt JavaScript aan bestaande elementen in index.html.
  const editor = document.getElementById('editor');
  const canvasWorkspace = document.querySelector('.canvas-workspace');
  const fileActivityIndicator = document.getElementById('file-activity-indicator');
  const fileActivityMessage = document.getElementById('file-activity-message');
  const wordCountDisplay = document.getElementById('word-count');
  const saveStatus = document.getElementById('save-status');
  const fileTree = document.getElementById('file-tree');
  const folderBreadcrumbs = document.getElementById('folder-breadcrumbs');
  const folderCurrentTitle = document.getElementById('folder-current-title');
  const fileSearch = document.getElementById('file-search');
  const sidebarQuickAccess = document.getElementById('sidebar-quick-access');
  const favoritesSection = document.getElementById('favorites-section');
  const favoritesCount = document.getElementById('favorites-count');
  const favoritesList = document.getElementById('favorites-list');
  const recentSection = document.getElementById('recent-section');
  const recentCount = document.getElementById('recent-count');
  const recentList = document.getElementById('recent-list');
  favoritesSection.addEventListener('toggle', () => {
    favoritesExpanded = favoritesSection.open;
  });
  recentSection.addEventListener('toggle', () => {
    recentExpanded = recentSection.open;
  });
  const btnConnectGithub = document.getElementById('btn-connect-github');
  const btnDisconnectGithub = document.getElementById('btn-disconnect-github');
  const btnNewFile = document.getElementById('btn-new-file');
  const btnNewFolder = document.getElementById('btn-new-folder');
  const btnExportDoc = document.getElementById('btn-export-doc');
  const fileContextMenu = document.getElementById('file-context-menu');
  const contextNewFile = document.getElementById('context-new-file');
  const contextNewFolder = document.getElementById('context-new-folder');
  const contextToggleFavorite = document.getElementById('context-toggle-favorite');
  const contextRenameItem = document.getElementById('context-rename-item');
  const contextDeleteFile = document.getElementById('context-delete-file');
  const contextFolderColor = document.getElementById('context-folder-color');
  const contextFolderColorControls = document.getElementById('context-folder-color-controls');
  const contextFolderColorPicker = document.getElementById('context-folder-color-picker');
  const contextFolderColorHex = document.getElementById('context-folder-color-hex');
  const contextFolderColorReset = document.getElementById('context-folder-color-reset');
  const appDialogBackdrop = document.getElementById('app-dialog-backdrop');
  const appDialogForm = document.getElementById('app-dialog');
  const appDialogTitle = document.getElementById('app-dialog-title');
  const appDialogDescription = document.getElementById('app-dialog-description');
  const appDialogLabel = document.getElementById('app-dialog-label');
  const appDialogInput = document.getElementById('app-dialog-input');
  const appDialogError = document.getElementById('app-dialog-error');
  const appDialogCancel = document.getElementById('app-dialog-cancel');
  const appDialogSubmit = document.getElementById('app-dialog-submit');
  let resolveAppDialog = null;
  let validateAppDialogInput = null;
  let appDialogMode = 'input';
  let appDialogPreviousFocus = null;
  document.body.appendChild(fileContextMenu);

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

  function setFileActivity(message) {
    const isBusy = Boolean(message);
    fileActivityIndicator.hidden = !isBusy;
    fileActivityMessage.textContent = message || '';
    fileTree.classList.toggle('file-tree-busy', isBusy);
    fileTree.setAttribute('aria-busy', String(isBusy));
    btnNewFile.disabled = isBusy || !githubConfig;
    btnNewFolder.disabled = isBusy || !githubConfig;
    btnExportDoc.disabled = isBusy || !currentFile;
    [contextNewFile, contextNewFolder, contextToggleFavorite, contextRenameItem, contextDeleteFile, contextFolderColor]
      .forEach(button => {
        button.disabled = isBusy;
      });
  }

  const leftSidebar = document.getElementById('left-sidebar');
  const rightSidebar = document.getElementById('right-sidebar');
  const btnCollapseLeft = document.getElementById('btn-collapse-left');
  const btnExpandLeft = document.getElementById('btn-expand-left');
  const btnCollapseRight = document.getElementById('btn-collapse-right');
  const btnExpandRight = document.getElementById('btn-expand-right');
  const mobileBackdrop = document.getElementById('mobile-backdrop');
  const btnMobileFiles = document.getElementById('btn-mobile-files');
  const btnMobileFormat = document.getElementById('btn-mobile-format');
  const btnFocus = document.getElementById('btn-focus');
  const mobileQuery = window.matchMedia('(max-width: 860px)');

  function setFocusMode(isActive) {
    document.body.classList.toggle('focus-mode', isActive);
    btnFocus.textContent = isActive ? '❚❚ Focus' : '▶ Focus';
    btnFocus.setAttribute('aria-label', isActive ? 'Focusmodus beëindigen' : 'Focusmodus starten');
    btnFocus.setAttribute('title', isActive ? 'Focusmodus beëindigen' : 'Focusmodus starten');
    btnFocus.setAttribute('aria-pressed', String(isActive));

    if (mobileQuery.matches) {
      closeMobileSidebars();
      document.body.classList.remove('right-sidebar-collapsed');
    } else {
      leftSidebar.classList.toggle('collapsed', isActive);
      rightSidebar.classList.toggle('collapsed', isActive);
      document.body.classList.toggle('right-sidebar-collapsed', isActive);
    }
    if (isActive && editor.isContentEditable) editor.focus();
  }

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

  // Sluit de eigen invoerdialoog en geeft de ingevoerde waarde of annulering terug.
  function closeAppDialog(value = null) {
    if (!resolveAppDialog) return;
    const resolve = resolveAppDialog;
    resolveAppDialog = null;
    validateAppDialogInput = null;
    appDialogBackdrop.hidden = true;
    appDialogInput.value = '';
    appDialogInput.type = 'text';
    appDialogInput.placeholder = '';
    resolve(value);
    if (appDialogPreviousFocus?.isConnected) appDialogPreviousFocus.focus();
    appDialogPreviousFocus = null;
  }

  function showInputDialog(options) {
    return openAppDialog(options, 'input');
  }

  function showAppAlert(options) {
    return openAppDialog({ submitLabel: 'OK', ...options }, 'alert');
  }

  function showAppConfirm(options) {
    return openAppDialog({ submitLabel: 'Bevestigen', ...options }, 'confirm')
      .then(result => result === true);
  }

  function openAppDialog(options, mode) {
    if (resolveAppDialog) closeAppDialog(null);
    return new Promise(resolve => {
      resolveAppDialog = resolve;
      appDialogMode = mode;
      validateAppDialogInput = options.validate || null;
      appDialogPreviousFocus = document.activeElement;
      appDialogTitle.textContent = options.title;
      appDialogDescription.textContent = options.description || '';
      appDialogDescription.hidden = !options.description;
      appDialogLabel.textContent = options.label || '';
      appDialogLabel.hidden = mode !== 'input';
      appDialogInput.type = options.type || 'text';
      appDialogInput.inputMode = options.inputMode || 'text';
      appDialogInput.value = mode === 'input' ? String(options.value ?? '') : '';
      appDialogInput.placeholder = options.placeholder || '';
      appDialogInput.hidden = mode !== 'input';
      appDialogSubmit.textContent = options.submitLabel || 'Bevestigen';
      appDialogCancel.hidden = mode === 'alert';
      appDialogError.textContent = '';
      appDialogError.hidden = true;
      appDialogBackdrop.hidden = false;
      if (mode === 'input') {
        appDialogInput.focus();
        appDialogInput.select();
      } else {
        appDialogSubmit.focus();
      }
    });
  }

  // Controleert de invoer voordat de dialoog de waarde teruggeeft.
  appDialogForm.addEventListener('submit', event => {
    event.preventDefault();
    const error = validateAppDialogInput?.(appDialogInput.value);
    if (error) {
      appDialogError.textContent = error;
      appDialogError.hidden = false;
      appDialogInput.focus();
      return;
    }
    closeAppDialog(appDialogMode === 'input' ? appDialogInput.value : true);
  });
  appDialogCancel.addEventListener('click', () => closeAppDialog(null));
  appDialogBackdrop.addEventListener('click', event => {
    if (event.target === appDialogBackdrop) closeAppDialog(null);
  });
  appDialogForm.addEventListener('keydown', event => {
    if (event.key !== 'Tab') return;
    const focusable = [appDialogInput, appDialogCancel, appDialogSubmit]
      .filter(element => !element.hidden && !element.disabled);
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (focusable.length === 1) {
      event.preventDefault();
      first.focus();
    } else if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  });

  function navigateToDirectory(path) {
    currentDirectoryPath = path;
    renderGithubFileTree();
  }

  // Een klik op deze knoppen toont het bijbehorende menu op mobiel.
  btnMobileFiles.addEventListener('click', () => toggleMobileSidebar(leftSidebar, btnMobileFiles));
  btnMobileFormat.addEventListener('click', () => toggleMobileSidebar(rightSidebar, btnMobileFormat));
  mobileBackdrop.addEventListener('click', closeMobileSidebars);
  btnFocus.addEventListener('click', () => setFocusMode(!document.body.classList.contains('focus-mode')));
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      closeMobileSidebars();
      closeAppDialog();
    }
  });
  mobileQuery.addEventListener('change', () => {
    setFocusMode(false);
    closeMobileSidebars();
    if (mobileQuery.matches) {
      leftSidebar.classList.remove('collapsed');
      rightSidebar.classList.remove('collapsed');
      document.body.classList.remove('right-sidebar-collapsed');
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
    else {
      rightSidebar.classList.add('collapsed');
      document.body.classList.add('right-sidebar-collapsed');
    }
  });
  btnExpandRight.addEventListener('click', () => {
    rightSidebar.classList.remove('collapsed');
    document.body.classList.remove('right-sidebar-collapsed');
  });

  // --- 1. LOKALE BESTANDEN EN GOOGLE DOCS-EXPORT ---
  // Stuurt alleen de expliciete Google Docs-export naar Apps Script.
  async function googleDocsRequest(params) {
    const url = new URL(GOOGLE_DOCS_SCRIPT_URL);
    url.searchParams.set('token', GOOGLE_DOCS_API_TOKEN);

    // Opslaan van de Google Doc stuurt de gegevens in de berichtinhoud.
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
    if (!data.ok) throw new Error(data.error || 'Google Docs-fout');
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

  // Ontsnapt speciale tekens zodat waarden veilig in HTML-attributen passen.
  function escapeHtmlValue(value) {
    return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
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
hr { margin: 1.5em 0; border: 0; border-top: 1px solid ${noteTheme.text}; }
ul, ol { margin: 0.6em 0 1em 1.4em; }
li { margin-bottom: 0.25em; }
blockquote.notion-callout { display: flex; width: fit-content; max-width: 100%; margin: 1.4em 0; padding: 16px 20px; border: 1px solid color-mix(in srgb, ${noteTheme.text} 15%, transparent); border-radius: 12px; background: var(--accent-color, ${noteTheme.accent}); color: var(--bg-color, ${noteTheme.bg}); }
.notion-callout-content { min-height: 24px; }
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

  // Maakt een mapnaam geschikt voor opslag in GitHub.
  function safeDirectoryName(name) {
    return String(name || '').trim().replace(/[\\/:*?"<>|]/g, '-')
      .replace(/^\.+|\.+$/g, '').trim() || 'Map';
  }

  function encodeBase64(text) {
    const bytes = new TextEncoder().encode(text);
    let binary = '';
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return btoa(binary);
  }

  function decodeBase64(value) {
    const binary = atob(value.replace(/\s/g, ''));
    const bytes = Uint8Array.from(binary, character => character.charCodeAt(0));
    return new TextDecoder().decode(bytes);
  }

  function githubContentsEndpoint(path) {
    const encodedPath = path.split('/').map(encodeURIComponent).join('/');
    return `/repos/${encodeURIComponent(githubConfig.owner)}/${encodeURIComponent(githubConfig.repo)}`
      + `/contents/${encodedPath}`;
  }

  async function githubRequest(endpoint, options = {}) {
    if (!githubConfig?.token) throw new Error('Koppel eerst een GitHub-repository.');
    const response = await fetch(`https://api.github.com${endpoint}`, {
      ...options,
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${githubConfig.token}`,
        'X-GitHub-Api-Version': '2022-11-28',
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...options.headers
      }
    });
    if (response.status === 204) return null;

    let data;
    try {
      data = await response.json();
    } catch {
      data = null;
    }
    if (!response.ok) {
      const message = response.status === 401
        ? 'De GitHub-token is ongeldig of verlopen. Koppel GitHub opnieuw.'
        : response.status === 403
          ? 'GitHub weigert deze actie. Controleer of de token Contents: Read and write heeft en niet is verlopen.'
          : data?.message || `GitHub gaf een foutmelding (${response.status}).`;
      const error = new Error(message);
      error.status = response.status;
      throw error;
    }
    return data;
  }

  async function githubGetTree() {
    const tree = await githubRequest(
      `/repos/${encodeURIComponent(githubConfig.owner)}/${encodeURIComponent(githubConfig.repo)}`
        + `/git/trees/${encodeURIComponent(githubBranch)}?recursive=1`
    );
    if (tree.truncated) {
      throw new Error('Deze repository bevat te veel bestanden om in één keer te tonen.');
    }
    return tree.tree;
  }

  async function githubReadBlob(sha) {
    const blob = await githubRequest(
      `/repos/${encodeURIComponent(githubConfig.owner)}/${encodeURIComponent(githubConfig.repo)}/git/blobs/${sha}`
    );
    if (blob.encoding !== 'base64') throw new Error('GitHub leverde een onbekend bestandsformaat terug.');
    return decodeBase64(blob.content);
  }

  async function githubWriteFile(path, content, message, sha = null) {
    const result = await githubRequest(githubContentsEndpoint(path), {
      method: 'PUT',
      body: JSON.stringify({
        message,
        content: encodeBase64(content),
        branch: githubBranch,
        ...(sha ? { sha } : {})
      })
    });
    githubTreePaths.set(path, { type: 'blob', sha: result.content.sha });
    return result.content.sha;
  }

  async function githubDeleteFile(path, sha, message) {
    await githubRequest(githubContentsEndpoint(path), {
      method: 'DELETE',
      body: JSON.stringify({ message, sha, branch: githubBranch })
    });
    githubTreePaths.delete(path);
  }

  async function renameGithubItem(item, isDirectory, requestedName) {
    const name = isDirectory ? safeDirectoryName(requestedName) : makeHtmlFilename(requestedName);
    if (!name) throw new Error('Vul een geldige naam in.');

    const oldPath = item.path;
    const newPath = isDirectory
      ? `${item.parentPath}${name}/`
      : `${item.parentPath}${name}`;
    if (newPath === oldPath) return;

    const isCurrentFileAffected = currentFile && (isDirectory
      ? currentFile.path.startsWith(oldPath)
      : currentFile.id === item.id);
    if (isCurrentFileAffected && isLoadingFile) {
      throw new Error('De notitie wordt nog geladen. Wacht tot het laden klaar is en probeer opnieuw.');
    }
    if (isCurrentFileAffected && !await saveCurrentFile()) {
      const reason = currentFile?.saveError;
      throw new Error(`De geopende notitie kon niet worden opgeslagen${reason ? `: ${reason}` : ''}; `
        + 'de naam is niet gewijzigd.');
    }

    const refPath = githubBranch.split('/').map(encodeURIComponent).join('/');
    const ref = await githubRequest(
      `/repos/${encodeURIComponent(githubConfig.owner)}/${encodeURIComponent(githubConfig.repo)}`
        + `/git/ref/heads/${refPath}`
    );
    const parentCommit = await githubRequest(
      `/repos/${encodeURIComponent(githubConfig.owner)}/${encodeURIComponent(githubConfig.repo)}`
        + `/git/commits/${ref.object.sha}`
    );
    const tree = await githubRequest(
      `/repos/${encodeURIComponent(githubConfig.owner)}/${encodeURIComponent(githubConfig.repo)}`
        + `/git/trees/${parentCommit.tree.sha}?recursive=1`
    );
    if (tree.truncated) {
      throw new Error('Deze repository bevat te veel bestanden om dit item veilig te hernoemen.');
    }

    const newTreePath = isDirectory ? newPath.slice(0, -1) : newPath;
    const newPrefix = isDirectory ? newPath : newTreePath;
    const hasConflict = tree.tree.some(entry =>
      entry.path === newTreePath || (isDirectory && entry.path.startsWith(newPrefix))
    );
    if (hasConflict) throw new Error(`“${name}” bestaat al in deze map.`);

    const subtreeEntries = tree.tree.filter(entry =>
      isDirectory ? entry.path.startsWith(oldPath) : entry.path === oldPath
    );
    if (subtreeEntries.some(entry => entry.type !== 'blob' && entry.type !== 'tree')) {
      throw new Error('Deze map bevat een GitHub-item dat niet veilig kan worden hernoemd.');
    }
    const entriesToRename = subtreeEntries.filter(entry => entry.type === 'blob');
    if (!entriesToRename.length) throw new Error('Het item staat niet meer in de GitHub-bestandenlijst.');

    const changes = entriesToRename.flatMap(entry => [
      { path: entry.path, mode: entry.mode, type: 'blob', sha: null },
      {
        path: entry.path.replace(oldPath, isDirectory ? newPrefix : newTreePath),
        mode: entry.mode,
        type: 'blob',
        sha: entry.sha
      }
    ]);
    const treeResult = await githubRequest(
      `/repos/${encodeURIComponent(githubConfig.owner)}/${encodeURIComponent(githubConfig.repo)}`
        + '/git/trees',
      {
        method: 'POST',
        body: JSON.stringify({ base_tree: parentCommit.tree.sha, tree: changes })
      }
    );
    const newCommit = await githubRequest(
      `/repos/${encodeURIComponent(githubConfig.owner)}/${encodeURIComponent(githubConfig.repo)}`
        + '/git/commits',
      {
        method: 'POST',
        body: JSON.stringify({
          message: isDirectory
            ? `Map hernoemd: ${oldPath} naar ${newPath}`
            : `Notitie hernoemd: ${oldPath} naar ${newPath}`,
          tree: treeResult.sha,
          parents: [ref.object.sha]
        })
      }
    );
    await githubRequest(
      `/repos/${encodeURIComponent(githubConfig.owner)}/${encodeURIComponent(githubConfig.repo)}`
        + `/git/refs/heads/${refPath}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ sha: newCommit.sha, force: false })
      }
    );

    if (isCurrentFileAffected) {
      const renamedPath = isDirectory
        ? currentFile.path.replace(oldPath, newPrefix)
        : newPath;
      currentFile.id = renamedPath;
      currentFile.path = renamedPath;
      currentFile.name = renamedPath.split('/').at(-1);
      if (isDirectory) {
        currentFile.parentPath = currentFile.parentPath.replace(oldPath, newPrefix);
      }
    }

    if (isDirectory && currentDirectoryPath.startsWith(oldPath)) {
      currentDirectoryPath = `${newPrefix}${currentDirectoryPath.slice(oldPath.length)}`;
    }

    updateSidebarItemPaths(oldPath, isDirectory ? newPrefix : newPath, isDirectory);
    updateTreeOrderPaths(oldPath, isDirectory ? newPrefix : newPath, isDirectory);
    try {
      await refreshGithubFileTree();
    } catch (error) {
      throw new Error(
        `De naam is gewijzigd op GitHub, maar de bestandenlijst kon niet worden ververst: ${error.message}`
      );
    }
    saveStatus.textContent = isDirectory
      ? `Map hernoemd naar “${name}”.`
      : `Notitie hernoemd naar “${name}”.`;
  }

  function updateTreeOrderPaths(oldPath, newPath, isDirectory) {
    const replacePath = path => {
      if (isDirectory && path.startsWith(oldPath)) return `${newPath}${path.slice(oldPath.length)}`;
      if (!isDirectory && path === oldPath) return newPath;
      return path;
    };
    treeOrderByParent = new Map(
      Array.from(treeOrderByParent, ([parentPath, itemIds]) => [
        replacePath(parentPath),
        itemIds.map(replacePath)
      ])
    );
    try {
      localStorage.setItem(treeOrderStorageKey, JSON.stringify(Object.fromEntries(treeOrderByParent)));
    } catch (error) {
      console.error('De nieuwe naam kon niet in de opgeslagen lijstvolgorde worden bijgewerkt:', error);
      showAppAlert({
        title: 'Volgorde niet bijgewerkt',
        description: `De naam is gewijzigd, maar de opgeslagen lijstvolgorde kon niet worden bijgewerkt: ${error.message}`
      });
    }
  }

  function createUniqueGithubFilePath(parentPath, fileName) {
    const stem = fileName.replace(/\.html$/i, '');
    for (let suffix = 1; suffix < 10000; suffix++) {
      const candidate = `${stem}${suffix === 1 ? '' : ` (${suffix})`}.html`;
      const path = `${parentPath}${candidate}`;
      if (!githubTreePaths.has(path)) return { name: candidate, path };
    }
    throw new Error('Er konden geen unieke bestandsnamen worden gemaakt.');
  }

  async function createGithubFolder(parentPath, name) {
    const baseName = safeDirectoryName(name);
    for (let suffix = 1; suffix < 10000; suffix++) {
      const folderName = `${baseName}${suffix === 1 ? '' : ` (${suffix})`}`;
      const path = `${parentPath}${folderName}`;
      if (githubFolderPaths.has(path) || githubTreePaths.has(path)) continue;
      await githubWriteFile(`${path}/.gitkeep`, '', `Map aangemaakt: ${path}`);
      githubFolderPaths.add(path);
      return { name: folderName, path: `${path}/` };
    }
    throw new Error('Er konden geen unieke mapnamen worden gemaakt.');
  }

  async function moveGithubFile(fileItem, targetPath) {
    if (fileItem.parentPath === targetPath) return;
    const previousPath = fileItem.path;
    const sourceItems = getGithubDirectoryItems(fileItem.parentPath);
    const destinationItems = getGithubDirectoryItems(targetPath);
    const sourceIndex = sourceItems.findIndex(item =>
      item.kind === 'file' && item.path === fileItem.path
    );
    if (sourceIndex < 0) throw new Error('De notitie staat niet meer in de huidige bestandenlijst.');

    const isCurrentFile = currentFile?.id === fileItem.id;
    if (isCurrentFile && isLoadingFile) {
      throw new Error('De notitie wordt nog geladen. Wacht tot het laden klaar is en probeer opnieuw.');
    }
    if (isCurrentFile && !await saveCurrentFile()) {
      const reason = currentFile?.saveError;
      throw new Error(`De geopende notitie kon niet worden opgeslagen${reason ? `: ${reason}` : ''}; `
        + 'de verplaatsing is afgebroken.');
    }

    const sourceSha = isCurrentFile ? currentFile.sha : fileItem.sha;
    const content = await githubReadBlob(sourceSha);
    const destination = createUniqueGithubFilePath(targetPath, fileItem.name);
    const newSha = await githubWriteFile(destination.path, content,
      `Notitie verplaatst naar ${targetPath || 'de hoofdmap'}`);
    try {
      await githubDeleteFile(fileItem.path, sourceSha, `Notitie verplaatst uit ${fileItem.parentPath || 'de hoofdmap'}`);
    } catch (error) {
      throw new Error(`De notitie staat nu ook in “${targetPath || 'de hoofdmap'}”; `
        + `de oude versie kon niet worden verwijderd: ${error.message}`);
    }

    if (isCurrentFile) {
      currentFile.id = destination.path;
      currentFile.path = destination.path;
      currentFile.name = destination.name;
      currentFile.parentPath = targetPath;
      currentFile.sha = newSha;
    }

    updateSidebarItemPaths(previousPath, destination.path, false);
    const [movedFile] = sourceItems.splice(sourceIndex, 1);
    Object.assign(movedFile, {
      id: destination.path,
      path: destination.path,
      parentPath: targetPath,
      name: destination.name,
      sha: newSha
    });
    destinationItems.push(movedFile);
    sortGithubItems(destinationItems);
    renderGithubFileTree();
    saveStatus.textContent = `Notitie verplaatst naar “${targetPath || 'de hoofdmap'}”.`;
  }

  async function deleteGithubNote(fileItem) {
    const confirmation = await showInputDialog({
      title: 'Notitie definitief verwijderen',
      description: `Dit verwijdert “${fileItem.name}” definitief uit GitHub. Typ verwijderen om door te gaan.`,
      label: 'Bevestiging',
      submitLabel: 'Definitief verwijderen',
      validate: value => value === 'verwijderen' ? '' : 'Typ precies verwijderen om door te gaan.'
    });
    if (confirmation === null) return;

    try {
      const items = getGithubDirectoryItems(fileItem.parentPath);
      const index = items.findIndex(item => item.kind === 'file' && item.path === fileItem.path);
      if (index < 0) throw new Error('De notitie staat niet meer in de huidige bestandenlijst.');

      const isCurrentFile = currentFile?.id === fileItem.id;
      if (isCurrentFile) {
        clearTimeout(saveTimeout);
        saveTimeout = null;
        if (!await saveCurrentFile()) {
          throw new Error('De geopende notitie kon niet worden opgeslagen; verwijderen is afgebroken.');
        }
      }

      const sha = isCurrentFile ? currentFile.sha : fileItem.sha;
      await githubDeleteFile(fileItem.path, sha, `Notitie verwijderd: ${fileItem.path}`);
      items.splice(index, 1);
      removeSidebarItemPath(fileItem.path);

      if (isCurrentFile) {
        openRequestSequence++;
        currentFile = null;
        editor.innerHTML = '';
        editor.setAttribute('contenteditable', 'false');
        btnExportDoc.disabled = true;
        updateWordCount();
      }

      renderGithubFileTree();
      saveStatus.textContent = `Notitie “${fileItem.name}” definitief verwijderd.`;
    } catch (error) {
      console.error('Kon de GitHub-notitie niet verwijderen:', error);
      await showAppAlert({
        title: 'Notitie verwijderen mislukt',
        description: error.message
      });
    }
  }

  function getGithubDirectoryItems(path) {
    let items = githubFileTree;
    for (const name of path.split('/').filter(Boolean)) {
      const directory = items.find(item => item.kind === 'directory' && item.name === name);
      if (!directory) throw new Error(`De map “${name}” staat niet meer in de bestandenlijst.`);
      items = directory.children;
    }
    return items;
  }

  function updateGithubFileSha(file) {
    const pendingItems = [...githubFileTree];
    while (pendingItems.length) {
      const item = pendingItems.pop();
      if (item.kind === 'file' && item.id === file.id) {
        item.sha = file.sha;
        return;
      }
      if (item.kind === 'directory') pendingItems.push(...item.children);
    }
  }

  async function collectGithubFiles() {
    const tree = await githubGetTree();
    githubTreePaths = new Map(tree.map(entry => [entry.path, { type: entry.type, sha: entry.sha }]));
    githubFolderPaths = new Set(
      tree.filter(entry => entry.type === 'tree').map(entry => entry.path)
    );

    const root = [];
    const directories = new Map([['', root]]);
    const folderNodes = new Map();
    const ensureDirectory = path => {
      if (directories.has(path)) return directories.get(path);
      const separator = path.lastIndexOf('/');
      const parentPath = separator < 0 ? '' : path.slice(0, separator);
      const name = separator < 0 ? path : path.slice(separator + 1);
      const parent = ensureDirectory(parentPath);
      const directory = {
        kind: 'directory',
        id: `${path}/`,
        path: `${path}/`,
        parentPath: parentPath ? `${parentPath}/` : '',
        name,
        color: null,
        children: []
      };
      parent.push(directory);
      directories.set(path, directory.children);
      folderNodes.set(path, directory);
      return directory.children;
    };

    for (const entry of tree) {
      const segments = entry.path.split('/');
      const name = segments.at(-1);
      if (segments.slice(0, -1).some(segment => segment.startsWith('.'))) continue;
      if (name.startsWith('.') && name !== '.atelier-folder.json') continue;
      const parentPath = segments.slice(0, -1).join('/');
      const parent = ensureDirectory(parentPath);
      if (entry.type === 'tree') {
        ensureDirectory(entry.path);
      } else if (name === '.atelier-folder.json') {
        const settings = JSON.parse(await githubReadBlob(entry.sha));
        if (settings?.color != null) {
          const color = normalizeHex(String(settings.color));
          if (!color) throw new Error(`Ongeldige mapkleur in ${entry.path}.`);
          const folderNode = folderNodes.get(parentPath);
          if (folderNode) folderNode.color = color;
        }
      } else if (name.startsWith('.')) {
        continue;
      } else if (entry.type === 'blob' && name.toLowerCase().endsWith('.html')) {
        parent.push({
          kind: 'file',
          id: entry.path,
          path: entry.path,
          parentPath: parentPath ? `${parentPath}/` : '',
          name,
          sha: entry.sha
        });
      }
    }

    sortGithubItems(root);
    return root;
  }

  function sortGithubItems(items) {
    items.sort((first, second) => {
      const savedOrder = treeOrderByParent.get(first.parentPath || '') || [];
      const firstIndex = savedOrder.indexOf(first.id);
      const secondIndex = savedOrder.indexOf(second.id);
      if (firstIndex >= 0 || secondIndex >= 0) {
        if (firstIndex < 0) return 1;
        if (secondIndex < 0) return -1;
        return firstIndex - secondIndex;
      }
      if (first.kind !== second.kind) return first.kind === 'file' ? -1 : 1;
      return first.name.localeCompare(second.name);
    });
    items.forEach(item => {
      if (item.kind === 'directory') sortGithubItems(item.children);
    });
  }

  function loadTreeOrder(config, branch) {
    treeOrderStorageKey = `atelier_tree_order:${config.owner}/${config.repo}:${branch}`;
    const savedOrder = JSON.parse(localStorage.getItem(treeOrderStorageKey) || '{}');
    if (!savedOrder || typeof savedOrder !== 'object' || Array.isArray(savedOrder)
      || Object.values(savedOrder).some(order =>
        !Array.isArray(order) || order.some(id => typeof id !== 'string')
      )) {
      throw new Error('De opgeslagen volgorde van de bestandenlijst is ongeldig.');
    }
    treeOrderByParent = new Map(Object.entries(savedOrder));
  }

  function saveTreeOrder(parentPath, items) {
    treeOrderByParent.set(parentPath, items.map(item => item.id));
    localStorage.setItem(treeOrderStorageKey, JSON.stringify(Object.fromEntries(treeOrderByParent)));
  }

  function persistTreeOrder(parentPath, items) {
    try {
      saveTreeOrder(parentPath, items);
    } catch (error) {
      console.error('Kon de volgorde van de bestandenlijst niet opslaan:', error);
      showAppAlert({
        title: 'Volgorde niet opgeslagen',
        description: error.message
      });
    }
  }

  function readSidebarPathList(key, label) {
    const stored = localStorage.getItem(key);
    if (!stored) return [];
    let paths;
    try {
      paths = JSON.parse(stored);
    } catch {
      throw new Error(`De opgeslagen lijst met ${label} is ongeldig.`);
    }
    if (!Array.isArray(paths) || paths.some(path => typeof path !== 'string')) {
      throw new Error(`De opgeslagen lijst met ${label} is ongeldig.`);
    }
    return paths;
  }

  function loadSidebarMetadata(config, branch) {
    const scope = `${config.owner}/${config.repo}:${branch}`;
    favoritesStorageKey = `atelier_favorites:${scope}`;
    recentFilesStorageKey = `atelier_recent_files:${scope}`;
    favoriteItemPaths = new Set(readSidebarPathList(favoritesStorageKey, 'favorieten'));
    recentFilePaths = [...new Set(readSidebarPathList(recentFilesStorageKey, 'recente notities'))]
      .slice(0, 5);
  }

  function saveSidebarPathList(key, paths, label) {
    if (!key) return;
    try {
      localStorage.setItem(key, JSON.stringify(paths));
    } catch (error) {
      console.error(`De lijst met ${label} kon niet worden opgeslagen:`, error);
      saveStatus.textContent = `${label} niet opgeslagen: ${error.message}`;
    }
  }

  function updateSidebarItemPaths(oldPath, newPath, isDirectory) {
    const replacePath = path => {
      if (isDirectory && path.startsWith(oldPath)) return `${newPath}${path.slice(oldPath.length)}`;
      return !isDirectory && path === oldPath ? newPath : path;
    };
    favoriteItemPaths = new Set(Array.from(favoriteItemPaths, replacePath));
    recentFilePaths = [...new Set(recentFilePaths.map(replacePath))].slice(0, 5);
    saveSidebarPathList(favoritesStorageKey, Array.from(favoriteItemPaths), 'Favorieten');
    saveSidebarPathList(recentFilesStorageKey, recentFilePaths, 'Recente notities');
    renderQuickAccess();
  }

  function removeSidebarItemPath(path) {
    favoriteItemPaths.delete(path);
    recentFilePaths = recentFilePaths.filter(recentPath => recentPath !== path);
    saveSidebarPathList(favoritesStorageKey, Array.from(favoriteItemPaths), 'Favorieten');
    saveSidebarPathList(recentFilesStorageKey, recentFilePaths, 'Recente notities');
    renderQuickAccess();
  }

  function reorderGithubItem(draggedItem, targetItem, insertAfter) {
    if (!draggedItem || !targetItem || draggedItem.parentPath !== targetItem.parentPath
      || draggedItem.id === targetItem.id) return;
    const siblings = getGithubDirectoryItems(draggedItem.parentPath);
    const draggedIndex = siblings.findIndex(item => item.id === draggedItem.id);
    const targetIndex = siblings.findIndex(item => item.id === targetItem.id);
    if (draggedIndex < 0 || targetIndex < 0) return;
    const [item] = siblings.splice(draggedIndex, 1);
    const adjustedTargetIndex = siblings.findIndex(sibling => sibling.id === targetItem.id);
    siblings.splice(adjustedTargetIndex + (insertAfter ? 1 : 0), 0, item);
    persistTreeOrder(draggedItem.parentPath, siblings);
    renderGithubFileTree();
  }

  function clearTreeDropStyles() {
    fileTree.querySelectorAll('.drop-target, .drop-before, .drop-after')
      .forEach(element => element.classList.remove('drop-target', 'drop-before', 'drop-after'));
  }

  function renderGithubFileTree() {
    renderFileTree(githubFileTree);
    renderQuickAccess();
    if (currentFile) {
      const activeFile = fileTree.querySelector(`[data-file-id="${CSS.escape(currentFile.id)}"]`);
      activeFile?.classList.add('active');
    }
  }

  fileSearch.addEventListener('input', () => renderGithubFileTree());

  async function refreshGithubFileTree() {
    githubFileTree = await collectGithubFiles();
    renderGithubFileTree();
  }

  function setGithubConnectionUi(isConnected) {
    btnNewFile.disabled = !isConnected;
    btnNewFolder.disabled = !isConnected;
    fileSearch.disabled = !isConnected;
    btnDisconnectGithub.hidden = !isConnected;
    sidebarQuickAccess.hidden = !isConnected;
    btnConnectGithub.textContent = isConnected ? 'GitHub-instellingen' : 'Koppel GitHub';
    btnConnectGithub.title = isConnected
      ? `Verbonden met ${githubConfig.owner}/${githubConfig.repo}. Klik om de koppeling te wijzigen.`
      : 'Koppel een private GitHub-repository';
  }

  async function activateGithubConnection(config) {
    githubConfig = config;
    currentDirectoryPath = '';
    fileSearch.value = '';
    const repository = await githubRequest(
      `/repos/${encodeURIComponent(config.owner)}/${encodeURIComponent(config.repo)}`
    );
    if (!repository.private) {
      throw new Error('Deze repository is openbaar. Maak eerst een private repository voor je notities.');
    }
    if (!repository.default_branch) {
      throw new Error('Maak de repository aan met een README zodat GitHub een standaardbranch heeft.');
    }

    githubBranch = repository.default_branch;
    loadTreeOrder(config, githubBranch);
    loadSidebarMetadata(config, githubBranch);
    await refreshGithubFileTree();
    editor.innerHTML = '';
    editor.setAttribute('contenteditable', 'false');
    currentFile = null;
    btnExportDoc.disabled = true;
    setGithubConnectionUi(true);
    updateWordCount();
  }

  async function connectGithub() {
    const repoName = await showInputDialog({
      title: 'Private GitHub-repository',
      description: 'Maak op GitHub eerst een private repository met een README. Vul daarna de naam in als eigenaar/repository.',
      label: 'Repository',
      value: githubConfig
        ? `${githubConfig.owner}/${githubConfig.repo}`
        : savedGithubRepository,
      placeholder: 'jouw-account/mijn-notities',
      validate: value => /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(value.trim())
        ? '' : 'Vul de GitHub-repository in als eigenaar/naam.'
    });
    if (repoName === null) return;

    const [owner, repo] = repoName.trim().split('/');
    const token = await showInputDialog({
      title: 'GitHub-sleutel',
      description: 'Gebruik een fine-grained token die alleen toegang heeft tot deze repository, met Contents: Read and write. De sleutel wordt alleen in deze browser opgeslagen; deel hem niet in chat.',
      label: 'GitHub-token',
      type: 'password',
      validate: value => value.trim() ? '' : 'Vul een GitHub-token in.'
    });
    if (token === null) return;

    if (currentFile && !await saveCurrentFile()) {
      await showAppAlert({
        title: 'Notitie niet opgeslagen',
        description: currentFile.saveError
          || 'Los het opslagprobleem op voordat je van repository wisselt.'
      });
      return;
    }

    const previousConfig = githubConfig;
    const previousBranch = githubBranch;
    const newConfig = { owner, repo, token: token.trim() };
    try {
      await activateGithubConnection(newConfig);
      localStorage.setItem(GITHUB_CONFIG_KEY, JSON.stringify(newConfig));
      savedGithubRepository = `${owner}/${repo}`;
      saveStatus.textContent = `Verbonden met ${owner}/${repo}.`;
    } catch (error) {
      githubConfig = previousConfig;
      githubBranch = previousBranch;
      setGithubConnectionUi(Boolean(previousConfig));
      if (previousConfig && previousBranch) {
        try {
          loadTreeOrder(previousConfig, previousBranch);
          loadSidebarMetadata(previousConfig, previousBranch);
          await refreshGithubFileTree();
        } catch (refreshError) {
          console.error('De vorige GitHub-bestandslijst kon niet worden hersteld:', refreshError);
        }
      } else {
        favoritesStorageKey = '';
        recentFilesStorageKey = '';
        favoriteItemPaths = new Set();
        recentFilePaths = [];
        renderQuickAccess();
      }
      console.error('Kon geen verbinding maken met GitHub:', error);
      await showAppAlert({
        title: 'GitHub koppelen mislukt',
        description: error.message
      });
    }
  }

  btnConnectGithub.addEventListener('click', () => {
    connectGithub().catch(error => {
      console.error('GitHub-instellingen konden niet worden geopend:', error);
      showAppAlert({
        title: 'GitHub-instellingen niet geopend',
        description: error.message
      });
    });
  });

  btnDisconnectGithub.addEventListener('click', async () => {
    if (currentFile && !await saveCurrentFile()) {
      await showAppAlert({
        title: 'Notitie niet opgeslagen',
        description: currentFile.saveError || 'De GitHub-koppeling blijft actief.'
      });
      return;
    }
    if (!await showAppConfirm({
      title: 'GitHub ontkoppelen?',
      description: 'De notities blijven in GitHub staan. Alleen de koppeling op dit apparaat wordt verwijderd.',
      submitLabel: 'Ontkoppelen'
    })) return;
    localStorage.removeItem(GITHUB_CONFIG_KEY);
    githubConfig = null;
    savedGithubRepository = '';
    githubBranch = null;
    githubTreePaths.clear();
    githubFolderPaths.clear();
    treeOrderStorageKey = '';
    treeOrderByParent = new Map();
    currentDirectoryPath = '';
    githubFileTree = [];
    fileSearch.value = '';
    favoritesStorageKey = '';
    recentFilesStorageKey = '';
    favoriteItemPaths = new Set();
    recentFilePaths = [];
    currentFile = null;
    editor.innerHTML = '';
    editor.setAttribute('contenteditable', 'false');
    btnExportDoc.disabled = true;
    renderFileTree([]);
    setGithubConnectionUi(false);
    saveStatus.textContent = 'GitHub is ontkoppeld op dit apparaat.';
    updateWordCount();
  });

  try {
    const savedConfig = JSON.parse(localStorage.getItem(GITHUB_CONFIG_KEY) || 'null');
    if (savedConfig?.owner && savedConfig?.repo && savedConfig?.token) {
      savedGithubRepository = `${savedConfig.owner}/${savedConfig.repo}`;
      await activateGithubConnection(savedConfig);
      saveStatus.textContent = `Verbonden met ${savedConfig.owner}/${savedConfig.repo}.`;
    } else {
      setGithubConnectionUi(false);
    }
  } catch (error) {
    githubConfig = null;
    githubBranch = null;
    favoritesStorageKey = '';
    recentFilesStorageKey = '';
    favoriteItemPaths = new Set();
    recentFilePaths = [];
    setGithubConnectionUi(false);
    saveStatus.textContent = `GitHub kon niet worden geladen: ${error.message}`;
    console.error('De opgeslagen GitHub-koppeling kon niet worden hersteld:', error);
  }

  // Vult de linkerzijbalk met de map- en bestandsnamen.
  function renderFileTree(items) {
    let directoryItems = items;
    let resolvedPath = '';
    for (const name of currentDirectoryPath.split('/').filter(Boolean)) {
      const directory = directoryItems.find(item => item.kind === 'directory' && item.name === name);
      if (!directory) break;
      resolvedPath += `${directory.name}/`;
      directoryItems = directory.children;
    }
    currentDirectoryPath = resolvedPath;
    fileTree.innerHTML = '';
    fileTree.dataset.parentPath = currentDirectoryPath;
    const searchQuery = fileSearch.value.trim().toLowerCase();
    renderFolderBreadcrumbs(searchQuery ? '' : currentDirectoryPath);
    if (searchQuery) {
      folderCurrentTitle.textContent = 'Zoekresultaten';
      const results = searchGithubItems(searchQuery);
      if (!results.length) {
        const emptyState = document.createElement('div');
        emptyState.className = 'empty-folder-state';
        emptyState.textContent = 'Geen notities of mappen gevonden.';
        fileTree.appendChild(emptyState);
        return;
      }
      results.forEach(item => {
        fileTree.appendChild(createShortcutEntry(item, 'tree-item search-result', true));
      });
      return;
    }
    if (!directoryItems.length) {
      const emptyState = document.createElement('div');
      emptyState.className = 'empty-folder-state';
      emptyState.textContent = githubConfig
        ? currentDirectoryPath
          ? 'Deze map is nog leeg. Maak een notitie of map.'
          : 'Nog geen HTML-notities of mappen. Maak een nieuwe notitie of map.'
        : 'Koppel een private GitHub-repository om je notities te openen.';
      fileTree.appendChild(emptyState);
      return;
    }
    const treeFrag = buildTree(directoryItems, currentDirectoryPath);
    fileTree.appendChild(treeFrag);
  }

  function searchGithubItems(query) {
    const matches = [];
    const visit = items => {
      for (const item of items) {
        const searchableName = item.kind === 'file' ? item.name.replace(/\.html$/i, '') : item.name;
        if (searchableName.toLowerCase().includes(query)) matches.push(item);
        if (item.kind === 'directory') visit(item.children);
      }
    };
    visit(githubFileTree);
    return matches;
  }

  function findGithubItemByPath(path) {
    const findIn = items => {
      for (const item of items) {
        if (item.path === path) return item;
        if (item.kind === 'directory') {
          const nestedItem = findIn(item.children);
          if (nestedItem) return nestedItem;
        }
      }
      return null;
    };
    return findIn(githubFileTree);
  }

  function formatItemParentPath(path) {
    return path ? path.split('/').filter(Boolean).join(' › ') : 'Notities';
  }

  function createFavoriteToggle(item) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'favorite-toggle';
    const isFavorite = favoriteItemPaths.has(item.path);
    button.classList.toggle('is-favorite', isFavorite);
    button.textContent = isFavorite ? '★' : '☆';
    button.title = isFavorite ? 'Verwijder uit favorieten' : 'Voeg toe aan favorieten';
    button.setAttribute('aria-label', `${button.title}: ${item.name}`);
    button.setAttribute('aria-pressed', String(isFavorite));
    button.addEventListener('click', event => {
      event.stopPropagation();
      toggleFavorite(item);
    });
    return button;
  }

  function createShortcutEntry(item, className = 'shortcut-item', showPath = false) {
    const entry = document.createElement('div');
    entry.className = className;
    entry.title = item.name;
    if (item.kind === 'directory') {
      entry.classList.add('tree-folder');
      entry.dataset.folderPath = item.path;
      entry.directoryItem = item;
    } else {
      entry.dataset.fileId = item.id;
      entry.fileItem = item;
    }

    const openButton = document.createElement('button');
    openButton.type = 'button';
    openButton.className = 'shortcut-open';
    openButton.setAttribute('aria-label', item.kind === 'directory'
      ? `Open map ${item.name}` : `Open notitie ${item.name.replace(/\.html$/i, '')}`);
    const icon = createTreeIcon(item.kind === 'directory' ? 'folder' : 'document');
    icon.classList.add(item.kind === 'directory' ? 'folder-icon' : 'document-icon');
    const labels = document.createElement('span');
    labels.className = className.includes('search-result')
      ? 'search-result-labels' : 'shortcut-item-labels';
    const name = document.createElement('span');
    name.className = className.includes('search-result') ? 'search-result-name' : 'shortcut-name';
    name.textContent = item.kind === 'file' ? item.name.replace(/\.html$/i, '') : item.name;
    labels.appendChild(name);
    if (showPath) {
      const path = document.createElement('span');
      path.className = className.includes('search-result') ? 'search-result-path' : 'shortcut-path';
      path.textContent = formatItemParentPath(item.parentPath);
      labels.appendChild(path);
    }
    openButton.append(icon, labels);
    openButton.addEventListener('click', () => {
      if (item.kind === 'directory') {
        fileSearch.value = '';
        navigateToDirectory(item.path);
        if (mobileQuery.matches) closeMobileSidebars();
        return;
      }
      openGithubNote(item.path).catch(error => {
        console.error('De notitie kon niet worden geopend:', error);
        showAppAlert({
          title: 'Notitie niet geopend',
          description: error.message
        });
      });
    });
    entry.append(openButton, createFavoriteToggle(item));
    return entry;
  }

  function renderShortcutList(container, items, emptyMessage) {
    container.replaceChildren();
    if (!items.length) {
      const empty = document.createElement('p');
      empty.className = 'quick-access-empty';
      empty.textContent = emptyMessage;
      container.appendChild(empty);
      return;
    }
    items.forEach(item => container.appendChild(createShortcutEntry(item, 'shortcut-item', true)));
  }

  function renderQuickAccess() {
    sidebarQuickAccess.hidden = !githubConfig;
    if (!githubConfig) return;

    const favorites = Array.from(favoriteItemPaths, findGithubItemByPath).filter(Boolean);
    const recentFiles = recentFilePaths
      .map(findGithubItemByPath)
      .filter(item => item?.kind === 'file');
    favoritesCount.textContent = String(favorites.length);
    recentCount.textContent = String(recentFiles.length);
    favoritesSection.open = favoritesExpanded;
    recentSection.open = recentExpanded;
    renderShortcutList(favoritesList, favorites, 'Nog geen favorieten. Klik op een ster bij een map of notitie.');
    renderShortcutList(recentList, recentFiles, 'Recent geopende notities verschijnen hier.');
  }

  function toggleFavorite(item) {
    if (favoriteItemPaths.has(item.path)) favoriteItemPaths.delete(item.path);
    else favoriteItemPaths.add(item.path);
    saveSidebarPathList(favoritesStorageKey, Array.from(favoriteItemPaths), 'Favorieten');
    renderGithubFileTree();
  }

  function recordRecentFile(path) {
    recentFilePaths = [path, ...recentFilePaths.filter(recentPath => recentPath !== path)].slice(0, 5);
    saveSidebarPathList(recentFilesStorageKey, recentFilePaths, 'Recente notities');
    renderQuickAccess();
  }

  async function openGithubNote(path) {
    const item = findGithubItemByPath(path);
    if (!item || item.kind !== 'file') {
      throw new Error('Deze notitie staat niet meer in de bestandenlijst.');
    }
    fileSearch.value = '';
    currentDirectoryPath = item.parentPath;
    renderGithubFileTree();
    const fileElement = fileTree.querySelector(`[data-file-id="${CSS.escape(item.id)}"]`);
    if (!fileElement) throw new Error('De notitie kon niet in de huidige map worden gevonden.');
    await openFile(item, fileElement);
    if (mobileQuery.matches) closeMobileSidebars();
  }

  function renderFolderBreadcrumbs(path) {
    const parts = path.split('/').filter(Boolean);
    const fragment = document.createDocumentFragment();
    const appendSeparator = () => {
      const separator = document.createElement('span');
      separator.className = 'folder-breadcrumb-separator';
      separator.textContent = '/';
      separator.setAttribute('aria-hidden', 'true');
      fragment.appendChild(separator);
    };
    if (parts.length) {
      const rootButton = document.createElement('button');
      rootButton.type = 'button';
      rootButton.className = 'folder-breadcrumb';
      rootButton.textContent = 'Notities';
      rootButton.addEventListener('click', () => navigateToDirectory(''));
      fragment.appendChild(rootButton);
    }

    let ancestorPath = '';
    parts.forEach((name, index) => {
      ancestorPath += `${name}/`;
      appendSeparator();
      if (index === parts.length - 1) {
        const current = document.createElement('span');
        current.className = 'folder-breadcrumb-current';
        current.setAttribute('aria-current', 'page');
        current.textContent = name;
        fragment.appendChild(current);
      } else {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'folder-breadcrumb';
        button.textContent = name;
        const destination = ancestorPath;
        button.addEventListener('click', () => navigateToDirectory(destination));
        fragment.appendChild(button);
      }
    });

    folderBreadcrumbs.replaceChildren(fragment);
    folderBreadcrumbs.scrollLeft = folderBreadcrumbs.scrollWidth;
    folderCurrentTitle.textContent = parts.at(-1) || 'Notities';
    folderBreadcrumbs.hidden = !parts.length;
  }

  // Heroicons-paden (MIT, Tailwind Labs); inline zodat Atelier geen extra iconbibliotheek laadt.
  function createTreeIcon(type) {
    const paths = {
      folder: 'M2.25 12.75V12A2.25 2.25 0 0 1 4.5 9.75h15A2.25 2.25 0 0 1 21.75 12v.75m-8.69-6.44-2.12-2.12a1.5 1.5 0 0 0-1.061-.44H4.5A2.25 2.25 0 0 0 2.25 6v12a2.25 2.25 0 0 0 2.25 2.25h15A2.25 2.25 0 0 0 21.75 18V9a2.25 2.25 0 0 0-2.25-2.25h-5.379a1.5 1.5 0 0 1-1.06-.44Z',
      document: 'M19.5 14.25v-2.625a3.375 3.375 0 0 0-3.375-3.375h-1.5A1.125 1.125 0 0 1 13.5 7.125v-1.5a3.375 3.375 0 0 0-3.375-3.375H8.25m0 12.75h7.5m-7.5 3H12M10.5 2.25H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 0 0-9-9Z'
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

  // Maakt klikbare elementen voor de huidige map, met slepen voor verplaatsen en sorteren.
  function buildTree(items, parentPath = '') {
    const container = document.createElement('div');
    container.className = 'folder-contents';
    container.dataset.parentPath = parentPath;

    for (const item of items) {
      if (item.kind === 'directory') {
        const folderDiv = document.createElement('div');
        folderDiv.className = 'tree-item tree-folder';
        folderDiv.dataset.folderPath = item.path;
        folderDiv.directoryItem = item;
        if (item.color) {
          folderDiv.classList.add('has-folder-color');
          folderDiv.style.setProperty('--folder-color', item.color);
        }

        const folderRow = document.createElement('button');
        folderRow.type = 'button';
        folderRow.className = 'folder-row';
        folderRow.setAttribute('aria-label', `Open map ${item.name}`);

        const folderIcon = createTreeIcon('folder');
        folderIcon.classList.add('folder-icon');
        const folderName = document.createElement('span');
        folderName.className = 'folder-name';
        folderName.textContent = item.name;
        folderRow.append(folderIcon, folderName);
        folderDiv.append(folderRow, createFavoriteToggle(item));
        folderRow.addEventListener('click', () => navigateToDirectory(item.path));

        folderRow.draggable = true;
        folderRow.addEventListener('dragstart', event => {
          draggedTreeItem = item;
          folderDiv.classList.add('dragging');
          event.dataTransfer.effectAllowed = 'move';
          event.dataTransfer.setData('text/plain', item.id);
        });
        folderRow.addEventListener('dragend', () => {
          draggedTreeItem = null;
          folderDiv.classList.remove('dragging');
          clearTreeDropStyles();
        });
        folderRow.addEventListener('dragover', event => {
          if (!draggedTreeItem || draggedTreeItem.id === item.id) return;
          const canMoveIntoFolder = draggedTreeItem.kind === 'file'
            && draggedTreeItem.parentPath !== item.path;
          const canReorder = draggedTreeItem.parentPath === item.parentPath;
          if (!canMoveIntoFolder && !canReorder) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = 'move';
          clearTreeDropStyles();
          if (canMoveIntoFolder) {
            folderDiv.classList.add('drop-target');
          } else {
            const bounds = folderRow.getBoundingClientRect();
            folderDiv.classList.add(event.clientY > bounds.top + bounds.height / 2
              ? 'drop-after' : 'drop-before');
          }
        });
        folderRow.addEventListener('dragleave', event => {
          if (!folderRow.contains(event.relatedTarget)) {
            folderDiv.classList.remove('drop-target', 'drop-before', 'drop-after');
          }
        });
        folderRow.addEventListener('drop', async event => {
          if (!draggedTreeItem) return;
          event.preventDefault();
          const draggedItem = draggedTreeItem;
          const canMoveIntoFolder = draggedItem.kind === 'file' && draggedItem.parentPath !== item.path;
          const bounds = folderRow.getBoundingClientRect();
          const insertAfter = event.clientY > bounds.top + bounds.height / 2;
          clearTreeDropStyles();
          if (canMoveIntoFolder) {
            try {
              await moveGithubFile(draggedItem, item.path);
            } catch (error) {
              console.error('Kon de notitie niet verplaatsen:', error);
              await showAppAlert({
                title: 'Notitie niet verplaatst',
                description: error.message
              });
            }
          } else {
            reorderGithubItem(draggedItem, item, insertAfter);
          }
        });

        container.appendChild(folderDiv);
      } else if (item.kind === 'file') {
        const fileDiv = document.createElement('div');
        fileDiv.className = 'tree-item';
        fileDiv.dataset.fileId = item.id;
        fileDiv.fileItem = item;
        fileDiv.draggable = true;
        fileDiv.title = item.name;
        const fileIcon = createTreeIcon('document');
        fileIcon.classList.add('document-icon');
        const fileName = document.createElement('span');
        fileName.className = 'file-name';
        fileName.textContent = item.name.replace(/\.html$/i, '');
        fileDiv.append(fileIcon, fileName, createFavoriteToggle(item));
        fileDiv.addEventListener('dragstart', event => {
          if (event.target instanceof Element && event.target.closest('button')) {
            event.preventDefault();
            return;
          }
          draggedTreeItem = item;
          fileDiv.classList.add('dragging');
          event.dataTransfer.effectAllowed = 'move';
          event.dataTransfer.setData('text/plain', item.id);
        });
        fileDiv.addEventListener('dragend', () => {
          draggedTreeItem = null;
          fileDiv.classList.remove('dragging');
          clearTreeDropStyles();
        });
        fileDiv.addEventListener('dragover', event => {
          if (!draggedTreeItem || draggedTreeItem.parentPath !== item.parentPath
            || draggedTreeItem.id === item.id) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = 'move';
          clearTreeDropStyles();
          const bounds = fileDiv.getBoundingClientRect();
          fileDiv.classList.add(event.clientY > bounds.top + bounds.height / 2
            ? 'drop-after' : 'drop-before');
        });
        fileDiv.addEventListener('dragleave', event => {
          if (!fileDiv.contains(event.relatedTarget)) {
            fileDiv.classList.remove('drop-before', 'drop-after');
          }
        });
        fileDiv.addEventListener('drop', event => {
          if (!draggedTreeItem || draggedTreeItem.parentPath !== item.parentPath) return;
          event.preventDefault();
          const bounds = fileDiv.getBoundingClientRect();
          reorderGithubItem(draggedTreeItem, item, event.clientY > bounds.top + bounds.height / 2);
          clearTreeDropStyles();
        });
        fileDiv.addEventListener('click', () => {

          // Open de gekozen notitie en verberg het menu op kleine schermen.
          openFile(item, fileDiv);
          if (mobileQuery.matches) closeMobileSidebars();
        });
        container.appendChild(fileDiv);
      }
    }
    container.addEventListener('dragover', event => {
      if (event.target !== container || !draggedTreeItem
        || draggedTreeItem.parentPath !== parentPath) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'move';
    });
    container.addEventListener('drop', event => {
      if (event.target !== container || !draggedTreeItem
        || draggedTreeItem.parentPath !== parentPath) return;
      event.preventDefault();
      const siblings = getGithubDirectoryItems(parentPath);
      const draggedIndex = siblings.findIndex(item => item.id === draggedTreeItem.id);
      if (draggedIndex < 0 || draggedIndex === siblings.length - 1) return;
      const [movedItem] = siblings.splice(draggedIndex, 1);
      siblings.push(movedItem);
      persistTreeOrder(parentPath, siblings);
      renderGithubFileTree();
    });
    return container;
  }

  // Leest een HTML-notitie uit GitHub en haalt de tekst en opgeslagen vormgeving eruit.
  async function readGithubDocument(fileItem) {
    const rawHtml = await githubReadBlob(fileItem.sha);
    const parsed = new DOMParser().parseFromString(rawHtml, 'text/html');
    const themeMeta = parsed.querySelector('meta[name="atelier-theme"]');
    return {
      name: fileItem.name,
      rawHtml,
      content: sanitizeNoteHtml(parsed.body.innerHTML),
      theme: themeMeta ? JSON.parse(themeMeta.content) : null
    };
  }

  // Slaat de huidige notitie op en opent daarna het gekozen GitHub-bestand.
  async function openFile(fileItem, element) {
    if (isSavingFile || isLoadingFile) return;

    // Elke open-actie krijgt een volgnummer om snelle opeenvolgende klikken goed af te handelen.
    const requestSequence = ++openRequestSequence;
    clearTimeout(saveTimeout);
    saveTimeout = null;

    // Bewaar eerst de vorige notitie; bij een extern wijzigingsconflict vraagt Atelier om bevestiging.
    if (currentFile && !isLoadingFile && !await saveCurrentFile(true)) {
      if (!currentFile?.externalConflict || !await showAppConfirm({
        title: 'GitHub-versie openen?',
        description: 'Deze notitie kon niet worden opgeslagen. De versie uit GitHub openen verwerpt de niet-opgeslagen tekst in Atelier.',
        submitLabel: 'Open GitHub-versie'
      })) return;
    }
    if (requestSequence !== openRequestSequence) return;
    isLoadingFile = true;
    editor.setAttribute('contenteditable', 'false');
    setFileActivity('Notitie laden...');

    try {
      document.querySelectorAll('.tree-item').forEach(el => el.classList.remove('active'));
      element.classList.add('active');

      const data = await readGithubDocument(fileItem);
      if (requestSequence !== openRequestSequence) return;

      currentFile = {
        id: fileItem.id,
        name: data.name || fileItem.name,
        path: fileItem.path,
        parentPath: fileItem.parentPath,
        sha: fileItem.sha,
        lastSavedHtml: data.rawHtml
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
      currentFile.lastSavedHtml = makeHtmlDocument(currentFile.name, editor.innerHTML, getCurrentTheme());
      btnExportDoc.disabled = false;
      saveStatus.textContent = '';
      updateWordCount();
      updateFontSizeDisplay();
      recordRecentFile(currentFile.path);
    } catch (err) {
      if (requestSequence !== openRequestSequence) return;
      console.error('Fout bij openen van bestand:', err);
      saveStatus.textContent = err.message;
      await showAppAlert({
        title: 'Bestand niet geopend',
        description: err.message
      });
    } finally {
      if (requestSequence === openRequestSequence) {
        isLoadingFile = false;
        if (currentFile) editor.setAttribute('contenteditable', 'true');
        setFileActivity(null);
      }
    }
  }

  // Maakt een nieuwe HTML-notitie aan in de opgegeven GitHub-map.
  async function createGithubNote(parentPath = '') {
    if (!githubConfig) return;
    const rawName = await showInputDialog({
      title: 'Nieuwe notitie',
      description: 'Kies een naam voor het HTML-bestand.',
      label: 'Naam van de notitie',
      value: 'nieuwe-notitie',
      validate: value => value.trim() ? '' : 'Vul een naam in.'
    });
    if (rawName === null) return;

    const fileName = makeHtmlFilename(rawName);
    if (!fileName) return;

    try {
      const created = createUniqueGithubFilePath(parentPath, fileName);
      const sha = await githubWriteFile(created.path,
        makeHtmlDocument(created.name, '<p><br></p>', getCurrentTheme()),
        `Notitie aangemaakt: ${created.path}`);
      currentDirectoryPath = parentPath;
      await refreshGithubFileTree();
      const fileItem = {
        id: created.path,
        path: created.path,
        parentPath,
        name: created.name,
        sha
      };
      const fileElement = Array.from(fileTree.querySelectorAll('.tree-item'))
        .find(item => item.dataset.fileId === fileItem.id);
      if (!fileElement) throw new Error('De nieuwe notitie staat niet in de GitHub-bestandslijst.');
      await openFile(fileItem, fileElement);
    } catch (error) {
      console.error('Kon de GitHub-notitie niet aanmaken:', error);
      await showAppAlert({
        title: 'Notitie niet aangemaakt',
        description: error.message
      });
    }
  }

  // Maakt een lege map aan in de opgegeven GitHub-map en ververst daarna de lijst.
  async function createFolderInPath(parentPath = '') {
    if (!githubConfig) return;
    const rawName = await showInputDialog({
      title: 'Nieuwe map',
      description: 'Kies een naam voor de map.',
      label: 'Naam van de map',
      value: 'nieuwe map',
      validate: value => value.trim() ? '' : 'Vul een naam in.'
    });
    if (rawName === null) return;

    try {
      const created = await createGithubFolder(parentPath, rawName);
      const items = getGithubDirectoryItems(parentPath);
      items.push({
        kind: 'directory',
        id: created.path,
        path: created.path,
        parentPath,
        name: created.name,
        color: null,
        children: []
      });
      sortGithubItems(items);
      currentDirectoryPath = parentPath;
      renderGithubFileTree();
      saveStatus.textContent = `Map “${created.name}” aangemaakt in “${parentPath || 'de hoofdmap'}”.`;
    } catch (error) {
      console.error('Kon de GitHub-map niet aanmaken:', error);
      await showAppAlert({
        title: 'Map niet aangemaakt',
        description: error.message
      });
    }
  }

  // De vaste knoppen maken nieuwe items in de huidige map.
  btnNewFile.addEventListener('click', () => createGithubNote(currentDirectoryPath));
  btnNewFolder.addEventListener('click', () => createFolderInPath(currentDirectoryPath));

  // Sluit het menu zodra er buiten wordt geklikt of Escape wordt ingedrukt.
  function closeFileContextMenu() {
    restoreFolderColorPreview();
    fileContextMenu.hidden = true;
    contextFolderColorControls.hidden = true;
    contextMenuTarget = null;
  }
  document.addEventListener('pointerdown', event => {
    if (!fileContextMenu.contains(event.target)) closeFileContextMenu();
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') closeFileContextMenu();
  });

  // Toont acties voor de aangeklikte map, notitie of hoofdmap.
  fileTree.addEventListener('contextmenu', event => {
    if (!githubConfig) return;
    event.preventDefault();
    const clickedElement = event.target instanceof Element ? event.target : event.target.parentElement;
    const fileElement = clickedElement.closest('.tree-item[data-file-id]');
    const folderElement = clickedElement.closest('.tree-folder');

    if (fileElement) {
      const item = fileElement.fileItem;
      contextMenuTarget = { path: item.parentPath, folderItem: null, fileItem: item };
    } else if (folderElement) {
      const item = folderElement.directoryItem;
      contextMenuTarget = { path: item.path, folderItem: item, fileItem: null };
    } else {
      contextMenuTarget = { path: fileTree.dataset.parentPath || '', folderItem: null, fileItem: null };
    }

    contextFolderColor.hidden = !contextMenuTarget.folderItem;
    const contextItem = contextMenuTarget.fileItem || contextMenuTarget.folderItem;
    contextToggleFavorite.hidden = !contextItem;
    if (contextItem) {
      contextToggleFavorite.textContent = favoriteItemPaths.has(contextItem.path)
        ? 'Verwijder uit favorieten' : 'Voeg toe aan favorieten';
    }
    contextRenameItem.hidden = !contextMenuTarget.folderItem && !contextMenuTarget.fileItem;
    contextRenameItem.textContent = contextMenuTarget.fileItem
      ? 'Notitie hernoemen' : 'Map hernoemen';
    contextDeleteFile.hidden = !contextMenuTarget.fileItem;
    contextFolderColorControls.hidden = true;
    fileContextMenu.hidden = false;
    const menuWidth = fileContextMenu.offsetWidth;
    const menuHeight = fileContextMenu.offsetHeight;
    fileContextMenu.style.left = `${Math.max(8, Math.min(event.clientX, window.innerWidth - menuWidth - 8))}px`;
    fileContextMenu.style.top = `${Math.max(8, Math.min(event.clientY, window.innerHeight - menuHeight - 8))}px`;
  });

  // Voert aanmaakacties uit in de map waarop rechts is geklikt.
  contextNewFile.addEventListener('click', () => {
    const target = contextMenuTarget;
    closeFileContextMenu();
    if (target) createGithubNote(target.path);
  });
  contextNewFolder.addEventListener('click', () => {
    const target = contextMenuTarget;
    closeFileContextMenu();
    if (target) createFolderInPath(target.path);
  });
  contextToggleFavorite.addEventListener('click', () => {
    const item = contextMenuTarget?.fileItem || contextMenuTarget?.folderItem;
    closeFileContextMenu();
    if (item) toggleFavorite(item);
  });
  contextRenameItem.addEventListener('click', async () => {
    const target = contextMenuTarget;
    closeFileContextMenu();
    const item = target?.fileItem || target?.folderItem;
    if (!item) return;
    const isDirectory = Boolean(target.folderItem);
    const initialName = isDirectory ? item.name : item.name.replace(/\.html$/i, '');
    const name = await showInputDialog({
      title: isDirectory ? 'Map hernoemen' : 'Notitie hernoemen',
      description: isDirectory
        ? 'De volledige inhoud van de map wordt met de nieuwe naam verplaatst.'
        : 'De notitie blijft in dezelfde map staan.',
      label: isDirectory ? 'Nieuwe mapnaam' : 'Nieuwe notitienaam',
      value: initialName,
      validate: value => isDirectory
        ? (value.trim() ? '' : 'Vul een mapnaam in.')
        : (makeHtmlFilename(value) ? '' : 'Vul een geldige notitienaam in.')
    });
    if (name === null) return;

    try {
      await renameGithubItem(item, isDirectory, name);
    } catch (error) {
      console.error('Kon de naam niet wijzigen:', error);
      await showAppAlert({
        title: 'Naam wijzigen mislukt',
        description: error.message
      });
    }
  });
  contextDeleteFile.addEventListener('click', () => {
    const fileItem = contextMenuTarget?.fileItem;
    closeFileContextMenu();
    if (fileItem) deleteGithubNote(fileItem);
  });

  // Opent de kleurkiezer en vult de huidige kleur van de map in.
  contextFolderColor.addEventListener('click', () => {
    if (!contextMenuTarget?.folderItem) return;
    const color = contextMenuTarget.folderItem.color || '#874800';
    contextFolderColorPicker.value = color;
    contextFolderColorHex.value = color;
    contextFolderColorControls.hidden = false;
  });

  // Laat geldige HEX-kleuren direct als voorbeeld op de map zien.
  contextFolderColorHex.addEventListener('input', event => {
    const color = normalizeHex(event.target.value);
    if (!color) return;
    contextFolderColorPicker.value = color;
    updateFolderColorPreview(color);
  });
  contextFolderColorPicker.addEventListener('input', event => {
    contextFolderColorHex.value = event.target.value.toUpperCase();
    updateFolderColorPreview(event.target.value.toUpperCase());
  });

  // Slaat de gekozen kleur blijvend op in de map.
  contextFolderColorHex.addEventListener('change', () => {
    const color = normalizeHex(contextFolderColorHex.value);
    if (!color) {
      showAppAlert({
        title: 'Ongeldige kleur',
        description: 'Vul een geldige HEX-kleur in, bijvoorbeeld #5F85FF.'
      });
      const savedColor = contextMenuTarget?.folderItem?.color || '#874800';
      contextFolderColorPicker.value = savedColor;
      contextFolderColorHex.value = savedColor;
      updateFolderColorPreview(savedColor);
      return;
    }
    saveFolderColor(color);
  });
  contextFolderColorPicker.addEventListener('change', () => saveFolderColor(normalizeHex(contextFolderColorPicker.value)));
  contextFolderColorReset.addEventListener('click', () => saveFolderColor(null));

  // Schrijft of verwijdert de verborgen mapkleur-instelling in GitHub.
  async function saveFolderColor(color) {
    const target = contextMenuTarget;
    if (!target?.folderItem) return;
    color = color === null ? null : normalizeHex(String(color));
    if (color !== null && !color) {
      await showAppAlert({
        title: 'Ongeldige kleur',
        description: 'Vul een geldige HEX-kleur in, bijvoorbeeld #5F85FF.'
      });
      contextFolderColorHex.focus();
      return;
    }

    try {
      if (color) {
        contextFolderColorPicker.value = color;
        contextFolderColorHex.value = color;
        const path = `${target.folderItem.path}.atelier-folder.json`;
        const sha = githubTreePaths.get(path)?.sha || null;
        await githubWriteFile(path, JSON.stringify({ color }), `Mapkleur ingesteld: ${target.folderItem.path}`, sha);
      } else {
        const path = `${target.folderItem.path}.atelier-folder.json`;
        const sha = githubTreePaths.get(path)?.sha;
        if (sha) await githubDeleteFile(path, sha, `Mapkleur verwijderd: ${target.folderItem.path}`);
      }

      target.folderItem.color = color;
      await refreshGithubFileTree();
      saveStatus.textContent = color
        ? `Mapkleur opgeslagen: ${color}`
        : 'De standaardkleur van de map is hersteld.';
      target.folderItem.color = color;
      closeFileContextMenu();
    } catch (error) {
      console.error('Kon de mapkleur niet opslaan:', error);
      saveStatus.textContent = `Mapkleur opslaan mislukt: ${error.message}`;
      await showAppAlert({
        title: 'Mapkleur niet opgeslagen',
        description: error.message
      });
    }
  }

  // Verandert alleen de zichtbare kleur tot de gebruiker de keuze opslaat.
  function updateFolderColorPreview(color) {
    if (!contextMenuTarget?.folderItem) return;
    const folder = Array.from(fileTree.querySelectorAll('.tree-folder'))
      .find(item => item.dataset.folderPath === contextMenuTarget.folderItem.path);
    if (folder) {
      folder.classList.add('has-folder-color');
      folder.style.setProperty('--folder-color', color);
    }
  }

  // Draait een niet-opgeslagen kleurvoorbeeld terug wanneer het menu wordt gesloten.
  function restoreFolderColorPreview() {
    if (!contextMenuTarget?.folderItem) return;
    const folder = Array.from(fileTree.querySelectorAll('.tree-folder'))
      .find(item => item.dataset.folderPath === contextMenuTarget.folderItem.path);
    if (!folder) return;
    if (contextMenuTarget.folderItem.color) {
      folder.classList.add('has-folder-color');
      folder.style.setProperty('--folder-color', contextMenuTarget.folderItem.color);
    } else {
      folder.classList.remove('has-folder-color');
      folder.style.removeProperty('--folder-color');
    }
  }

  // Koppel de deelknop aan het maken van een losse Google Doc.
  btnExportDoc.addEventListener('click', exportCurrentFileToGoogleDocs);

  // Slaat eerst de GitHub-notitie op en maakt daarna een deelbare Google Docs-kopie.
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
        throw new Error('De GitHub-notitie kon niet worden opgeslagen; Google Docs-export is afgebroken.');
      }
      const created = await googleDocsRequest({ action: 'create', name: title });
      await googleDocsRequest({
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
      await showAppAlert({
        title: 'Google Doc niet aangemaakt',
        description: err.message
      });
    } finally {
      btnExportDoc.disabled = !currentFile;
    }
  }

  // --- 3. AUTOMATISCH OPSLAAN NAAR GITHUB ---
  // Slaat de editorinhoud op; meerdere verzoeken worden netjes achter elkaar uitgevoerd.
  async function saveCurrentFile(showActivity = false) {
    if (!currentFile) return false;
    if (isLoadingFile) {
      currentFile.saveError = 'Wacht tot de notitie klaar is met laden.';
      return false;
    }
    const file = currentFile;
    const theme = getCurrentTheme();
    const bodyHtml = editor.innerHTML;
    const savedHtml = makeHtmlDocument(file.name, bodyHtml, theme);
    const request = async () => {
      if (savedHtml === file.lastSavedHtml) {
        file.saveError = null;
        return;
      }
      isSavingFile = true;
      if (showActivity) setFileActivity('Notitie opslaan...');
      try {
        file.sha = await githubWriteFile(file.path, savedHtml,
          `Notitie bijgewerkt: ${file.path}`, file.sha);
        updateGithubFileSha(file);
        file.lastSavedHtml = savedHtml;
        file.externalConflict = false;
        file.saveError = null;
      } catch (error) {
        if (error.status === 409) {
          error.name = 'ExternalModificationError';
          error.message = 'Deze notitie is op GitHub gewijzigd vanaf een ander apparaat. Herlaad de notitie voordat je opnieuw opslaat.';
        }
        throw error;
      } finally {
        isSavingFile = false;
        if (showActivity && !isLoadingFile) setFileActivity(null);
      }
    };
    // De volgende save wacht tot de vorige klaar is, om overschrijven te voorkomen.
    const pendingSave = saveQueue.then(request);
    saveQueue = pendingSave.catch(() => { });

    try {
      await pendingSave;
      if (currentFile?.id === file.id) {
        saveStatus.textContent = 'Opgeslagen in GitHub';
      }
      return true;
    } catch (err) {
      console.error('Fout bij opslaan van notitie:', err);
      const message = err instanceof Error ? err.message : String(err);
      file.externalConflict = err.name === 'ExternalModificationError';
      file.saveError = message;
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
    requestAnimationFrame(() => {
      const selection = window.getSelection();
      if (!selection?.focusNode || !editor.contains(selection.focusNode)) return;

      const caret = document.createRange();
      caret.setStart(selection.focusNode, selection.focusOffset);
      caret.collapse(true);
      const caretRect = caret.getBoundingClientRect();
      const workspaceRect = canvasWorkspace.getBoundingClientRect();
      const bottomMargin = 48;

      if (caretRect.bottom > workspaceRect.bottom - bottomMargin) {
        canvasWorkspace.scrollTop += caretRect.bottom - workspaceRect.bottom + bottomMargin;
      } else if (caretRect.top < workspaceRect.top) {
        canvasWorkspace.scrollTop -= workspaceRect.top - caretRect.top;
      }
    });
    clearTimeout(saveTimeout);
    saveTimeout = setTimeout(saveCurrentFile, githubConfig ? 1500 : 600);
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
    if (command === 'insertHorizontalRule') {
      try {
        insertHorizontalRule();
      } catch (error) {
        console.error('De horizontale lijn kon niet worden ingevoegd:', error);
        showAppAlert({
          title: 'Lijn niet ingevoegd',
          description: error.message
        });
        return;
      }
      saveCurrentFile();
      return;
    }
    document.execCommand(command, false, null);
    if (command === 'insertUnorderedList') normalizeListMarkup(editor);
    saveCurrentFile();
  }

  function insertHorizontalRule() {
    const range = getEditorRange();
    if (!range) throw new Error('Plaats de cursor in de notitie om een lijn in te voegen.');

    range.deleteContents();

    const hr = document.createElement('hr');
    const block = getClosestBlock(range.startContainer);

    if (block !== editor && block.matches('h1, h2, h3')) {
      const beforeRange = document.createRange();
      beforeRange.selectNodeContents(block);
      beforeRange.setEnd(range.startContainer, range.startOffset);
      const beforeFragment = beforeRange.extractContents();

      const beforeHeading = document.createElement(block.tagName.toLowerCase());
      beforeHeading.appendChild(beforeFragment);

      const afterParagraph = document.createElement('p');
      while (block.firstChild) afterParagraph.appendChild(block.firstChild);
      if (!afterParagraph.hasChildNodes()) afterParagraph.appendChild(document.createElement('br'));

      const replacements = [];
      if (beforeHeading.hasChildNodes() && beforeHeading.textContent) replacements.push(beforeHeading);
      replacements.push(hr);
      replacements.push(afterParagraph);
      block.replaceWith(...replacements);
    } else {
      range.insertNode(hr);
      const paragraph = document.createElement('p');
      paragraph.appendChild(document.createElement('br'));
      hr.after(paragraph);
    }

    const caretRange = document.createRange();
    const followingParagraph = hr.nextElementSibling?.matches('p') ? hr.nextElementSibling : null;
    if (followingParagraph) caretRange.setStart(followingParagraph, 0);
    else caretRange.setStartAfter(hr);
    caretRange.collapse(true);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(caretRange);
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

  // Vraagt om een veilige link en toont invoerfouten in de eigen dialoog.
  async function getNoteLinkUrl() {
    const enteredUrl = await showInputDialog({
      title: 'Link invoegen',
      description: 'Een webadres zonder begin krijgt automatisch https://. Gebruik mailto: voor e-mail.',
      label: 'Webadres of e-mailadres',
      value: 'https://',
      validate: value => {
        const url = value.trim();
        if (!url) return 'Vul een webadres of e-mailadres in.';
        if (/^[a-z][a-z\d+.-]*:/i.test(url) && !/^(https?:\/\/|mailto:)/i.test(url)) {
          return 'Gebruik https://, http:// of mailto:.';
        }
        return '';
      }
    });
    if (enteredUrl === null) return null;

    const url = enteredUrl.trim();
    if (!url) return null;
    return /^(https?:\/\/|mailto:|#)/i.test(url) ? url : `https://${url}`;
  }

  // Maakt een gewone link of een opvallende knoplink van geselecteerde tekst.
  async function insertLink(asButton = false) {
    if (!currentFile) {
      saveStatus.textContent = 'Open eerst een notitie om een link in te voegen.';
      return;
    }

    const range = getEditorRange();
    if (!range) {
      saveStatus.textContent = 'Klik eerst in de notitie waar de link moet komen.';
      return;
    }

    const startNode = range.startContainer.nodeType === Node.TEXT_NODE
      ? range.startContainer.parentElement
      : range.startContainer;
    const existingLink = startNode.closest('a');
    const isEditingExistingLink = existingLink && editor.contains(existingLink)
      && (range.collapsed || existingLink.contains(range.commonAncestorContainer));

    // Houd een nieuwe link binnen één alinea; zo wordt geen ongeldige link over meerdere regels gemaakt.
    if (!isEditingExistingLink && !range.collapsed
      && getClosestBlock(range.startContainer) !== getClosestBlock(range.endContainer)) {
      saveStatus.textContent = 'Selecteer tekst binnen één regel om er een link van te maken.';
      return;
    }

    const url = await getNoteLinkUrl();
    if (!url) return;

    // Als de cursor al in een link staat, pas die link aan in plaats van links te stapelen.
    if (isEditingExistingLink) {
      existingLink.setAttribute('href', url);
      existingLink.classList.toggle('note-button', asButton);
      saveCurrentFile();
      return;
    }

    const link = document.createElement('a');
    link.setAttribute('href', url);
    if (asButton) link.className = 'note-button';

    if (range.collapsed) {
      const label = await showInputDialog({
        title: asButton ? 'Knop toevoegen' : 'Linktekst toevoegen',
        description: 'Kies de tekst die in de notitie zichtbaar wordt.',
        label: asButton ? 'Tekst op de knop' : 'Tekst van de link',
        value: asButton ? 'Openen' : 'Link',
        validate: value => value.trim() ? '' : 'Vul tekst in.'
      });
      if (label === null) return;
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
  async function insertTable() {
    if (!currentFile) {
      saveStatus.textContent = 'Open eerst een notitie om een tabel in te voegen.';
      return;
    }

    const range = getEditorRange();
    if (!range) {
      saveStatus.textContent = 'Klik eerst in de notitie waar de tabel moet komen.';
      return;
    }

    const rowInput = await showInputDialog({
      title: 'Tabel invoegen',
      description: 'Kies hoeveel rijen de tabel krijgt (1-20).',
      label: 'Aantal rijen',
      value: '2',
      inputMode: 'numeric',
      validate: value => Number.isInteger(Number(value)) && Number(value) >= 1 && Number(value) <= 20
        ? '' : 'Kies een heel aantal rijen tussen 1 en 20.'
    });
    if (rowInput === null) return;
    const rowCount = Number(rowInput);

    const columnInput = await showInputDialog({
      title: 'Tabel invoegen',
      description: 'Kies hoeveel kolommen de tabel krijgt (1-20).',
      label: 'Aantal kolommen',
      value: '2',
      inputMode: 'numeric',
      validate: value => Number.isInteger(Number(value)) && Number(value) >= 1 && Number(value) <= 20
        ? '' : 'Kies een heel aantal kolommen tussen 1 en 20.'
    });
    if (columnInput === null) return;
    const columnCount = Number(columnInput);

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

  // Voegt een kleurblok toe en plaatst eventueel geselecteerde tekst erin.
  function insertBlockquote() {
    if (!currentFile) {
      saveStatus.textContent = 'Open eerst een notitie om een blokquote toe te voegen.';
      return;
    }

    const range = getEditorRange();
    if (!range) {
      saveStatus.textContent = 'Klik eerst in de notitie waar het blokquote moet komen.';
      return;
    }

    const hadSelection = !range.collapsed;
    const startElement = range.startContainer.nodeType === Node.TEXT_NODE
      ? range.startContainer.parentElement
      : range.startContainer;
    const block = getClosestBlock(range.startContainer);
    const insertionContainer = startElement.closest('table, ul, ol, blockquote')
      || (block === editor ? editor : block);
    const quote = document.createElement('blockquote');
    quote.className = 'notion-callout';
    const content = document.createElement('div');
    content.className = 'notion-callout-content';
    content.dataset.placeholder = 'Typ hier je tip of code...';
    if (hadSelection) content.appendChild(range.extractContents());
    quote.appendChild(content);

    if (insertionContainer === editor) {
      range.insertNode(quote);
    } else if (insertionContainer.parentNode) {
      insertionContainer.parentNode.insertBefore(quote, insertionContainer.nextSibling);
    } else {
      range.insertNode(quote);
    }

    editor.focus();
    const caret = document.createRange();
    caret.selectNodeContents(content);
    caret.collapse(!hadSelection);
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
      showAppAlert({
        title: 'Geen tekst geselecteerd',
        description: 'Selecteer eerst een woord of stukje tekst.'
      });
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
        const extracted = segmentRange.extractContents();
        removeThemeColorClasses(extracted);
        normalizeImportedFormatting(extracted);
        span.appendChild(extracted);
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
      showAppAlert({
        title: 'Geen tekst geselecteerd',
        description: 'Selecteer eerst een woord of stukje tekst.'
      });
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
    root.querySelectorAll('[style]').forEach(element => {
      const inlineBackground = normalizeCssColor(element.style.backgroundColor);
      const inlineColor = normalizeCssColor(element.style.color);

      if (inlineBackground === accent && inlineColor === background) {
        element.classList.add('text-highlight');
        element.style.removeProperty('background-color');
        element.style.removeProperty('color');
      } else if (inlineBackground) {
        element.style.removeProperty('background-color');
      } else if (inlineColor === accent && !inlineBackground) {
        element.classList.add('text-accent');
        element.style.removeProperty('color');
      } else if (inlineColor === text && !inlineBackground) {
        element.classList.add('text-theme-color');
        element.style.removeProperty('color');
      } else if (inlineColor && !inlineBackground) {
        // Onbekende gekopieerde tekstkleuren worden omgezet naar de normale tekstkleur,
        // zodat ze niet als oude accentkleur blijven hangen.
        element.style.removeProperty('color');
      }

      if (!element.style.cssText) element.removeAttribute('style');
    });
  }

  // Verwijdert tijdelijke kleurklassen uit een stuk HTML.
  function removeThemeColorClasses(root) {
    root.querySelectorAll('.text-theme-color, .text-accent, .text-highlight').forEach(span => {
      span.classList.remove('text-theme-color', 'text-accent', 'text-highlight');
      if (!span.className) span.removeAttribute('class');
    });
  }

  // Behoud opmaak bij plakken, maar normaliseer gekopieerde tekstkleuren naar Atelier.
  // Zo blijft een oude accentkleur niet als harde inline-opmaak aan een tekststuk hangen.
  editor.addEventListener('paste', event => {
    if (!event.clipboardData) return;
    event.preventDefault();

    const range = getEditorRange();
    if (!range) return;
    range.deleteContents();

    const html = event.clipboardData.getData('text/html');
    const container = document.createElement('div');
    if (html) {
      container.innerHTML = sanitizeNoteHtml(html);
      normalizeImportedFormatting(container);
    } else {
      const text = event.clipboardData.getData('text/plain');
      text.split(/\r?\n/).forEach((line, index, lines) => {
        if (index > 0) container.appendChild(document.createElement('br'));
        container.appendChild(document.createTextNode(line));
      });
    }

    const fragment = document.createDocumentFragment();
    let lastNode = null;
    while (container.firstChild) {
      lastNode = fragment.appendChild(container.firstChild);
    }
    range.insertNode(fragment);

    const caret = document.createRange();
    if (lastNode?.parentNode) caret.setStartAfter(lastNode);
    else caret.setStart(range.startContainer, range.startOffset);
    caret.collapse(true);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(caret);
    saveCurrentFile();
  });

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
  colorButton.addEventListener('click', () => toggleTextAccent());

  let textAccentTypingSpan = null;

  function unwrapElementPreservingChildren(element) {
    if (!element?.parentNode) return;
    const parent = element.parentNode;
    while (element.firstChild) parent.insertBefore(element.firstChild, element);
    parent.removeChild(element);
  }

  function toggleTextAccentAtCaret() {
    const range = getEditorRange();
    if (!range || !range.collapsed) return false;

    if (textAccentTypingSpan?.isConnected) {
      const caretInsideTypingSpan = textAccentTypingSpan.contains(range.startContainer)
        || textAccentTypingSpan === range.startContainer;
      if (caretInsideTypingSpan) {
        unwrapElementPreservingChildren(textAccentTypingSpan);
        textAccentTypingSpan = null;
        const caret = document.createRange();
        caret.setStart(range.startContainer, range.startOffset);
        caret.collapse(true);
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(caret);
        saveCurrentFile();
        return true;
      }
    }

    const currentWrapper = getColorWrapper(range.startContainer);
    if (currentWrapper?.classList.contains('text-accent')) {
      if (textAccentTypingSpan?.isConnected) {
        unwrapElementPreservingChildren(textAccentTypingSpan);
      }
      textAccentTypingSpan = null;
      currentWrapper.classList.remove('text-accent');
      currentWrapper.classList.add('text-theme-color');
      saveCurrentFile();
      return true;
    }

    const span = document.createElement('span');
    span.className = 'text-accent';
    const zeroWidthText = document.createTextNode('\u200B');
    span.appendChild(zeroWidthText);
    range.insertNode(span);

    const caret = document.createRange();
    caret.setStart(zeroWidthText, 0);
    caret.collapse(true);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(caret);
    textAccentTypingSpan = span;
    saveCurrentFile();
    return true;
  }

  function toggleTextAccent() {
    const range = getSelectedRange();
    if (range) {
      wrapSelectedText('text-accent');
      return;
    }
    toggleTextAccentAtCaret();
  }

  // Voorkom dat een werkbalkklik de selectie wist voordat de link/tabel-knop die kan gebruiken.
  const insertLinkButton = document.getElementById('btn-insert-link');
  const insertTableButton = document.getElementById('btn-insert-table');
  const insertButtonButton = document.getElementById('btn-insert-button');
  const insertBlockquoteButton = document.getElementById('btn-insert-blockquote');
  [insertLinkButton, insertTableButton, insertButtonButton, insertBlockquoteButton].forEach(button => {
    button.addEventListener('mousedown', event => event.preventDefault());
  });
  insertLinkButton.addEventListener('click', () => insertLink());
  insertTableButton.addEventListener('click', insertTable);
  insertButtonButton.addEventListener('click', () => insertLink(true));
  insertBlockquoteButton.addEventListener('click', insertBlockquote);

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
  editor.addEventListener('beforeinput', event => {
    if (event.inputType !== 'insertText' || !textAccentTypingSpan?.isConnected) return;
    const range = getEditorRange();
    if (!range?.collapsed) return;
    if (!textAccentTypingSpan.contains(range.startContainer)
      && textAccentTypingSpan !== range.startContainer) return;

    const zeroWidthText = Array.from(textAccentTypingSpan.childNodes)
      .find(node => node.nodeType === Node.TEXT_NODE && node.textContent === '\u200B');
    if (!zeroWidthText) return;
    zeroWidthText.remove();
    const caret = document.createRange();
    caret.setStart(textAccentTypingSpan, 0);
    caret.collapse(true);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(caret);
  });

  // Verwerk sneltoetsen voor bullets, koppen, markeren en inspringen.
  editor.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && textAccentTypingSpan?.isConnected) {
      const range = getEditorRange();
      if (range?.collapsed) {
        const span = textAccentTypingSpan;
        textAccentTypingSpan = null;
        if (span.textContent === '\u200B' && span.childNodes.length === 1) {
          unwrapElementPreservingChildren(span);
        } else if (span.contains(range.startContainer) || span === range.startContainer) {
          unwrapElementPreservingChildren(span);
        }
      }
    }

    if (e.key === 'Enter' && !e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey && !e.isComposing) {
      const range = getEditorRange();
      const activeElement = range?.startContainer.nodeType === Node.TEXT_NODE
        ? range.startContainer.parentElement
        : range?.startContainer;
      const quote = activeElement?.closest('blockquote.notion-callout');
      if (quote?.parentNode) {
        e.preventDefault();
        const paragraph = document.createElement('p');
        paragraph.appendChild(document.createElement('br'));
        quote.parentNode.insertBefore(paragraph, quote.nextSibling);
        const caret = document.createRange();
        caret.setStart(paragraph, 0);
        caret.collapse(true);
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(caret);
        saveCurrentFile();
        return;
      }
    }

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
        toggleTextAccent();
        return;
      }
      if (shortcut === 'l') {
        e.preventDefault();
        document.execCommand('insertUnorderedList', false, null);
        normalizeListMarkup(editor);
        saveCurrentFile();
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

  function updateSelectionColors() {
    const parseHex = value => {
      const hex = String(value).replace('#', '');
      return /^([0-9A-F]{6})$/i.test(hex)
        ? [0, 2, 4].map(index => parseInt(hex.slice(index, index + 2), 16))
        : [0, 0, 0];
    };
    const luminance = value => {
      const channels = parseHex(value).map(channel => {
        const normalized = channel / 255;
        return normalized <= 0.03928
          ? normalized / 12.92
          : Math.pow((normalized + 0.055) / 1.055, 2.4);
      });
      return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
    };
    const contrast = (a, b) => {
      const lighter = Math.max(luminance(a), luminance(b));
      const darker = Math.min(luminance(a), luminance(b));
      return (lighter + 0.05) / (darker + 0.05);
    };

    const accent = safeThemeColor(accentPicker.value, '#5F85FF');
    const candidates = [
      safeThemeColor(bgPicker.value, '#FAF4EE'),
      safeThemeColor(textPicker.value, '#874800'),
      '#FFFFFF',
      '#000000'
    ];
    const selectionText = candidates.reduce((best, candidate) =>
      contrast(accent, candidate) > contrast(accent, best) ? candidate : best
    );

    document.documentElement.style.setProperty('--selection-bg', accent);
    document.documentElement.style.setProperty('--selection-text', selectionText);
  }

  // Past de achtergrond op de pagina aan en bewaart de kleur in de browser.
  function updateBgColor(color, updateInput = true) {
    document.documentElement.style.setProperty('--bg-color', color);
    bgPicker.value = color;
    if (updateInput) bgHex.value = color;
    localStorage.setItem('atelier_bg', color);
    updateSelectionColors();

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
    updateSelectionColors();
  }

  // Past de accentkleur aan en onthoudt de keuze.
  function updateAccentColor(color, updateInput = true) {
    document.documentElement.style.setProperty('--accent-color', color);
    accentPicker.value = color;
    if (updateInput) accentHex.value = color;
    localStorage.setItem('atelier_accent', color);
    updateSelectionColors();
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

  // Kleurkiezers passen de kleur direct toe en plannen daarna het opslaan van de notitie.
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

  // Wacht met opslaan tot je pauzeert; GitHub krijgt zo geen commit per snelle toetsaanslag.
  // Annuleert een eerdere timer en plant één nieuwe autosave.
  function scheduleSaveCurrentFile() {
    clearTimeout(saveTimeout);
    saveTimeout = setTimeout(saveCurrentFile, githubConfig ? 1500 : 600);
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
