const fs = require('fs');
const path = require('path');

class I18nService {
  constructor() {
    this.localesDir = path.join(__dirname, '..', 'locales');
    this.translations = {};
    this.defaultLang = 'en';
    this.loadTranslations();
  }

  loadTranslations() {
    try {
      if (!fs.existsSync(this.localesDir)) {
        console.warn(`[i18n] Warning: Locales directory not found at ${this.localesDir}`);
        return;
      }
      const files = fs.readdirSync(this.localesDir);
      files.forEach(file => {
        if (file.endsWith('.json')) {
          const lang = file.replace('.json', '');
          const content = fs.readFileSync(path.join(this.localesDir, file), 'utf8');
          this.translations[lang] = JSON.parse(content);
        }
      });
      console.log(`[i18n] Loaded translations for: ${Object.keys(this.translations).join(', ')}`);
    } catch (err) {
      console.error(`[i18n] Failed to load translations:`, err);
    }
  }

  translate(lang, key, params = {}) {
    const targetLang = this.translations[lang] ? lang : this.defaultLang;
    const dictionary = this.translations[targetLang] || {};
    
    let text = dictionary[key];
    if (!text) {
      // Fallback to default language if key missing
      const defaultDict = this.translations[this.defaultLang] || {};
      text = defaultDict[key] || key; 
    }

    // Perform variable interpolation: {{variable}}
    return text.replace(/\{\{([^\}]+)\}\}/g, (match, paramName) => {
      const trimmedParam = paramName.trim();
      return params[trimmedParam] !== undefined ? params[trimmedParam] : match;
    });
  }
}

// Export a singleton instance
module.exports = new I18nService();
