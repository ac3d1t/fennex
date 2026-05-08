const isElectron = !!window.electronAPI;
const isCapacitor = !!(window.Capacitor);

class FennexBrowser {
  constructor() {
    this.tabs = [];
    this.activeTabId = null;
    this.history = [];
    this.settings = {
      searchEngine: 'google',
      defaultBrowserPromptShown: false,
    };
    this.searchEngines = {
      google: 'https://www.google.com/search?q=',
      duckduckgo: 'https://duckduckgo.com/?q=',
      bing: 'https://www.bing.com/search?q=',
    };

    this.load();
    this.init();
  }

  load() {
    try {
      const savedTabs = localStorage.getItem('fennex-tabs');
      const savedHistory = localStorage.getItem('fennex-history');
      const savedSettings = localStorage.getItem('fennex-settings');
      if (savedTabs) this.tabs = JSON.parse(savedTabs);
      if (savedHistory) this.history = JSON.parse(savedHistory);
      if (savedSettings) this.settings = { ...this.settings, ...JSON.parse(savedSettings) };
    } catch (e) {}

    if (this.tabs.length === 0) this.createTab();
    else this.activeTabId = this.tabs[0].id;
  }

  save() {
    try {
      localStorage.setItem('fennex-tabs', JSON.stringify(this.tabs));
      localStorage.setItem('fennex-history', JSON.stringify(this.history));
      localStorage.setItem('fennex-settings', JSON.stringify(this.settings));
    } catch (e) {}
  }

  init() {
    this.renderTabs();
    this.renderSettings();
    this.setupEventListeners();

    if (isElectron && !this.settings.defaultBrowserPromptShown) {
      window.electronAPI.getPlatform().then((platform) => {
        if (platform === 'darwin' || platform === 'win32') {
          document.getElementById('defaultBrowserModal').classList.add('active');
          this.settings.defaultBrowserPromptShown = true;
          this.save();
        }
      });
    }

    // mobile: hide webview section, show mobile notice on new tab
    if (!isElectron) {
      document.getElementById('webviewContainer').style.display = 'none';
    }
  }

  setupEventListeners() {
    document.getElementById('backBtn').addEventListener('click', () => this.back());
    document.getElementById('forwardBtn').addEventListener('click', () => this.forward());
    document.getElementById('reloadBtn').addEventListener('click', () => this.reload());
    document.getElementById('historyBtn').addEventListener('click', () => this.togglePanel('history'));
    document.getElementById('settingsBtn').addEventListener('click', () => this.togglePanel('settings'));

    const addressBar = document.getElementById('addressBar');
    addressBar.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') this.navigate(addressBar.value);
    });
    // mobile: trigger on blur too since enter key behavior varies
    addressBar.addEventListener('blur', () => {
      if (document.activeElement !== addressBar) return;
    });

    document.querySelector('.new-tab-btn').addEventListener('click', () => this.createTab());

    document.getElementById('acceptDefaultBrowser')?.addEventListener('click', () => {
      window.electronAPI?.setDefaultBrowser();
      document.getElementById('defaultBrowserModal').classList.remove('active');
    });
    document.getElementById('declineDefaultBrowser')?.addEventListener('click', () => {
      document.getElementById('defaultBrowserModal').classList.remove('active');
    });

    document.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      this.showContextMenu(e.clientX, e.clientY, e.target);
    });
    document.addEventListener('click', () => {
      document.getElementById('contextMenu').classList.remove('active');
    });

    // sidebar toggle on mobile
    document.getElementById('sidebarToggle')?.addEventListener('click', () => {
      document.getElementById('sidebar').classList.toggle('open');
    });

    // close sidebar when clicking content on mobile
    document.getElementById('content').addEventListener('click', () => {
      if (window.innerWidth < 768) {
        document.getElementById('sidebar').classList.remove('open');
      }
    });
  }

  createTab(url = null) {
    const id = Date.now().toString();
    const tab = { id, title: 'new tab', url: url || 'about:blank', favicon: null };
    this.tabs.push(tab);
    this.activeTabId = id;
    this.save();
    this.renderTabs();
    this.updateAddressBar();
    this.showBlankPage();
  }

  closeTab(id) {
    const idx = this.tabs.findIndex(t => t.id === id);
    this.tabs = this.tabs.filter(t => t.id !== id);
    if (this.activeTabId === id) {
      const next = this.tabs[idx] || this.tabs[idx - 1] || null;
      if (next) {
        this.activeTabId = next.id;
        this.selectTab(next.id);
      } else {
        this.createTab();
        return;
      }
    }
    this.save();
    this.renderTabs();
  }

  selectTab(id) {
    this.activeTabId = id;
    this.updateAddressBar();
    this.renderTabs();
    const activeTab = this.tabs.find(t => t.id === id);
    if (activeTab && activeTab.url !== 'about:blank') {
      this.loadUrl(activeTab.url);
    } else {
      this.showBlankPage();
    }
  }

  navigate(input) {
    let url = input.trim();
    if (!url) return;

    if (!url.includes('.') || url.includes(' ')) {
      url = this.searchEngines[this.settings.searchEngine] + encodeURIComponent(url);
    } else if (!url.startsWith('http')) {
      url = 'https://' + url;
    }

    const activeTab = this.tabs.find(t => t.id === this.activeTabId);
    if (activeTab) {
      activeTab.url = url;
      activeTab.title = this.hostnameFromUrl(url);
      this.addToHistory(url);
      this.save();
      this.updateAddressBar();
      this.renderTabs();
      this.loadUrl(url);
    }
  }

  loadUrl(url) {
    if (isElectron) {
      this.loadInWebview(url);
    } else {
      this.loadInBrowser(url);
    }
  }

  loadInWebview(url) {
    const webview = document.getElementById('webview');
    const mainView = document.getElementById('mainView');
    const webviewContainer = document.getElementById('webviewContainer');

    mainView.style.display = 'none';
    document.getElementById('historyPanel').classList.remove('active');
    document.getElementById('settingsPanel').classList.remove('active');
    webviewContainer.style.display = 'flex';
    webview.src = url;

    const onNavigate = () => {
      try {
        const navigatedUrl = webview.getURL();
        document.getElementById('addressBar').value = navigatedUrl;
        const activeTab = this.tabs.find(t => t.id === this.activeTabId);
        if (activeTab) {
          activeTab.url = navigatedUrl;
          this.save();
        }
      } catch (e) {}
    };

    const onTitle = (e) => {
      const activeTab = this.tabs.find(t => t.id === this.activeTabId);
      if (activeTab) {
        activeTab.title = e.title || this.hostnameFromUrl(webview.getURL());
        this.renderTabs();
        this.save();
      }
    };

    webview.removeEventListener('did-navigate', onNavigate);
    webview.removeEventListener('did-navigate-in-page', onNavigate);
    webview.removeEventListener('page-title-updated', onTitle);
    webview.addEventListener('did-navigate', onNavigate);
    webview.addEventListener('did-navigate-in-page', onNavigate);
    webview.addEventListener('page-title-updated', onTitle);
  }

  async loadInBrowser(url) {
    // on mobile: open in capacitor browser plugin if available, else system browser
    if (isCapacitor && window.Capacitor.Plugins?.Browser) {
      await window.Capacitor.Plugins.Browser.open({ url, presentationStyle: 'fullscreen' });
    } else {
      window.open(url, '_blank');
    }
    // show a "opened in browser" state on the blank page
    this.showExternalLoadedState(url);
  }

  showBlankPage() {
    document.getElementById('mainView').style.display = 'flex';
    document.getElementById('webviewContainer').style.display = 'none';
    document.getElementById('historyPanel').classList.remove('active');
    document.getElementById('settingsPanel').classList.remove('active');
    document.getElementById('externalNote').style.display = 'none';
  }

  showExternalLoadedState(url) {
    document.getElementById('mainView').style.display = 'flex';
    document.getElementById('webviewContainer').style.display = 'none';
    document.getElementById('historyPanel').classList.remove('active');
    document.getElementById('settingsPanel').classList.remove('active');
    const note = document.getElementById('externalNote');
    note.style.display = 'block';
    note.textContent = `opened: ${this.hostnameFromUrl(url)}`;
  }

  back() {
    if (!isElectron) return;
    const webview = document.getElementById('webview');
    if (webview.style.display !== 'none' && webview.canGoBack()) webview.goBack();
  }

  forward() {
    if (!isElectron) return;
    const webview = document.getElementById('webview');
    if (webview.style.display !== 'none' && webview.canGoForward()) webview.goForward();
  }

  reload() {
    if (!isElectron) return;
    const webview = document.getElementById('webview');
    if (webview.style.display !== 'none') webview.reload();
  }

  addToHistory(url) {
    this.history.unshift({
      url,
      title: this.hostnameFromUrl(url),
      timestamp: Date.now(),
    });
    if (this.history.length > 500) this.history = this.history.slice(0, 500);
    this.save();
  }

  hostnameFromUrl(url) {
    try { return new URL(url).hostname; }
    catch (e) { return url; }
  }

  togglePanel(panel) {
    const historyPanel = document.getElementById('historyPanel');
    const settingsPanel = document.getElementById('settingsPanel');
    const mainView = document.getElementById('mainView');
    const webviewContainer = document.getElementById('webviewContainer');

    const isOpen = panel === 'history'
      ? historyPanel.classList.contains('active')
      : settingsPanel.classList.contains('active');

    historyPanel.classList.remove('active');
    settingsPanel.classList.remove('active');

    if (!isOpen) {
      webviewContainer.style.display = 'none';
      mainView.style.display = 'none';
      if (panel === 'history') {
        historyPanel.classList.add('active');
        this.renderHistory();
      } else {
        settingsPanel.classList.add('active');
      }
    } else {
      // toggle back — restore previous view
      const activeTab = this.tabs.find(t => t.id === this.activeTabId);
      if (activeTab && activeTab.url !== 'about:blank' && isElectron) {
        webviewContainer.style.display = 'flex';
      } else {
        mainView.style.display = 'flex';
      }
    }
  }

  renderTabs() {
    const tabsList = document.getElementById('tabsList');
    tabsList.innerHTML = '';
    this.tabs.forEach((tab) => {
      const tabEl = document.createElement('button');
      tabEl.className = `tab-item ${tab.id === this.activeTabId ? 'active' : ''}`;
      tabEl.innerHTML = `
        <span class="tab-title">${tab.title}</span>
        <button class="tab-close" aria-label="close tab">×</button>
      `;
      tabEl.addEventListener('click', (e) => {
        if (!e.target.classList.contains('tab-close')) this.selectTab(tab.id);
      });
      tabEl.querySelector('.tab-close').addEventListener('click', (e) => {
        e.stopPropagation();
        this.closeTab(tab.id);
      });
      tabsList.appendChild(tabEl);
    });
  }

  renderHistory() {
    const historyPanel = document.getElementById('historyPanel');
    historyPanel.innerHTML = '';
    if (this.history.length === 0) {
      historyPanel.innerHTML = '<div class="empty-state">no history yet</div>';
      return;
    }
    this.history.forEach((item) => {
      const itemEl = document.createElement('div');
      itemEl.className = 'panel-item';
      const time = new Date(item.timestamp).toLocaleString();
      itemEl.innerHTML = `
        <div class="panel-item-title">${item.title}</div>
        <div class="panel-item-meta">${time}</div>
      `;
      itemEl.addEventListener('click', () => this.navigate(item.url));
      historyPanel.appendChild(itemEl);
    });
  }

  renderSettings() {
    const settingsPanel = document.getElementById('settingsPanel');
    settingsPanel.innerHTML = `
      <div class="settings-row">
        <span class="settings-label">search engine</span>
        <select id="searchEngineSelect">
          <option value="google" ${this.settings.searchEngine === 'google' ? 'selected' : ''}>google</option>
          <option value="duckduckgo" ${this.settings.searchEngine === 'duckduckgo' ? 'selected' : ''}>duckduckgo</option>
          <option value="bing" ${this.settings.searchEngine === 'bing' ? 'selected' : ''}>bing</option>
        </select>
      </div>
      <div class="settings-row">
        <span class="settings-label">clear history</span>
        <button class="btn" id="clearHistoryBtn">clear</button>
      </div>
      ${isElectron ? `
      <div class="settings-row">
        <span class="settings-label">set as default browser</span>
        <button class="btn" id="setDefaultBtn">set</button>
      </div>` : ''}
      <div class="settings-row">
        <span class="settings-label">platform</span>
        <span class="settings-label" style="color:var(--fg-muted)">${isElectron ? 'desktop' : isCapacitor ? 'mobile' : 'web'}</span>
      </div>
    `;

    document.getElementById('searchEngineSelect').addEventListener('change', (e) => {
      this.settings.searchEngine = e.target.value;
      this.save();
    });

    document.getElementById('clearHistoryBtn').addEventListener('click', () => {
      if (confirm('clear all history?')) {
        this.history = [];
        this.save();
      }
    });

    document.getElementById('setDefaultBtn')?.addEventListener('click', () => {
      window.electronAPI?.setDefaultBrowser();
    });
  }

  updateAddressBar() {
    const activeTab = this.tabs.find(t => t.id === this.activeTabId);
    document.getElementById('addressBar').value =
      activeTab && activeTab.url !== 'about:blank' ? activeTab.url : '';
  }

  showContextMenu(x, y, element) {
    this.lastClickedElement = element;
    const menu = document.getElementById('contextMenu');
    menu.style.left = x + 'px';
    menu.style.top = y + 'px';
    menu.classList.add('active');
  }
}

window.addEventListener('DOMContentLoaded', () => {
  window.browser = new FennexBrowser();
});
