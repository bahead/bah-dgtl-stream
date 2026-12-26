(() => {
  'use strict';
  // Hide legacy TMDB key prompt from film view and catalog; open KP/Wikidata/TVmaze/RSS work without TMDB key.
  window.StreamProviderUI = {
    panel() {
      const box = document.createElement('section');
      box.className = 'provider-panel';
      box.hidden = true;
      return box;
    }
  };
})();
