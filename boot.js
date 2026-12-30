// Runs first: the browser may offer installing before the app has loaded.
addEventListener('beforeinstallprompt', e => { e.preventDefault(); window.installAsk = e; });
