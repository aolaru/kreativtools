(() => {
  if (location.protocol !== 'https:' || location.hostname !== 'kreativtools.com') return;
  const beacon = document.createElement('script');
  beacon.type = 'module';
  beacon.src = 'https://static.cloudflareinsights.com/beacon.min.js';
  beacon.setAttribute('data-cf-beacon', JSON.stringify({ token: 'f7acecd16c454cfbbb4704b4e665a173' }));
  document.head.appendChild(beacon);
})();
